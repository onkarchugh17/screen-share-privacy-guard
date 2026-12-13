importScripts('/src/shared/defaults.js', '/src/shared/detectors.js');

const { STORAGE_KEYS, DEFAULT_SETTINGS, MSG } = globalThis.SSPG;

const sessionStorageArea = chrome.storage.session || chrome.storage.local;

const CONTENT_SCRIPT_FILES = [
  '/src/shared/defaults.js',
  '/src/shared/detectors.js',
  '/src/content/tab-masker.js',
  '/src/content/blur-engine.js',
  '/src/content/content.js'
];

const CONTENT_CSS_FILES = ['/src/content/content.css'];

function isInjectableUrl(url) {
  return typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'));
}

async function getSettings() {
  const res = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return Object.assign({}, DEFAULT_SETTINGS, res[STORAGE_KEYS.SETTINGS] || {});
}

async function getSessionState() {
  const res = await sessionStorageArea.get([
    STORAGE_KEYS.MANUAL_ENABLED,
    STORAGE_KEYS.SHARE_SESSIONS,
    STORAGE_KEYS.REVEALED_TABS,
    STORAGE_KEYS.FORCED_CURTAIN_TABS,
    STORAGE_KEYS.HUD_SHOWN,
    'sspg_auto_suppressed'
  ]);
  return {
    manualEnabled: Boolean(res[STORAGE_KEYS.MANUAL_ENABLED]),
    shareSessions: res[STORAGE_KEYS.SHARE_SESSIONS] || {},
    revealedTabs: res[STORAGE_KEYS.REVEALED_TABS] || {},
    forcedCurtainTabs: res[STORAGE_KEYS.FORCED_CURTAIN_TABS] || {},
    hudShown: Boolean(res[STORAGE_KEYS.HUD_SHOWN]),
    autoSuppressed: Boolean(res.sspg_auto_suppressed)
  };
}

async function computeEffectiveState() {
  const [settings, session] = await Promise.all([getSettings(), getSessionState()]);
  const shareTabIds = Object.keys(session.shareSessions);
  const autoDetected = settings.autoDetectScreenShare && shareTabIds.length > 0;
  const guardActive = session.manualEnabled || (autoDetected && !session.autoSuppressed);

  let reason = 'standby';
  if (guardActive) {
    reason = autoDetected && !session.autoSuppressed ? 'auto_screenshare' : 'manual';
  }

  return {
    guardActive,
    reason,
    autoDetected,
    manualEnabled: session.manualEnabled,
    autoSuppressed: session.autoSuppressed,
    shareTabCount: shareTabIds.length,
    revealedTabs: session.revealedTabs,
    forcedCurtainTabs: session.forcedCurtainTabs,
    hudShown: session.hudShown,
    settings
  };
}

async function updateBadge(state) {
  if (state.guardActive) {
    await chrome.action.setBadgeText({ text: 'ON' });
    await chrome.action.setBadgeBackgroundColor({
      color: state.reason === 'auto_screenshare' ? '#10b981' : '#6366f1'
    });
    await chrome.action.setTitle({
      title:
        state.reason === 'auto_screenshare'
          ? 'Screen Share Privacy Guard: ACTIVE (Screen Share Detected)'
          : 'Screen Share Privacy Guard: ACTIVE (Manual)'
    });
  } else {
    await chrome.action.setBadgeText({ text: '' });
    await chrome.action.setTitle({
      title: 'Screen Share Privacy Guard: Standby'
    });
  }
}

async function injectIntoTab(tabId) {
  try {
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: CONTENT_CSS_FILES
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      files: CONTENT_SCRIPT_FILES
    });
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ['/src/inject/screen-share-hook.js'],
      world: 'MAIN'
    });
    return true;
  } catch {
    return false;
  }
}

async function sendStateToTab(tab, state) {
  if (!tab || !tab.id || !isInjectableUrl(tab.url)) return;

  const key = String(tab.id);
  const payload = {
    type: MSG.APPLY_STATE,
    guardActive: state.guardActive,
    isBackgroundTab: !tab.active,
    isRevealed: Boolean(state.revealedTabs[key]),
    isForcedCurtain: Boolean(state.forcedCurtainTabs[key]),
    settings: state.settings
  };

  try {
    await chrome.tabs.sendMessage(tab.id, payload);
  } catch {
    if (state.guardActive) {
      const injected = await injectIntoTab(tab.id);
      if (injected) {
        try {
          await chrome.tabs.sendMessage(tab.id, payload);
        } catch {
          // Restricted or unloaded page; ignore safely
        }
      }
    }
  }
}

async function maybeShowBookmarksHud(state, tabs) {
  if (!state.guardActive) {
    if (state.hudShown) {
      await sessionStorageArea.set({ [STORAGE_KEYS.HUD_SHOWN]: false });
    }
    return;
  }
  if (state.hudShown || !state.settings.showBookmarksHint) return;

  await sessionStorageArea.set({ [STORAGE_KEYS.HUD_SHOWN]: true });
  const activeTab = tabs.find((t) => t.active && isInjectableUrl(t.url));
  if (activeTab) {
    try {
      await chrome.tabs.sendMessage(activeTab.id, { type: MSG.SHOW_BOOKMARKS_HUD });
    } catch {
      // Ignore if tab cannot receive HUD
    }
  }
}

async function syncAllTabs() {
  const state = await computeEffectiveState();
  await updateBadge(state);

  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((tab) => sendStateToTab(tab, state)));
  await maybeShowBookmarksHud(state, tabs);
  return state;
}

async function setGuardDesiredState(enabled) {
  const session = await getSessionState();
  const hasActiveShare = Object.keys(session.shareSessions).length > 0;

  if (enabled) {
    const revealed = Object.assign({}, session.revealedTabs);
    const settings = await getSettings();
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (
      activeTab &&
      activeTab.id &&
      activeTab.url &&
      !globalThis.SSPG.detectors.isSensitiveDomain(activeTab.url, settings)
    ) {
      revealed[String(activeTab.id)] = true;
    }
    await sessionStorageArea.set({
      [STORAGE_KEYS.MANUAL_ENABLED]: hasActiveShare ? false : true,
      sspg_auto_suppressed: false,
      [STORAGE_KEYS.REVEALED_TABS]: revealed
    });
  } else {
    await sessionStorageArea.set({
      [STORAGE_KEYS.MANUAL_ENABLED]: false,
      sspg_auto_suppressed: hasActiveShare,
      [STORAGE_KEYS.REVEALED_TABS]: {},
      [STORAGE_KEYS.FORCED_CURTAIN_TABS]: {},
      [STORAGE_KEYS.HUD_SHOWN]: false
    });
  }
  return syncAllTabs();
}

async function toggleGuard() {
  const state = await computeEffectiveState();
  return setGuardDesiredState(!state.guardActive);
}

async function toggleRevealTab(tabId) {
  if (!tabId) return null;
  const session = await getSessionState();
  const revealed = Object.assign({}, session.revealedTabs);
  const forced = Object.assign({}, session.forcedCurtainTabs);
  const key = String(tabId);

  if (forced[key]) {
    delete forced[key];
    revealed[key] = true;
  } else if (revealed[key]) {
    delete revealed[key];
  } else {
    revealed[key] = true;
  }

  await sessionStorageArea.set({
    [STORAGE_KEYS.REVEALED_TABS]: revealed,
    [STORAGE_KEYS.FORCED_CURTAIN_TABS]: forced
  });
  return syncAllTabs();
}

async function togglePanicCurtain(tabId) {
  if (!tabId) return null;
  const session = await getSessionState();
  const state = await computeEffectiveState();
  const forced = Object.assign({}, session.forcedCurtainTabs);
  const revealed = Object.assign({}, session.revealedTabs);
  const key = String(tabId);

  if (!state.guardActive) {
    // Panic shortcut activates Guard AND immediately drops curtain on this tab
    const hasActiveShare = Object.keys(session.shareSessions).length > 0;
    forced[key] = true;
    delete revealed[key];
    await sessionStorageArea.set({
      [STORAGE_KEYS.MANUAL_ENABLED]: hasActiveShare ? false : true,
      sspg_auto_suppressed: false,
      [STORAGE_KEYS.FORCED_CURTAIN_TABS]: forced,
      [STORAGE_KEYS.REVEALED_TABS]: revealed
    });
    return syncAllTabs();
  }

  if (forced[key]) {
    delete forced[key];
  } else {
    forced[key] = true;
    delete revealed[key];
  }

  await sessionStorageArea.set({
    [STORAGE_KEYS.FORCED_CURTAIN_TABS]: forced,
    [STORAGE_KEYS.REVEALED_TABS]: revealed
  });
  return syncAllTabs();
}

async function handleShareStarted(tabId) {
  if (!tabId) return;
  const [session, settings] = await Promise.all([getSessionState(), getSettings()]);
  const shares = Object.assign({}, session.shareSessions);
  const revealed = Object.assign({}, session.revealedTabs);
  const key = String(tabId);
  shares[key] = (shares[key] || 0) + 1;

  // Keep the call tab where screen sharing started usable unless it is itself a sensitive domain
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab && tab.url && !globalThis.SSPG.detectors.isSensitiveDomain(tab.url, settings)) {
      revealed[key] = true;
    }
  } catch {
    revealed[key] = true;
  }

  await sessionStorageArea.set({
    [STORAGE_KEYS.SHARE_SESSIONS]: shares,
    [STORAGE_KEYS.REVEALED_TABS]: revealed,
    sspg_auto_suppressed: false
  });
  await syncAllTabs();
}

async function handleShareStopped(tabId, clearAllForTab = false) {
  if (!tabId) return;
  const session = await getSessionState();
  const shares = Object.assign({}, session.shareSessions);
  const key = String(tabId);
  if (!shares[key]) return;

  if (clearAllForTab || shares[key] <= 1) {
    delete shares[key];
  } else {
    shares[key] -= 1;
  }

  const updates = { [STORAGE_KEYS.SHARE_SESSIONS]: shares };
  if (Object.keys(shares).length === 0) {
    updates.sspg_auto_suppressed = false;
    updates[STORAGE_KEYS.REVEALED_TABS] = {};
    updates[STORAGE_KEYS.FORCED_CURTAIN_TABS] = {};
    updates[STORAGE_KEYS.HUD_SHOWN] = false;
  }
  await sessionStorageArea.set(updates);
  await syncAllTabs();
}

// Lifecycle & Tab Event Listeners
chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  const prev = existing[STORAGE_KEYS.SETTINGS];
  if (!prev) {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: DEFAULT_SETTINGS });
  } else if (!prev.settingsVersion || prev.settingsVersion < DEFAULT_SETTINGS.settingsVersion) {
    const migrated = Object.assign({}, DEFAULT_SETTINGS, {
      maskPreset: prev.maskPreset || DEFAULT_SETTINGS.maskPreset,
      customMaskTitle: prev.customMaskTitle || DEFAULT_SETTINGS.customMaskTitle,
      blurIntensity: prev.blurIntensity || DEFAULT_SETTINGS.blurIntensity,
      peekBehavior: prev.peekBehavior || DEFAULT_SETTINGS.peekBehavior,
      customKeywords: Array.isArray(prev.customKeywords) ? prev.customKeywords : [],
      whitelistedDomains: Array.isArray(prev.whitelistedDomains) ? prev.whitelistedDomains : [],
      alwaysProtectDomains: Array.isArray(prev.alwaysProtectDomains) ? prev.alwaysProtectDomains : [],
      customSelectors: prev.customSelectors || {}
    });
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: migrated });
  }
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (isInjectableUrl(tab.url)) {
      await injectIntoTab(tab.id);
    }
  }
  await syncAllTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  await sessionStorageArea.set({
    [STORAGE_KEYS.SHARE_SESSIONS]: {},
    [STORAGE_KEYS.REVEALED_TABS]: {},
    [STORAGE_KEYS.FORCED_CURTAIN_TABS]: {},
    [STORAGE_KEYS.HUD_SHOWN]: false,
    sspg_auto_suppressed: false
  });
  await syncAllTabs();
});

chrome.tabs.onActivated.addListener(async () => {
  await syncAllTabs();
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading') {
    await handleShareStopped(tabId, true);
  }
  if (changeInfo.status === 'complete') {
    const state = await computeEffectiveState();
    if (state.guardActive) {
      await sendStateToTab(tab, state);
    }
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await handleShareStopped(tabId, true);
  const session = await getSessionState();
  const key = String(tabId);
  const updates = {};
  if (session.revealedTabs[key]) {
    const revealed = Object.assign({}, session.revealedTabs);
    delete revealed[key];
    updates[STORAGE_KEYS.REVEALED_TABS] = revealed;
  }
  if (session.forcedCurtainTabs[key]) {
    const forced = Object.assign({}, session.forcedCurtainTabs);
    delete forced[key];
    updates[STORAGE_KEYS.FORCED_CURTAIN_TABS] = forced;
  }
  if (Object.keys(updates).length > 0) {
    await sessionStorageArea.set(updates);
  }
});

chrome.windows.onFocusChanged.addListener(async () => {
  await syncAllTabs();
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName === 'local' && changes[STORAGE_KEYS.SETTINGS]) {
    await syncAllTabs();
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (command === 'toggle-privacy-guard') {
    await toggleGuard();
  } else if (command === 'reveal-current-tab' && activeTab) {
    await toggleRevealTab(activeTab.id);
  } else if (command === 'panic-curtain' && activeTab) {
    await togglePanicCurtain(activeTab.id);
  } else if (command === 'pick-element-to-blur' && activeTab && isInjectableUrl(activeTab.url)) {
    try {
      await chrome.tabs.sendMessage(activeTab.id, { type: MSG.START_ELEMENT_PICKER });
    } catch {
      // Ignore on restricted pages
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  (async () => {
    switch (message.type) {
      case MSG.GET_STATUS: {
        const state = await computeEffectiveState();
        const tabs = await chrome.tabs.query({});
        const protectedTabsCount = state.guardActive
          ? tabs.filter((t) => !t.active && isInjectableUrl(t.url)).length
          : 0;
        const senderKey = sender.tab && sender.tab.id ? String(sender.tab.id) : '';
        sendResponse({
          ...state,
          protectedTabsCount,
          currentTabRevealed: senderKey ? Boolean(state.revealedTabs[senderKey]) : false,
          currentTabForcedCurtain: senderKey ? Boolean(state.forcedCurtainTabs[senderKey]) : false
        });
        break;
      }
      case MSG.TOGGLE_MANUAL: {
        const state = await toggleGuard();
        sendResponse(state);
        break;
      }
      case MSG.SET_MANUAL: {
        const state = await setGuardDesiredState(Boolean(message.enabled));
        sendResponse(state);
        break;
      }
      case MSG.SCREEN_SHARE_STARTED: {
        const tabId = sender.tab && sender.tab.id;
        await handleShareStarted(tabId);
        sendResponse({ ok: true });
        break;
      }
      case MSG.SCREEN_SHARE_STOPPED: {
        const tabId = sender.tab && sender.tab.id;
        await handleShareStopped(tabId, Boolean(message.all));
        sendResponse({ ok: true });
        break;
      }
      case MSG.REVEAL_TAB: {
        const targetTabId = message.tabId || (sender.tab && sender.tab.id);
        const state = await toggleRevealTab(targetTabId);
        sendResponse(state);
        break;
      }
      case MSG.PANIC_CURTAIN: {
        const targetTabId = message.tabId || (sender.tab && sender.tab.id);
        const state = await togglePanicCurtain(targetTabId);
        sendResponse(state);
        break;
      }
      case MSG.SETTINGS_UPDATED: {
        const state = await syncAllTabs();
        sendResponse(state);
        break;
      }
      default:
        sendResponse({ ok: false });
    }
  })();

  return true;
});
