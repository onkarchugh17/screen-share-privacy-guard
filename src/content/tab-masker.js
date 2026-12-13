(function (root) {
  'use strict';

  const SSPG = (root.SSPG = root.SSPG || {});

  const MASKED_FAVICON_SVG =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
        '<rect width="64" height="64" rx="14" fill="#1e293b"/>' +
        '<path d="M22 28v-6a10 10 0 0 1 20 0v6" fill="none" stroke="#94a3b8" stroke-width="5" stroke-linecap="round"/>' +
        '<rect x="16" y="28" width="32" height="24" rx="6" fill="#6366f1"/>' +
        '<circle cx="32" cy="40" r="3.5" fill="#fff"/>' +
      '</svg>'
    );

  const META_TARGETS = [
    { selector: 'meta[name="description"]', kind: 'description' },
    { selector: 'meta[property="og:title"]', kind: 'title' },
    { selector: 'meta[property="og:description"]', kind: 'description' },
    { selector: 'meta[name="twitter:title"]', kind: 'title' },
    { selector: 'meta[name="twitter:description"]', kind: 'description' }
  ];

  class TabMasker {
    constructor() {
      this.active = false;
      this.applying = false;
      this.originalTitle = null;
      this.savedMeta = new Map(); // Element -> original content
      this.savedFavicons = new Map(); // Element -> original href
      this.injectedFavicon = null;
      this.observer = null;
      this.currentConfig = null;
    }

    getMaskTexts(settings) {
      const presetKey = (settings && settings.maskPreset) || 'lock';
      const preset = SSPG.MASK_PRESETS[presetKey] || SSPG.MASK_PRESETS.lock;
      const custom = settings && settings.customMaskTitle ? settings.customMaskTitle.trim() : '';
      return {
        title: custom && presetKey === 'custom' ? custom : preset.title,
        metaTitle: custom && presetKey === 'custom' ? custom : preset.metaTitle,
        metaDescription: preset.metaDescription
      };
    }

    apply(settings) {
      this.currentConfig = settings || SSPG.DEFAULT_SETTINGS;
      const masks = this.getMaskTexts(this.currentConfig);

      this.applying = true;
      try {
        if (this.currentConfig.maskTabTitle) {
          this.maskTitle(masks.title);
        } else {
          this.restoreTitle();
        }

        if (this.currentConfig.maskMetaTags) {
          this.maskMetaTags(masks);
        } else {
          this.restoreMetaTags();
        }

        if (this.currentConfig.maskFavicon) {
          this.maskFavicons();
        } else {
          this.restoreFavicons();
        }
      } finally {
        this.applying = false;
      }

      this.active = true;
      this.ensureObserver();
    }

    restore() {
      this.active = false;
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
      this.applying = true;
      try {
        this.restoreTitle();
        this.restoreMetaTags();
        this.restoreFavicons();
      } finally {
        this.applying = false;
      }
    }

    maskTitle(maskedTitle) {
      if (this.originalTitle === null) {
        this.originalTitle = document.title || '';
      }
      if (document.title !== maskedTitle) {
        document.title = maskedTitle;
      }
    }

    restoreTitle() {
      if (this.originalTitle !== null) {
        if (document.title !== this.originalTitle) {
          document.title = this.originalTitle;
        }
        this.originalTitle = null;
      }
    }

    maskMetaTags(masks) {
      for (const target of META_TARGETS) {
        const nodes = document.querySelectorAll(target.selector);
        for (const el of nodes) {
          if (!this.savedMeta.has(el)) {
            this.savedMeta.set(el, el.getAttribute('content') || '');
          }
          const replacement = target.kind === 'title' ? masks.metaTitle : masks.metaDescription;
          if (el.getAttribute('content') !== replacement) {
            el.setAttribute('content', replacement);
          }
        }
      }
    }

    restoreMetaTags() {
      for (const [el, original] of this.savedMeta.entries()) {
        if (el && el.isConnected) {
          el.setAttribute('content', original);
        }
      }
      this.savedMeta.clear();
    }

    maskFavicons() {
      const iconLinks = document.querySelectorAll(
        'link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
      );

      if (iconLinks.length === 0) {
        if (!this.injectedFavicon && document.head) {
          const link = document.createElement('link');
          link.rel = 'icon';
          link.type = 'image/svg+xml';
          link.href = MASKED_FAVICON_SVG;
          link.dataset.sspgFavicon = '1';
          document.head.appendChild(link);
          this.injectedFavicon = link;
        }
        return;
      }

      if (this.injectedFavicon && this.injectedFavicon.isConnected) {
        this.injectedFavicon.remove();
        this.injectedFavicon = null;
      }

      for (const link of iconLinks) {
        if (link.dataset.sspgFavicon === '1') continue;
        if (!this.savedFavicons.has(link)) {
          this.savedFavicons.set(link, link.getAttribute('href') || '');
        }
        if (link.getAttribute('href') !== MASKED_FAVICON_SVG) {
          link.setAttribute('href', MASKED_FAVICON_SVG);
        }
      }
    }

    restoreFavicons() {
      if (this.injectedFavicon) {
        this.injectedFavicon.remove();
        this.injectedFavicon = null;
      }
      for (const [link, originalHref] of this.savedFavicons.entries()) {
        if (link && link.isConnected) {
          if (originalHref) {
            link.setAttribute('href', originalHref);
          } else {
            link.removeAttribute('href');
          }
        }
      }
      this.savedFavicons.clear();
    }

    ensureObserver() {
      if (this.observer) return;
      const targetNode = document.head || document.documentElement;
      if (!targetNode) return;

      this.observer = new MutationObserver(() => {
        if (!this.active || this.applying || !this.currentConfig) return;
        const masks = this.getMaskTexts(this.currentConfig);

        this.applying = true;
        try {
          if (this.currentConfig.maskTabTitle && document.title !== masks.title) {
            this.originalTitle = document.title;
            document.title = masks.title;
          }
          if (this.currentConfig.maskMetaTags) {
            this.maskMetaTags(masks);
          }
          if (this.currentConfig.maskFavicon) {
            this.maskFavicons();
          }
        } finally {
          this.applying = false;
        }
      });

      this.observer.observe(targetNode, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['content', 'href', 'rel']
      });
    }
  }

  SSPG.TabMasker = TabMasker;
})(typeof globalThis !== 'undefined' ? globalThis : self);
