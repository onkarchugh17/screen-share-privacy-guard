(function (root) {
  'use strict';

  const SSPG = (root.SSPG = root.SSPG || {});

  SSPG.MASK_PRESETS = {
    lock: {
      label: '🔒 Private Tab',
      title: '🔒 Private Tab',
      metaTitle: 'Protected Page',
      metaDescription: 'Content hidden during screen sharing.'
    },
    dots: {
      label: '••••••',
      title: '••••••••••••',
      metaTitle: '••••••••',
      metaDescription: '••••••••••••••••••••••••••••••••'
    },
    blocks: {
      label: '██████',
      title: '████████████',
      metaTitle: '████████',
      metaDescription: '████████████████████████████████'
    },
    work: {
      label: 'Workspace Tab',
      title: 'Workspace Tab',
      metaTitle: 'Workspace Document',
      metaDescription: 'Workspace reference tab.'
    }
  };

  SSPG.PROFILE_PRESETS = {
    pair_programming: {
      label: 'Pair Dev',
      settings: {
        maskOtherTabs: true,
        curtainMode: 'sensitive',
        blurEnabled: true,
        blurEmails: true,
        blurPhones: false,
        blurSecrets: true,
        blurCardsAndUpi: true,
        blurIpAddresses: false,
        blurCurrency: false,
        blurPasswordInputs: true,
        blurSiteSidebars: true,
        blurSearchHistory: false,
        blurDevSaaS: true,
        blockNotifications: false,
        showBookmarksHint: true
      }
    },
    client_demo: {
      label: 'Client Demo',
      settings: {
        maskOtherTabs: true,
        curtainMode: 'sensitive',
        blurEnabled: true,
        blurEmails: true,
        blurPhones: true,
        blurSecrets: true,
        blurCardsAndUpi: true,
        blurIpAddresses: false,
        blurCurrency: true,
        blurPasswordInputs: true,
        blurSiteSidebars: true,
        blurSearchHistory: true,
        blurDevSaaS: true,
        blockNotifications: true,
        showBookmarksHint: true
      }
    },
    live_streaming: {
      label: 'Live Stream',
      settings: {
        maskOtherTabs: true,
        curtainMode: 'all_non_whitelisted',
        blurEnabled: true,
        blurEmails: true,
        blurPhones: true,
        blurSecrets: true,
        blurCardsAndUpi: true,
        blurIpAddresses: true,
        blurCurrency: true,
        blurPasswordInputs: true,
        blurSiteSidebars: true,
        blurSearchHistory: true,
        blurDevSaaS: true,
        blockNotifications: true,
        showBookmarksHint: true
      }
    }
  };

  SSPG.DEFAULT_SENSITIVE_DOMAINS = [
    'mail.google.com',
    'outlook.live.com',
    'outlook.office.com',
    'mail.yahoo.com',
    'web.whatsapp.com',
    'web.telegram.org',
    'app.slack.com',
    'discord.com',
    'messages.google.com',
    'chatgpt.com',
    'claude.ai',
    'gemini.google.com',
    'drive.google.com',
    'photos.google.com',
    'keep.google.com',
    'notion.so',
    'hdfcbank.com',
    'icicibank.com',
    'sbi.co.in',
    'chase.com',
    'paypal.com',
    'stripe.com'
  ];

  SSPG.DEFAULT_SETTINGS = {
    settingsVersion: 2,
    activeProfile: 'live_streaming',
    autoDetectScreenShare: true,
    maskOtherTabs: true,
    maskTabTitle: true,
    maskMetaTags: true,
    maskFavicon: true,
    maskPreset: 'lock',
    customMaskTitle: '🔒 Private Tab',

    // Background / sensitive tab full-page curtain
    curtainMode: 'all_non_whitelisted', // 'off' | 'sensitive' | 'all_non_whitelisted'

    // In-page sensitive info blurring
    blurEnabled: true,
    blurEmails: true,
    blurPhones: true,
    blurSecrets: true,
    blurCardsAndUpi: true,
    blurIpAddresses: true,
    blurCurrency: true,
    blurPasswordInputs: true,
    blurSiteSidebars: true,
    blurSearchHistory: true,
    blurDevSaaS: true,

    // Call hygiene
    blockNotifications: true,
    showBookmarksHint: true,

    // Peek & appearance
    blurIntensity: 8, // px
    peekBehavior: 'alt_hover', // 'alt_hover' | 'hover' | 'never'

    // Domain rules & custom selectors
    whitelistedDomains: [],
    alwaysProtectDomains: [],
    customKeywords: [],
    customSelectors: {} // { [hostname]: string[] }
  };

  SSPG.STORAGE_KEYS = {
    SETTINGS: 'sspg_settings',
    MANUAL_ENABLED: 'sspg_manual_enabled',
    SHARE_SESSIONS: 'sspg_share_sessions',
    REVEALED_TABS: 'sspg_revealed_tabs',
    FORCED_CURTAIN_TABS: 'sspg_forced_curtain_tabs',
    HUD_SHOWN: 'sspg_hud_shown'
  };

  SSPG.MSG = {
    GET_STATUS: 'SSPG_GET_STATUS',
    TOGGLE_MANUAL: 'SSPG_TOGGLE_MANUAL',
    SET_MANUAL: 'SSPG_SET_MANUAL',
    SCREEN_SHARE_STARTED: 'SSPG_SCREEN_SHARE_STARTED',
    SCREEN_SHARE_STOPPED: 'SSPG_SCREEN_SHARE_STOPPED',
    APPLY_STATE: 'SSPG_APPLY_STATE',
    REVEAL_TAB: 'SSPG_REVEAL_TAB',
    PANIC_CURTAIN: 'SSPG_PANIC_CURTAIN',
    START_ELEMENT_PICKER: 'SSPG_START_ELEMENT_PICKER',
    START_SPOTLIGHT: 'SSPG_START_SPOTLIGHT',
    SHOW_BOOKMARKS_HUD: 'SSPG_SHOW_BOOKMARKS_HUD',
    CLEAR_CUSTOM_SELECTORS: 'SSPG_CLEAR_CUSTOM_SELECTORS',
    SETTINGS_UPDATED: 'SSPG_SETTINGS_UPDATED',
    PING: 'SSPG_PING',
    GET_PAGE_STATS: 'SSPG_GET_PAGE_STATS'
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SSPG;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
