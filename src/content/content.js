(function (root) {
  'use strict';

  const SSPG = (root.SSPG = root.SSPG || {});
  if (root.__sspgContentInitialized) return;
  root.__sspgContentInitialized = true;

  const { MSG, STORAGE_KEYS, DEFAULT_SETTINGS, detectors } = SSPG;

  const tabMasker = new SSPG.TabMasker();
  const blurEngine = new SSPG.BlurEngine(
    () => {
      chrome.runtime.sendMessage({ type: MSG.REVEAL_TAB });
    },
    async (hostname, selector) => {
      const res = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
      const current = Object.assign({}, DEFAULT_SETTINGS, res[STORAGE_KEYS.SETTINGS] || {});
      const map = Object.assign({}, current.customSelectors || {});
      const list = Array.isArray(map[hostname]) ? map[hostname].slice() : [];
      if (!list.includes(selector)) {
        list.push(selector);
        map[hostname] = list;
        current.customSelectors = map;
        await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: current });
      }
    }
  );

  let lastState = null;

  function syncNotificationBlocking(state) {
    const settings = state.settings || DEFAULT_SETTINGS;
    const hostname = detectors.normalizeHostname(location.hostname);
    const isWhitelisted = detectors.isWhitelistedDomain(hostname, settings);
    const shouldBlock = Boolean(state.guardActive && settings.blockNotifications && !isWhitelisted);
    window.postMessage(
      { source: 'sspg-content', type: 'SET_BLOCK_NOTIFICATIONS', enabled: shouldBlock },
      '*'
    );
  }

  function applyState(state) {
    lastState = state;
    const settings = state.settings || DEFAULT_SETTINGS;

    const shouldMaskTab = Boolean(
      state.guardActive && settings.maskOtherTabs && state.isBackgroundTab
    );

    if (shouldMaskTab) {
      tabMasker.apply(settings);
    } else {
      tabMasker.restore();
    }

    syncNotificationBlocking(state);

    if (document.readyState === 'loading') {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          if (lastState) {
            blurEngine.apply(lastState);
          }
        },
        { once: true }
      );
    } else {
      blurEngine.apply(state);
    }
  }

  // Bridge MAIN-world getDisplayMedia events to Background Service Worker
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.source !== 'sspg-main-hook') return;

    if (data.type === 'STARTED') {
      chrome.runtime.sendMessage({ type: MSG.SCREEN_SHARE_STARTED });
    } else if (data.type === 'STOPPED') {
      chrome.runtime.sendMessage({ type: MSG.SCREEN_SHARE_STOPPED, all: false });
    } else if (data.type === 'STOPPED_ALL') {
      chrome.runtime.sendMessage({ type: MSG.SCREEN_SHARE_STOPPED, all: true });
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    if (message.type === MSG.APPLY_STATE) {
      applyState(message);
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === MSG.START_ELEMENT_PICKER) {
      blurEngine.startElementPicker();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === MSG.START_SPOTLIGHT) {
      blurEngine.startSpotlightMode();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === MSG.SHOW_BOOKMARKS_HUD) {
      blurEngine.showBookmarksHud();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === MSG.GET_PAGE_STATS) {
      sendResponse(blurEngine.getStats());
      return false;
    }

    if (message.type === MSG.PING) {
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });

  // Initial state sync on load
  chrome.runtime.sendMessage({ type: MSG.GET_STATUS }, (res) => {
    if (chrome.runtime.lastError || !res) return;
    applyState({
      guardActive: res.guardActive,
      isBackgroundTab: document.hidden,
      isRevealed: Boolean(res.currentTabRevealed),
      isForcedCurtain: Boolean(res.currentTabForcedCurtain),
      settings: res.settings
    });
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
