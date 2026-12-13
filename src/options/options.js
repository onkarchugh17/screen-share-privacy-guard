(function () {
  'use strict';

  const { STORAGE_KEYS, DEFAULT_SETTINGS, detectors } = globalThis.SSPG;

  const maskPreset = document.getElementById('mask-preset');
  const customMaskTitle = document.getElementById('custom-mask-title');
  const customTitleField = document.getElementById('custom-title-field');
  const blurIntensity = document.getElementById('blur-intensity');
  const blurVal = document.getElementById('blur-val');
  const peekBehavior = document.getElementById('peek-behavior');
  const customKeywords = document.getElementById('custom-keywords');
  const keywordsError = document.getElementById('keywords-error');
  const whitelistedDomains = document.getElementById('whitelisted-domains');
  const alwaysProtectDomains = document.getElementById('always-protect-domains');
  const selectorsList = document.getElementById('custom-selectors-list');
  const saveToast = document.getElementById('save-toast');
  const exportBtn = document.getElementById('export-rules');
  const importBtn = document.getElementById('import-rules-btn');
  const importFile = document.getElementById('import-rules-file');
  const importError = document.getElementById('import-error');

  let currentSettings = Object.assign({}, DEFAULT_SETTINGS);

  function showToast(text = 'Saved') {
    saveToast.textContent = text;
    saveToast.classList.add('visible');
    setTimeout(() => saveToast.classList.remove('visible'), 1700);
  }

  function parseLines(text, normalizeDomain = false) {
    return text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (normalizeDomain ? detectors.normalizeHostname(s) : s))
      .filter(Boolean);
  }

  function sanitizeImportedSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('JSON must be a settings object.');
    }
    const allowedKeys = new Set(Object.keys(DEFAULT_SETTINGS));
    const sanitized = Object.assign({}, DEFAULT_SETTINGS);

    for (const [key, val] of Object.entries(raw)) {
      if (!allowedKeys.has(key)) continue;
      const defaultVal = DEFAULT_SETTINGS[key];
      if (typeof defaultVal === 'boolean' && typeof val === 'boolean') {
        sanitized[key] = val;
      } else if (typeof defaultVal === 'number' && typeof val === 'number' && Number.isFinite(val)) {
        sanitized[key] = Math.min(24, Math.max(2, val));
      } else if (typeof defaultVal === 'string' && typeof val === 'string') {
        sanitized[key] = val;
      } else if (Array.isArray(defaultVal) && Array.isArray(val)) {
        sanitized[key] = val.filter((item) => typeof item === 'string' && item.trim().length > 0);
      } else if (key === 'customSelectors' && val && typeof val === 'object' && !Array.isArray(val)) {
        const cleanMap = {};
        for (const [host, sels] of Object.entries(val)) {
          const cleanHost = detectors.normalizeHostname(host);
          if (cleanHost && Array.isArray(sels)) {
            cleanMap[cleanHost] = sels.filter((s) => typeof s === 'string' && s.trim().length > 0);
          }
        }
        sanitized.customSelectors = cleanMap;
      }
    }
    return sanitized;
  }

  function renderSelectors() {
    selectorsList.innerHTML = '';
    const map = currentSettings.customSelectors || {};
    const entries = Object.entries(map).flatMap(([host, sels]) =>
      (Array.isArray(sels) ? sels : []).map((sel) => ({ host, sel }))
    );

    if (entries.length === 0) {
      selectorsList.innerHTML = '<p class="hint">No custom blurred elements saved yet.</p>';
      return;
    }

    for (const { host, sel } of entries) {
      const row = document.createElement('div');
      row.className = 'selector-item';
      row.innerHTML = `
        <div class="selector-meta">
          <span class="selector-host"></span>
          <span class="selector-code"></span>
        </div>
        <button class="btn-danger" type="button">Remove</button>
      `;
      row.querySelector('.selector-host').textContent = host;
      row.querySelector('.selector-code').textContent = sel;
      row.querySelector('button').addEventListener('click', async () => {
        const nextMap = Object.assign({}, currentSettings.customSelectors);
        nextMap[host] = (nextMap[host] || []).filter((s) => s !== sel);
        if (nextMap[host].length === 0) delete nextMap[host];
        currentSettings.customSelectors = nextMap;
        await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: currentSettings });
        renderSelectors();
        showToast('Removed');
      });
      selectorsList.appendChild(row);
    }
  }

  function renderForm(settings) {
    currentSettings = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    maskPreset.value = currentSettings.maskPreset || 'lock';
    customMaskTitle.value = currentSettings.customMaskTitle || '';
    customTitleField.style.opacity = maskPreset.value === 'custom' ? '1' : '0.5';

    blurIntensity.value = String(currentSettings.blurIntensity || 8);
    blurVal.textContent = `${blurIntensity.value}px`;
    peekBehavior.value = currentSettings.peekBehavior || 'alt_hover';

    document.querySelectorAll('[data-setting]').forEach((el) => {
      el.checked = Boolean(currentSettings[el.dataset.setting]);
    });

    customKeywords.value = (currentSettings.customKeywords || []).join('\n');
    whitelistedDomains.value = (currentSettings.whitelistedDomains || []).join('\n');
    alwaysProtectDomains.value = (currentSettings.alwaysProtectDomains || []).join('\n');

    renderSelectors();
  }

  async function saveFromForm() {
    const rawKeywords = parseLines(customKeywords.value, false);
    const validKeywords = [];
    for (const entry of rawKeywords) {
      const check = detectors.validateKeywordEntry(entry);
      if (!check.valid) {
        keywordsError.textContent = `"${entry}": ${check.reason}`;
        keywordsError.hidden = false;
        return;
      }
      if (!validKeywords.includes(check.value)) {
        validKeywords.push(check.value);
      }
    }
    keywordsError.hidden = true;

    const next = Object.assign({}, currentSettings, {
      activeProfile: 'custom',
      maskPreset: maskPreset.value,
      customMaskTitle: customMaskTitle.value.trim() || '🔒 Private Tab',
      blurIntensity: Number(blurIntensity.value) || 8,
      peekBehavior: peekBehavior.value,
      customKeywords: validKeywords,
      whitelistedDomains: parseLines(whitelistedDomains.value, true),
      alwaysProtectDomains: parseLines(alwaysProtectDomains.value, true)
    });

    document.querySelectorAll('[data-setting]').forEach((el) => {
      next[el.dataset.setting] = el.checked;
    });

    currentSettings = next;
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
    showToast('Saved');
  }

  async function init() {
    const res = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    renderForm(res[STORAGE_KEYS.SETTINGS]);

    maskPreset.addEventListener('change', () => {
      customTitleField.style.opacity = maskPreset.value === 'custom' ? '1' : '0.5';
    });

    blurIntensity.addEventListener('input', () => {
      blurVal.textContent = `${blurIntensity.value}px`;
    });

    document.getElementById('save-btn').addEventListener('click', saveFromForm);

    document.getElementById('reset-defaults').addEventListener('click', async () => {
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: DEFAULT_SETTINGS });
      renderForm(DEFAULT_SETTINGS);
      showToast('Reset to defaults');
    });

    document.getElementById('clear-all-selectors').addEventListener('click', async () => {
      currentSettings.customSelectors = {};
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: currentSettings });
      renderSelectors();
      showToast('Cleared');
    });

    exportBtn.addEventListener('click', () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        version: '1.1.0',
        settings: currentSettings
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sspg-rules-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported');
    });

    importBtn.addEventListener('click', () => {
      importError.hidden = true;
      importFile.value = '';
      importFile.click();
    });

    importFile.addEventListener('change', async () => {
      const file = importFile.files && importFile.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const rawSettings = parsed && parsed.settings ? parsed.settings : parsed;
        const sanitized = sanitizeImportedSettings(rawSettings);
        currentSettings = sanitized;
        await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: sanitized });
        renderForm(sanitized);
        importError.hidden = true;
        showToast('Imported');
      } catch (err) {
        importError.textContent = `Import failed: ${err && err.message ? err.message : 'Invalid JSON'}`;
        importError.hidden = false;
      }
    });
  }

  init();
})();
