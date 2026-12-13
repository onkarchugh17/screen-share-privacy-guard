(function (root) {
  'use strict';

  const SSPG = (root.SSPG = root.SSPG || {});

  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEXTAREA',
    'INPUT',
    'SELECT',
    'OPTION',
    'TITLE',
    'SVG',
    'CANVAS',
    'CODE'
  ]);

  function detectSiteKey(hostname) {
    if (!hostname) return '';
    if (hostname === 'mail.google.com') return 'gmail';
    if (hostname === 'web.whatsapp.com') return 'whatsapp';
    if (hostname === 'app.slack.com') return 'slack';
    if (hostname === 'discord.com' || hostname.endsWith('.discord.com')) return 'discord';
    if (hostname === 'web.telegram.org') return 'telegram';
    if (hostname === 'chatgpt.com' || hostname === 'claude.ai' || hostname === 'gemini.google.com') {
      return 'ai';
    }
    if (hostname === 'youtube.com' || hostname.endsWith('.youtube.com')) return 'youtube';
    if (hostname === 'google.com' || hostname.endsWith('.google.com')) {
      if (hostname.startsWith('console.cloud.')) return 'gcp';
      return 'google';
    }
    if (hostname.endsWith('.console.aws.amazon.com') || hostname === 'console.aws.amazon.com') {
      return 'aws';
    }
    if (hostname === 'dashboard.stripe.com') return 'stripe';
    if (hostname === 'vercel.com' || hostname.endsWith('.vercel.com')) return 'vercel';
    if (hostname === 'supabase.com' || hostname.endsWith('.supabase.com')) return 'supabase';
    if (hostname === 'github.com') return 'github';
    return '';
  }

  function computeSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id && /^[A-Za-z_][\w-]*$/.test(el.id)) {
      return '#' + CSS.escape(el.id);
    }
    const parts = [];
    let curr = el;
    while (curr && curr.nodeType === 1 && curr !== document.body && parts.length < 4) {
      let part = curr.tagName.toLowerCase();
      if (curr.id && /^[A-Za-z_][\w-]*$/.test(curr.id)) {
        part = '#' + CSS.escape(curr.id);
        parts.unshift(part);
        break;
      }
      const classes = Array.from(curr.classList || [])
        .filter((c) => !c.startsWith('sspg-') && /^[A-Za-z_][\w-]{1,30}$/.test(c))
        .slice(0, 2);
      if (classes.length > 0) {
        part += '.' + classes.map((c) => CSS.escape(c)).join('.');
      } else if (curr.parentElement) {
        const siblings = Array.from(curr.parentElement.children).filter(
          (child) => child.tagName === curr.tagName
        );
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(curr) + 1})`;
        }
      }
      parts.unshift(part);
      curr = curr.parentElement;
    }
    return parts.join(' > ');
  }

  const IGNORE_NODE_IDS = new Set([
    'sspg-curtain-overlay',
    'sspg-picker-banner',
    'sspg-picker-highlight',
    'sspg-spotlight-overlay',
    'sspg-spotlight-exit',
    'sspg-hud-toast'
  ]);

  class BlurEngine {
    constructor(onRequestReveal, onSaveCustomSelector) {
      this.active = false;
      this.settings = SSPG.DEFAULT_SETTINGS;
      this.lastBlurSignature = '';
      this.onRequestReveal = onRequestReveal;
      this.onSaveCustomSelector = onSaveCustomSelector;
      this.observer = null;
      this.scanTimer = null;
      this.pendingRoots = new Set();
      this.curtainEl = null;
      this.pickerCleanup = null;
      this.spotlightCleanup = null;
      this.hudTimer = null;
      this.blurredCount = 0;
      this.setupAltKeyTracking();
    }

    setupAltKeyTracking() {
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Alt') {
          document.documentElement.dataset.sspgAlt = '1';
        }
      });
      window.addEventListener('keyup', (e) => {
        if (e.key === 'Alt') {
          delete document.documentElement.dataset.sspgAlt;
        }
      });
      window.addEventListener('blur', () => {
        delete document.documentElement.dataset.sspgAlt;
      });
    }

    apply({ guardActive, isBackgroundTab, isRevealed, isForcedCurtain, settings }) {
      this.settings = settings || SSPG.DEFAULT_SETTINGS;
      const hostname = SSPG.detectors.normalizeHostname(location.hostname);
      const isWhitelisted = SSPG.detectors.isWhitelistedDomain(hostname, this.settings);

      document.documentElement.style.setProperty(
        '--sspg-blur',
        `${Number(this.settings.blurIntensity) || 8}px`
      );
      document.documentElement.dataset.sspgPeek = this.settings.peekBehavior || 'alt_hover';

      if (!guardActive || (isWhitelisted && !isForcedCurtain)) {
        this.disable();
        return;
      }

      const wasActive = this.active;
      this.active = true;

      // Curtain logic (Forced Panic Curtain overrides reveal/site rules)
      const shouldCurtain = this.shouldShowCurtain(
        hostname,
        isBackgroundTab,
        isRevealed,
        isForcedCurtain
      );
      if (shouldCurtain) {
        this.showCurtain(hostname, isForcedCurtain);
      } else {
        this.hideCurtain();
      }

      // Site-specific flags
      const siteKey = detectSiteKey(hostname);
      if (siteKey) {
        document.documentElement.dataset.sspgSite = siteKey;
      } else {
        delete document.documentElement.dataset.sspgSite;
      }

      if (this.settings.blurSiteSidebars && siteKey) {
        document.documentElement.dataset.sspgSidebars = '1';
      } else {
        delete document.documentElement.dataset.sspgSidebars;
      }

      if (this.settings.blurSearchHistory && siteKey) {
        document.documentElement.dataset.sspgSearch = '1';
      } else {
        delete document.documentElement.dataset.sspgSearch;
      }

      if (this.settings.blurDevSaaS && siteKey) {
        document.documentElement.dataset.sspgDev = '1';
      } else {
        delete document.documentElement.dataset.sspgDev;
      }

      // In-page sensitive data blurring
      const blurSig = JSON.stringify([
        this.settings.blurEnabled,
        this.settings.blurEmails,
        this.settings.blurPhones,
        this.settings.blurSecrets,
        this.settings.blurCardsAndUpi,
        this.settings.blurIpAddresses,
        this.settings.blurCurrency,
        this.settings.blurPasswordInputs,
        this.settings.customKeywords,
        this.settings.customSelectors && this.settings.customSelectors[hostname]
      ]);

      if (this.settings.blurEnabled) {
        if (!wasActive || blurSig !== this.lastBlurSignature) {
          this.clearDOMBlurs();
          this.lastBlurSignature = blurSig;
          this.applyCustomSelectors(hostname);
          this.scheduleScan(document.body);
        }
        this.ensureObserver();
      } else {
        this.lastBlurSignature = blurSig;
        this.clearDOMBlurs();
      }
    }

    shouldShowCurtain(hostname, _isBackgroundTab, isRevealed, isForcedCurtain) {
      if (isForcedCurtain) return true;
      if (isRevealed) return false;
      const mode = this.settings.curtainMode || 'all_non_whitelisted';
      if (mode === 'off') return false;
      if (mode === 'all_non_whitelisted') {
        return true;
      }
      return SSPG.detectors.isSensitiveDomain(hostname, this.settings);
    }

    disable() {
      this.active = false;
      this.lastBlurSignature = '';
      this.hideCurtain();
      this.clearSpotlight();
      delete document.documentElement.dataset.sspgSidebars;
      delete document.documentElement.dataset.sspgSearch;
      delete document.documentElement.dataset.sspgDev;
      delete document.documentElement.dataset.sspgSite;
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
      if (this.scanTimer) {
        clearTimeout(this.scanTimer);
        this.scanTimer = null;
      }
      this.pendingRoots.clear();
      this.clearDOMBlurs();
    }

    showCurtain(hostname, isForced) {
      if (this.curtainEl && this.curtainEl.isConnected) return;
      const parent = document.body || document.documentElement;
      if (!parent) return;

      const overlay = document.createElement('div');
      overlay.id = 'sspg-curtain-overlay';
      overlay.innerHTML = `
        <div id="sspg-curtain-card">
          <div id="sspg-curtain-icon">${isForced ? '🚨' : '🛡️'}</div>
          <h2 id="sspg-curtain-title">${isForced ? 'Panic Curtain Active' : 'Tab Protected During Screen Share'}</h2>
          <p id="sspg-curtain-desc">
            <strong>${this.escapeHtml(hostname || 'This page')}</strong> is hidden so private messages, emails, or account details don't leak on your call.
          </p>
          <button id="sspg-curtain-btn" type="button">👁 Reveal This Tab</button>
          <div id="sspg-curtain-hint">Shortcuts: Alt+Shift+R (Reveal) • Alt+Shift+X (Panic)</div>
        </div>
      `;

      overlay.querySelector('#sspg-curtain-btn').addEventListener('click', () => {
        if (typeof this.onRequestReveal === 'function') {
          this.onRequestReveal();
        }
      });

      parent.appendChild(overlay);
      this.curtainEl = overlay;
    }

    hideCurtain() {
      if (this.curtainEl) {
        this.curtainEl.remove();
        this.curtainEl = null;
      }
    }

    showBookmarksHud() {
      const parent = document.body || document.documentElement;
      if (!parent) return;
      const existing = document.getElementById('sspg-hud-toast');
      if (existing) existing.remove();
      if (this.hudTimer) {
        clearTimeout(this.hudTimer);
        this.hudTimer = null;
      }

      const isMac = /mac/i.test(navigator.platform || navigator.userAgent || '');
      const shortcut = isMac ? '⌘+Shift+B' : 'Ctrl+Shift+B';

      const toast = document.createElement('div');
      toast.id = 'sspg-hud-toast';
      toast.innerHTML = `
        <span>🛡️ <strong>Privacy Guard ON</strong> • Tip: Press <strong>${shortcut}</strong> to hide Bookmarks Bar</span>
        <button type="button" aria-label="Dismiss">×</button>
      `;

      const dismiss = () => {
        if (this.hudTimer) {
          clearTimeout(this.hudTimer);
          this.hudTimer = null;
        }
        toast.remove();
      };

      toast.querySelector('button').addEventListener('click', dismiss);
      parent.appendChild(toast);
      this.hudTimer = setTimeout(dismiss, 5500);
    }

    escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    applyCustomSelectors(hostname) {
      const map = this.settings.customSelectors || {};
      const selectors = map[hostname] || [];
      for (const sel of selectors) {
        try {
          document.querySelectorAll(sel).forEach((el) => {
            if (!el.closest('#sspg-curtain-overlay') && !el.closest('#sspg-picker-banner')) {
              el.classList.add('sspg-blur-el');
              el.dataset.sspgCustom = '1';
            }
          });
        } catch {
          // Ignore invalid selector
        }
      }
    }

    ensureObserver() {
      if (this.observer || !document.body) return;
      this.observer = new MutationObserver((mutations) => {
        if (!this.active || !this.settings.blurEnabled) return;
        for (const m of mutations) {
          for (const node of m.addedNodes) {
            if (node.nodeType === 1) {
              if (IGNORE_NODE_IDS.has(node.id) || node.classList.contains('sspg-blur-inline')) {
                continue;
              }
              this.pendingRoots.add(node);
            }
          }
        }
        if (this.pendingRoots.size > 0) {
          this.scheduleScan();
        }
      });
      this.observer.observe(document.body, { childList: true, subtree: true });
    }

    scheduleScan(rootNode) {
      if (rootNode) {
        this.pendingRoots.add(rootNode);
      }
      if (this.scanTimer) return;
      this.scanTimer = setTimeout(() => {
        this.scanTimer = null;
        if (!this.active || !this.settings.blurEnabled) return;
        const roots = Array.from(this.pendingRoots);
        this.pendingRoots.clear();
        for (const r of roots) {
          if (r && r.isConnected) {
            this.scanSubtree(r);
          }
        }
        this.updateCount();
      }, 150);
    }

    scanSubtree(rootNode) {
      if (!rootNode) return;

      if (rootNode.querySelectorAll) {
        const inputs = rootNode.querySelectorAll('input, textarea');
        for (const input of inputs) {
          if (input.closest('#sspg-curtain-overlay')) continue;
          if (this.settings.blurPasswordInputs && input.type === 'password') {
            input.classList.add('sspg-blur-el');
            continue;
          }
          if (document.activeElement !== input && input.value && input.value.length >= 4) {
            const matches = SSPG.detectors.findSensitiveMatches(input.value, this.settings);
            if (matches.length > 0) {
              input.classList.add('sspg-blur-el');
            }
          }
        }
      }

      const textNodes = [];
      const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => {
          const val = node.nodeValue;
          if (!val || val.trim().length < 4) return NodeFilter.FILTER_REJECT;
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (SKIP_TAGS.has(parent.tagName) && parent.tagName !== 'CODE') {
            return NodeFilter.FILTER_REJECT;
          }
          if (
            parent.isContentEditable ||
            parent.closest('[contenteditable="true"]') ||
            parent.closest('.sspg-blur-inline') ||
            parent.closest('.sspg-blur-el') ||
            parent.closest('#sspg-curtain-overlay') ||
            parent.closest('#sspg-picker-banner') ||
            parent.closest('#sspg-hud-toast')
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      let current;
      while ((current = walker.nextNode()) !== null) {
        textNodes.push(current);
      }

      for (const textNode of textNodes) {
        this.processTextNode(textNode);
      }
    }

    processTextNode(textNode) {
      const text = textNode.nodeValue;
      const matches = SSPG.detectors.findSensitiveMatches(text, this.settings);
      if (matches.length === 0) return;

      const parent = textNode.parentElement;
      if (!parent) return;

      if (
        matches.length === 1 &&
        parent.childNodes.length === 1 &&
        text.slice(matches[0].start, matches[0].end).trim() === text.trim() &&
        !['P', 'DIV', 'SECTION', 'ARTICLE', 'BODY', 'LI', 'TD'].includes(parent.tagName)
      ) {
        parent.classList.add('sspg-blur-el');
        parent.dataset.sspgCat = matches[0].category;
        return;
      }

      const frag = document.createDocumentFragment();
      let cursor = 0;
      for (const range of matches) {
        if (range.start > cursor) {
          frag.appendChild(document.createTextNode(text.slice(cursor, range.start)));
        }
        const span = document.createElement('span');
        span.className = 'sspg-blur-inline';
        span.dataset.sspgWrap = '1';
        span.dataset.sspgCat = range.category;
        span.textContent = text.slice(range.start, range.end);
        frag.appendChild(span);
        cursor = range.end;
      }
      if (cursor < text.length) {
        frag.appendChild(document.createTextNode(text.slice(cursor)));
      }

      if (textNode.parentNode) {
        textNode.parentNode.replaceChild(frag, textNode);
      }
    }

    clearDOMBlurs() {
      document.querySelectorAll('.sspg-blur-inline[data-sspg-wrap="1"]').forEach((span) => {
        const parent = span.parentNode;
        if (!parent) return;
        parent.replaceChild(document.createTextNode(span.textContent || ''), span);
        parent.normalize();
      });

      document.querySelectorAll('.sspg-blur-el').forEach((el) => {
        el.classList.remove('sspg-blur-el');
        delete el.dataset.sspgCustom;
        delete el.dataset.sspgCat;
      });
      this.blurredCount = 0;
    }

    updateCount() {
      this.blurredCount = document.querySelectorAll('.sspg-blur-inline, .sspg-blur-el').length;
    }

    getStats() {
      this.updateCount();
      return {
        blurredCount: this.blurredCount,
        curtainVisible: Boolean(this.curtainEl && this.curtainEl.isConnected),
        spotlightActive: Boolean(this.spotlightCleanup)
      };
    }

    startPicker(bannerText, onSelectElement) {
      if (this.pickerCleanup) {
        this.pickerCleanup();
      }

      const banner = document.createElement('div');
      banner.id = 'sspg-picker-banner';
      banner.innerHTML =
        `<span>${this.escapeHtml(bannerText)}</span>` +
        '<button id="sspg-picker-cancel" type="button">Cancel (ESC)</button>';
      document.body.appendChild(banner);

      const highlight = document.createElement('div');
      highlight.id = 'sspg-picker-highlight';
      highlight.style.display = 'none';
      document.body.appendChild(highlight);

      let hoveredEl = null;

      const cleanup = () => {
        this.pickerCleanup = null;
        banner.remove();
        highlight.remove();
        document.removeEventListener('mousemove', onMove, true);
        document.removeEventListener('click', onClick, true);
        document.removeEventListener('keydown', onKey, true);
      };

      const onMove = (e) => {
        const target = e.target;
        if (
          !target ||
          target === banner ||
          banner.contains(target) ||
          target === highlight ||
          target === document.body ||
          target === document.documentElement
        ) {
          highlight.style.display = 'none';
          hoveredEl = null;
          return;
        }
        hoveredEl = target;
        const rect = target.getBoundingClientRect();
        highlight.style.display = 'block';
        highlight.style.top = `${rect.top}px`;
        highlight.style.left = `${rect.left}px`;
        highlight.style.width = `${rect.width}px`;
        highlight.style.height = `${rect.height}px`;
      };

      const onClick = (e) => {
        if (banner.contains(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        const chosen = hoveredEl;
        cleanup();
        if (chosen) {
          onSelectElement(chosen);
        }
      };

      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          cleanup();
        }
      };

      this.pickerCleanup = cleanup;
      banner.querySelector('#sspg-picker-cancel').addEventListener('click', cleanup);
      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('click', onClick, true);
      document.addEventListener('keydown', onKey, true);
    }

    startElementPicker() {
      this.startPicker('🎯 Click any element to blur it (saved for this site)', (el) => {
        el.classList.add('sspg-blur-el');
        el.dataset.sspgCustom = '1';
        const selector = computeSelector(el);
        const hostname = SSPG.detectors.normalizeHostname(location.hostname);
        if (selector && hostname && typeof this.onSaveCustomSelector === 'function') {
          this.onSaveCustomSelector(hostname, selector);
        }
        this.updateCount();
      });
    }

    clearSpotlight() {
      if (this.spotlightCleanup) {
        this.spotlightCleanup();
      }
    }

    startSpotlightMode() {
      this.clearSpotlight();
      this.startPicker('🔦 Click an element to SPOTLIGHT it (everything else blurs)', (targetEl) => {
        const overlay = document.createElement('div');
        overlay.id = 'sspg-spotlight-overlay';

        const exitBtn = document.createElement('button');
        exitBtn.id = 'sspg-spotlight-exit';
        exitBtn.type = 'button';
        exitBtn.textContent = '🔦 Spotlight Active • Exit (ESC)';

        let rafId = null;

        const updateClip = () => {
          rafId = null;
          if (!targetEl.isConnected) {
            cleanup();
            return;
          }
          const r = targetEl.getBoundingClientRect();
          const pad = 6;
          const left = Math.max(0, r.left - pad);
          const top = Math.max(0, r.top - pad);
          const right = Math.min(window.innerWidth, r.right + pad);
          const bottom = Math.min(window.innerHeight, r.bottom + pad);
          overlay.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${left}px ${bottom}px, ${right}px ${bottom}px, ${right}px ${top}px, ${left}px ${top}px)`;
        };

        const scheduleUpdate = () => {
          if (!rafId) {
            rafId = requestAnimationFrame(updateClip);
          }
        };

        const onKey = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            cleanup();
          }
        };

        const cleanup = () => {
          this.spotlightCleanup = null;
          if (rafId) cancelAnimationFrame(rafId);
          overlay.remove();
          exitBtn.remove();
          window.removeEventListener('scroll', scheduleUpdate, true);
          window.removeEventListener('resize', scheduleUpdate);
          document.removeEventListener('keydown', onKey, true);
        };

        this.spotlightCleanup = cleanup;
        exitBtn.addEventListener('click', cleanup);
        document.body.appendChild(overlay);
        document.body.appendChild(exitBtn);
        updateClip();

        window.addEventListener('scroll', scheduleUpdate, true);
        window.addEventListener('resize', scheduleUpdate);
        document.addEventListener('keydown', onKey, true);
      });
    }
  }

  SSPG.BlurEngine = BlurEngine;
})(typeof globalThis !== 'undefined' ? globalThis : self);
