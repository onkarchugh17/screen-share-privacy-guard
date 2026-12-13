'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadIntoContext(ctx, relPath) {
  const code = fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');
  vm.runInContext(code, ctx, { filename: relPath });
}

test('screen-share-hook tracks getDisplayMedia start/stop and blocks Notification when enabled', async () => {
  const posted = [];
  const messageListeners = [];

  class FakeNotification {
    constructor(title, opts) {
      this.title = title;
      this.body = (opts && opts.body) || '';
      this.isReal = true;
    }
    static requestPermission() {
      return Promise.resolve('granted');
    }
  }
  FakeNotification.permission = 'granted';

  class FakeMediaDevices {}
  let stopTrackFn;
  FakeMediaDevices.prototype.getDisplayMedia = async () => {
    const listeners = {};
    const track = {
      readyState: 'live',
      addEventListener(evt, fn) {
        listeners[evt] = fn;
      },
      stop() {
        track.readyState = 'ended';
      }
    };
    stopTrackFn = () => {
      track.readyState = 'ended';
      if (listeners.ended) listeners.ended();
    };
    return {
      getVideoTracks: () => [track],
      addEventListener() {}
    };
  };
  FakeMediaDevices.prototype.getUserMedia = async () => ({
    getVideoTracks: () => [{ readyState: 'live', addEventListener() {}, stop() {} }],
    addEventListener() {}
  });

  const windowObj = {
    Notification: FakeNotification,
    postMessage(msg) {
      posted.push(msg);
    },
    addEventListener(evt, fn) {
      if (evt === 'message') messageListeners.push(fn);
    }
  };
  windowObj.top = windowObj;

  const ctx = vm.createContext({
    window: windowObj,
    MediaDevices: FakeMediaDevices,
    Notification: FakeNotification,
    ServiceWorkerRegistration: undefined,
    setTimeout,
    clearTimeout
  });

  loadIntoContext(ctx, 'src/inject/screen-share-hook.js');

  // 1. Notifications allowed before Guard enables blocking
  const n1 = new windowObj.Notification('Allowed', { body: 'ok' });
  assert.equal(n1.isReal, true);

  // 2. Enable notification blocking from content bridge
  for (const fn of messageListeners) {
    fn({ data: { source: 'sspg-content', type: 'SET_BLOCK_NOTIFICATIONS', enabled: true } });
  }
  const n2 = new windowObj.Notification('Blocked', { body: 'secret' });
  assert.equal(n2.isReal, undefined);
  assert.equal(typeof n2.close, 'function');

  // 3. getDisplayMedia start and ended tracking
  const md = new FakeMediaDevices();
  await md.getDisplayMedia({ video: true });
  assert.deepEqual({ ...posted[0] }, { source: 'sspg-main-hook', type: 'STARTED' });

  stopTrackFn();
  assert.deepEqual({ ...posted[1] }, { source: 'sspg-main-hook', type: 'STOPPED' });

  // 4. Legacy getUserMedia desktop capture triggers STARTED as well
  await md.getUserMedia({ video: { mandatory: { chromeMediaSource: 'desktop' } } });
  assert.deepEqual({ ...posted[2] }, { source: 'sspg-main-hook', type: 'STARTED' });
});

test('background service worker orchestrates auto share, panic curtain, reveal, and cleanup', async () => {
  const localStore = {};
  const sessionStore = {};
  const sentMessages = [];
  let badgeText = '';
  let storageChangedCb = null;
  let onMessageCb = null;
  let onCommandCb = null;
  let onRemovedCb = null;

  const mockTabs = [
    { id: 1, active: true, url: 'https://meet.google.com/abc-def' },
    { id: 2, active: false, url: 'https://mail.google.com/mail/u/0/' },
    { id: 3, active: false, url: 'https://example.com/docs' }
  ];

  const chromeMock = {
    storage: {
      local: {
        async get(key) {
          return typeof key === 'string' ? { [key]: localStore[key] } : { ...localStore };
        },
        async set(obj) {
          Object.assign(localStore, obj);
          if (storageChangedCb) {
            const changes = {};
            for (const k of Object.keys(obj)) changes[k] = { newValue: obj[k] };
            storageChangedCb(changes, 'local');
          }
        }
      },
      session: {
        async get(keys) {
          const out = {};
          const list = Array.isArray(keys) ? keys : [keys];
          for (const k of list) out[k] = sessionStore[k];
          return out;
        },
        async set(obj) {
          Object.assign(sessionStore, obj);
        }
      },
      onChanged: {
        addListener(fn) {
          storageChangedCb = fn;
        }
      }
    },
    action: {
      async setBadgeText({ text }) {
        badgeText = text;
      },
      async setBadgeBackgroundColor() {},
      async setTitle() {}
    },
    tabs: {
      async query(q) {
        if (q && q.active) return mockTabs.filter((t) => t.active);
        return mockTabs;
      },
      async get(tabId) {
        return mockTabs.find((t) => t.id === tabId);
      },
      async sendMessage(tabId, msg) {
        sentMessages.push({ tabId, msg });
      },
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} },
      onRemoved: {
        addListener(fn) {
          onRemovedCb = fn;
        }
      }
    },
    windows: {
      onFocusChanged: { addListener() {} }
    },
    commands: {
      onCommand: {
        addListener(fn) {
          onCommandCb = fn;
        }
      }
    },
    runtime: {
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: {
        addListener(fn) {
          onMessageCb = fn;
        }
      }
    },
    scripting: {
      async insertCSS() {},
      async executeScript() {}
    }
  };

  const ctx = vm.createContext({
    chrome: chromeMock,
    importScripts(...paths) {
      for (const p of paths) {
        loadIntoContext(ctx, p.replace(/^\//, ''));
      }
    }
  });
  ctx.globalThis = ctx;
  ctx.self = ctx;

  loadIntoContext(ctx, 'src/background/background.js');

  const sendRuntimeMsg = (msg, tabId = 1) =>
    new Promise((resolve) => {
      onMessageCb(msg, { tab: { id: tabId } }, resolve);
    });

  // 1. Auto screen share starts on tab 1
  await sendRuntimeMsg({ type: 'SSPG_SCREEN_SHARE_STARTED' }, 1);
  assert.equal(badgeText, 'ON');

  const statusOn = await sendRuntimeMsg({ type: 'SSPG_GET_STATUS' }, 1);
  assert.equal(statusOn.guardActive, true);
  assert.equal(statusOn.reason, 'auto_screenshare');
  assert.equal(statusOn.protectedTabsCount, 2);
  assert.equal(statusOn.currentTabRevealed, true);

  // Verify background tabs 2 & 3 received APPLY_STATE with isRevealed: false and HUD sent to active tab 1
  const tab2Apply = sentMessages.filter((m) => m.tabId === 2 && m.msg.type === 'SSPG_APPLY_STATE').pop();
  const tab3Apply = sentMessages.filter((m) => m.tabId === 3 && m.msg.type === 'SSPG_APPLY_STATE').pop();
  assert.equal(tab2Apply.msg.guardActive, true);
  assert.equal(tab2Apply.msg.isBackgroundTab, true);
  assert.equal(tab2Apply.msg.isRevealed, false);
  assert.equal(tab3Apply.msg.isRevealed, false);
  assert.ok(sentMessages.some((m) => m.tabId === 1 && m.msg.type === 'SSPG_SHOW_BOOKMARKS_HUD'));

  // 2. Panic Curtain on active tab 1 via command
  await onCommandCb('panic-curtain');
  const statusPanic = await sendRuntimeMsg({ type: 'SSPG_GET_STATUS' }, 1);
  assert.equal(statusPanic.currentTabForcedCurtain, true);

  // 3. Reveal tab clears forced curtain
  await sendRuntimeMsg({ type: 'SSPG_REVEAL_TAB', tabId: 1 }, 1);
  const statusRevealed = await sendRuntimeMsg({ type: 'SSPG_GET_STATUS' }, 1);
  assert.equal(statusRevealed.currentTabForcedCurtain, false);
  assert.equal(statusRevealed.currentTabRevealed, true);

  // 4. Closing Meet tab 1 ends share session cleanly
  await onRemovedCb(1);
  const statusOff = await sendRuntimeMsg({ type: 'SSPG_GET_STATUS' }, 2);
  assert.equal(statusOff.guardActive, false);
  assert.equal(badgeText, '');
});
