(function () {
  'use strict';

  const { MSG, STORAGE_KEYS, DEFAULT_SETTINGS, PROFILE_PRESETS, detectors } = globalThis.SSPG;

  const statusCard = document.getElementById('status-card');
  const statusLabel = document.getElementById('status-label');
  const statusSub = document.getElementById('status-sub');
  const masterToggle = document.getElementById('master-toggle');
  const protectedTabsCount = document.getElementById('protected-tabs-count');
  const blurredItemsCount = document.getElementById('blurred-items-count');
  const curtainModeSelect = document.getElementById('curtain-mode');
  const btnPickBlur = document.getElementById('btn-pick-blur');
  const btnSpotlight = document.getElementById('btn-spotlight');
  const btnRevealTab = document.getElementById('btn-reveal-tab');
  const btnPanicCurtain = document.getElementById('btn-panic-curtain');
  const btnWhitelistSite = document.getElementById('btn-whitelist-site');
  const whitelistLabel = document.getElementById('whitelist-label');
  const keywordForm = document.getElementById('keyword-form');
  const keywordInput = document.getElementById('keyword-input');
  const keywordError = document.getElementById('keyword-error');
  const keywordChips = document.getElementById('keyword-chips');

  let currentSettings = Object.assign({}, DEFAULT_SETTINGS);
  let activeTab = null;
  let activeHostname = '';

  function isHttpTab(tab) {
    return tab && tab.url && (tab.url.startsWith('http://') || tab.url.startsWith('https://'));
  }

  function renderStatus(state) {
    masterToggle.checked = Boolean(state.guardActive);
    statusCard.classList.toggle('active', Boolean(state.guardActive));
    statusCard.classList.toggle('standby', !state.guardActive);

    if (state.guardActive) {
      if (state.reason === 'auto_screenshare') {
        statusLabel.textContent = 'Active (Auto Screen Share)';
        statusSub.textContent = 'Screen share detected — tabs & secrets protected';
      } else {
        statusLabel.textContent = 'Active (Manual)';
        statusSub.textContent = 'Privacy Guard is protecting tabs & sensitive data';
      }
    } else if (state.autoDetected && state.autoSuppressed) {
      statusLabel.textContent = 'Paused';
      statusSub.textContent = 'Screen share active, manually paused';
    } else {
      statusLabel.textContent = 'Standby';
      statusSub.textContent = 'Auto-activates on screen share (or Alt+Shift+P)';
    }

    protectedTabsCount.textContent = String(state.protectedTabsCount || 0);
  }

  function renderSettings(settings) {
    currentSettings = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    document.querySelectorAll('[data-setting]').forEach((el) => {
      const key = el.dataset.setting;
      el.checked = Boolean(currentSettings[key]);
    });
    curtainModeSelect.value = currentSettings.curtainMode || 'sensitive';

    document.querySelectorAll('.preset-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.profile === currentSettings.activeProfile);
    });

    renderWhitelistButton();
    renderKeywords();
  }

  function renderKeywords() {
    keywordChips.innerHTML = '';
    const list = Array.isArray(currentSettings.customKeywords) ? currentSettings.customKeywords : [];
    if (list.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'keyword-empty';
      empty.textContent = 'No custom keywords yet.';
      keywordChips.appendChild(empty);
      return;
    }

    for (const kw of list) {
      const chip = document.createElement('span');
      chip.className = 'keyword-chip' + (kw.startsWith('/') ? ' is-regex' : '');
      const label = document.createElement('span');
      label.textContent = kw;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.title = 'Remove';
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        const updated = list.filter((item) => item !== kw);
        saveSettings({ customKeywords: updated });
      });
      chip.appendChild(label);
      chip.appendChild(removeBtn);
      keywordChips.appendChild(chip);
    }
  }

  function renderWhitelistButton() {
    if (!activeHostname) {
      btnWhitelistSite.disabled = true;
      whitelistLabel.textContent = 'Unavailable on this page';
      btnWhitelistSite.classList.remove('trusted');
      return;
    }
    btnWhitelistSite.disabled = false;
    const isTrusted = detectors.isWhitelistedDomain(activeHostname, currentSettings);
    if (isTrusted) {
      btnWhitelistSite.classList.add('trusted');
      whitelistLabel.textContent = `Trusted: ${activeHostname} (Click to protect)`;
    } else {
      btnWhitelistSite.classList.remove('trusted');
      whitelistLabel.textContent = `Trust ${activeHostname} (Don't blur)`;
    }
  }

  async function saveSettings(patch) {
    const res = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    const merged = Object.assign({}, DEFAULT_SETTINGS, res[STORAGE_KEYS.SETTINGS] || {}, patch);
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: merged });
    renderSettings(merged);
    await refreshStatus();
    setTimeout(refreshPageStats, 250);
  }

  async function refreshPageStats() {
    const httpOk = isHttpTab(activeTab);
    btnPickBlur.disabled = !httpOk;
    btnSpotlight.disabled = !httpOk;
    btnRevealTab.disabled = !httpOk;
    btnPanicCurtain.disabled = !httpOk;

    if (!httpOk) {
      blurredItemsCount.textContent = '0';
      return;
    }
    try {
      const stats = await chrome.tabs.sendMessage(activeTab.id, { type: MSG.GET_PAGE_STATS });
      if (stats && typeof stats.blurredCount === 'number') {
        blurredItemsCount.textContent = String(stats.blurredCount);
      }
    } catch {
      blurredItemsCount.textContent = '0';
    }
  }

  async function refreshStatus() {
    const state = await chrome.runtime.sendMessage({ type: MSG.GET_STATUS });
    if (state) {
      renderStatus(state);
      renderSettings(state.settings);
    }
    await refreshPageStats();
  }

  async function init() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs[0] || null;
    activeHostname = isHttpTab(activeTab) ? detectors.normalizeHostname(activeTab.url) : '';

    await refreshStatus();

    masterToggle.addEventListener('change', async () => {
      const state = await chrome.runtime.sendMessage({
        type: MSG.SET_MANUAL,
        enabled: masterToggle.checked
      });
      if (state) {
        await refreshStatus();
      }
    });

    document.querySelectorAll('.preset-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.profile;
        const preset = PROFILE_PRESETS[key];
        if (!preset) return;
        saveSettings({ ...preset.settings, activeProfile: key });
      });
    });

    document.querySelectorAll('[data-setting]').forEach((el) => {
      el.addEventListener('change', () => {
        const key = el.dataset.setting;
        saveSettings({ [key]: el.checked, activeProfile: 'custom' });
      });
    });

    curtainModeSelect.addEventListener('change', () => {
      saveSettings({ curtainMode: curtainModeSelect.value, activeProfile: 'custom' });
    });

    btnPickBlur.addEventListener('click', async () => {
      if (!isHttpTab(activeTab)) return;
      try {
        await chrome.tabs.sendMessage(activeTab.id, { type: MSG.START_ELEMENT_PICKER });
        window.close();
      } catch {
        // Ignore
      }
    });

    btnSpotlight.addEventListener('click', async () => {
      if (!isHttpTab(activeTab)) return;
      try {
        await chrome.tabs.sendMessage(activeTab.id, { type: MSG.START_SPOTLIGHT });
        window.close();
      } catch {
        // Ignore
      }
    });

    btnRevealTab.addEventListener('click', async () => {
      if (!activeTab) return;
      await chrome.runtime.sendMessage({ type: MSG.REVEAL_TAB, tabId: activeTab.id });
      await refreshStatus();
    });

    btnPanicCurtain.addEventListener('click', async () => {
      if (!activeTab) return;
      await chrome.runtime.sendMessage({ type: MSG.PANIC_CURTAIN, tabId: activeTab.id });
      await refreshStatus();
    });

    btnWhitelistSite.addEventListener('click', async () => {
      if (!activeHostname) return;
      const list = Array.isArray(currentSettings.whitelistedDomains)
        ? currentSettings.whitelistedDomains.slice()
        : [];
      const isTrusted = detectors.isWhitelistedDomain(activeHostname, currentSettings);
      let updated;
      if (isTrusted) {
        updated = list.filter((d) => detectors.normalizeHostname(d) !== activeHostname);
      } else {
        updated = [...list, activeHostname];
      }
      await saveSettings({ whitelistedDomains: updated });
    });

    keywordForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const check = detectors.validateKeywordEntry(keywordInput.value);
      if (!check.valid) {
        keywordError.textContent = check.reason;
        keywordError.hidden = false;
        return;
      }
      keywordError.hidden = true;
      const list = Array.isArray(currentSettings.customKeywords)
        ? currentSettings.customKeywords.slice()
        : [];
      if (!list.includes(check.value)) {
        list.push(check.value);
        await saveSettings({ customKeywords: list });
      }
      keywordInput.value = '';
    });

    const openOptions = (e) => {
      e.preventDefault();
      chrome.runtime.openOptionsPage();
    };
    document.getElementById('open-options').addEventListener('click', openOptions);
    document.getElementById('footer-settings-link').addEventListener('click', openOptions);
  }

  init();
})();
