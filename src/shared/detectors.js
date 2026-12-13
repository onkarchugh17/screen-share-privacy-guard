(function (root) {
  'use strict';

  const SSPG = (root.SSPG = root.SSPG || {});

  function normalizeHostname(urlOrHost) {
    if (!urlOrHost || typeof urlOrHost !== 'string') return '';
    let host = urlOrHost.trim().toLowerCase();
    if (host.includes('://')) {
      try {
        host = new URL(host).hostname.toLowerCase();
      } catch {
        return '';
      }
    } else {
      host = host.split('/')[0].split(':')[0];
    }
    return host.replace(/^www\./, '');
  }

  function domainMatchesList(urlOrHost, list) {
    const host = normalizeHostname(urlOrHost);
    if (!host || !Array.isArray(list) || list.length === 0) return false;
    return list.some((entry) => {
      const clean = normalizeHostname(entry);
      if (!clean) return false;
      return host === clean || host.endsWith('.' + clean);
    });
  }

  function isSensitiveDomain(urlOrHost, settings) {
    const defaults = SSPG.DEFAULT_SENSITIVE_DOMAINS || [];
    const customAlways = (settings && settings.alwaysProtectDomains) || [];
    return domainMatchesList(urlOrHost, defaults) || domainMatchesList(urlOrHost, customAlways);
  }

  function isWhitelistedDomain(urlOrHost, settings) {
    const whitelist = (settings && settings.whitelistedDomains) || [];
    return domainMatchesList(urlOrHost, whitelist);
  }

  function luhnCheck(digits) {
    if (!/^\d{13,19}$/.test(digits)) return false;
    let sum = 0;
    let shouldDouble = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let digit = digits.charCodeAt(i) - 48;
      if (shouldDouble) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  const EMAIL_RE = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12}\b/g;

  const PHONE_RE =
    /(?<!\d)(?<!\d[\s.-])(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?|\d{3,5}[\s.-])\d{3,5}[\s.-]\d{3,5}(?![\s.-]?\d)\b|(?<!\d)(?<!\d[\s.-])\+91[\s-]?\d{10}(?![\s.-]?\d)\b|(?<!\d)(?<!\d[\s.-])[6-9]\d{4}[\s.-]\d{5}(?![\s.-]?\d)\b/g;

  const SECRET_PATTERNS = [
    /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g,
    /\b(?:pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
    /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
    /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g,
    /\bAIza[0-9A-Za-z\-_]{30,}\b/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
    /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    /\bBearer\s+[A-Za-z0-9\-._~+/]{12,}=*/g,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g
  ];

  const ENV_SECRET_RE =
    /\b(?:API_KEY|API_SECRET|SECRET_KEY|ACCESS_KEY|ACCESS_TOKEN|AUTH_TOKEN|CLIENT_SECRET|PRIVATE_KEY|DB_PASSWORD|DATABASE_URL|STRIPE_SECRET|OPENAI_API_KEY|JWT_SECRET|PASSWORD)\s*[:=]\s*['"`]?([^\s'"`,;]{6,})['"`]?/gi;

  const CARD_CANDIDATE_RE = /\b(?:\d[ -]*?){13,19}\b/g;

  const UPI_RE =
    /\b[a-zA-Z0-9._-]{2,}@(?:okicici|okhdfcbank|okaxis|oksbi|ybl|ibl|axl|paytm|apl|upi|icici|hdfcbank|sbi|kotak|fbl|axisbank|waicici|wahdfcbank|wasbi|jio|airtel)\b/gi;

  const IPV4_RE =
    /(?<![vV.\d])\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b(?![.\d])/g;

  const CURRENCY_RE =
    /(?:₹|\$|€|£)\s?\d[\d,]*(?:\.\d{1,2})?\b|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:INR|USD|EUR|GBP)\b/g;

  function collectRegexMatches(text, regex, category, out, transformMatch) {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      const range = transformMatch ? transformMatch(match) : { start: match.index, end: match.index + match[0].length };
      if (range && range.end > range.start) {
        out.push({ start: range.start, end: range.end, category });
      }
    }
  }

  function mergeRanges(ranges) {
    if (ranges.length <= 1) return ranges;
    const sorted = ranges.slice().sort((a, b) => a.start - b.start || b.end - a.end);
    const merged = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = sorted[i];
      if (curr.start <= prev.end) {
        if (curr.end > prev.end) {
          prev.end = curr.end;
        }
      } else {
        merged.push(curr);
      }
    }
    return merged;
  }

  const REGEX_LITERAL_RE = /^\/(.+)\/([gimsuy]*)$/;

  function parseCustomRegex(entry) {
    const m = REGEX_LITERAL_RE.exec(entry);
    if (!m) return null;
    const pattern = m[1];
    const rawFlags = m[2] || '';
    const flags = rawFlags.includes('g') ? rawFlags : rawFlags + 'g';
    try {
      return new RegExp(pattern, flags);
    } catch {
      return false;
    }
  }

  function validateKeywordEntry(entry) {
    if (typeof entry !== 'string') return { valid: false, reason: 'Invalid entry' };
    const trimmed = entry.trim();
    if (trimmed.length < 2) return { valid: false, reason: 'Enter at least 2 characters' };
    if (trimmed.startsWith('/')) {
      const parsed = parseCustomRegex(trimmed);
      if (!parsed) {
        return { valid: false, reason: 'Invalid regex. Use /pattern/ or /pattern/i' };
      }
    }
    return { valid: true, value: trimmed };
  }

  /**
   * Scans a string and returns non-overlapping sorted ranges `{ start, end, category }`.
   */
  function findSensitiveMatches(text, settings) {
    if (!text || typeof text !== 'string' || text.length < 3) return [];
    const cfg = settings || SSPG.DEFAULT_SETTINGS || {};
    const ranges = [];

    if (cfg.blurCardsAndUpi) {
      collectRegexMatches(text, UPI_RE, 'upi', ranges);
      collectRegexMatches(text, CARD_CANDIDATE_RE, 'card', ranges, (match) => {
        const raw = match[0].trim();
        const digits = raw.replace(/\D/g, '');
        if (!luhnCheck(digits)) return null;
        // Avoid matching pure dates/timestamps or things with strange spacing
        if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return null;
        return { start: match.index, end: match.index + match[0].length };
      });
    }

    if (cfg.blurEmails) {
      collectRegexMatches(text, EMAIL_RE, 'email', ranges);
    }

    if (cfg.blurPhones) {
      collectRegexMatches(text, PHONE_RE, 'phone', ranges, (match) => {
        const digits = match[0].replace(/\D/g, '');
        if (digits.length < 8 || digits.length > 15) return null;
        // Skip common date formats like 2026-12-13 or 13/12/2026
        if (/^\d{4}[-.]\d{2}[-.]\d{2}$/.test(match[0].trim())) return null;
        return { start: match.index, end: match.index + match[0].length };
      });
    }

    if (cfg.blurSecrets) {
      for (const re of SECRET_PATTERNS) {
        collectRegexMatches(text, re, 'secret', ranges);
      }
      collectRegexMatches(text, ENV_SECRET_RE, 'secret', ranges, (match) => {
        // Only blur the secret value group, keep the key name visible for context
        const full = match[0];
        const value = match[1];
        const valOffset = full.lastIndexOf(value);
        if (valOffset === -1) return null;
        return {
          start: match.index + valOffset,
          end: match.index + valOffset + value.length
        };
      });
    }

    if (cfg.blurIpAddresses) {
      collectRegexMatches(text, IPV4_RE, 'ip', ranges);
    }

    if (cfg.blurCurrency) {
      collectRegexMatches(text, CURRENCY_RE, 'currency', ranges);
    }

    if (Array.isArray(cfg.customKeywords) && cfg.customKeywords.length > 0) {
      const plainKeywords = [];
      for (const rawEntry of cfg.customKeywords) {
        const entry = typeof rawEntry === 'string' ? rawEntry.trim() : '';
        if (entry.length < 2) continue;
        if (entry.startsWith('/')) {
          const customRe = parseCustomRegex(entry);
          if (customRe) {
            collectRegexMatches(text, customRe, 'keyword', ranges);
          }
        } else {
          plainKeywords.push(entry);
        }
      }
      if (plainKeywords.length > 0) {
        plainKeywords.sort((a, b) => b.length - a.length);
        const kwRegex = new RegExp(plainKeywords.map(escapeRegExp).join('|'), 'gi');
        collectRegexMatches(text, kwRegex, 'keyword', ranges);
      }
    }

    return mergeRanges(ranges);
  }

  SSPG.detectors = {
    normalizeHostname,
    domainMatchesList,
    isSensitiveDomain,
    isWhitelistedDomain,
    luhnCheck,
    validateKeywordEntry,
    findSensitiveMatches
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SSPG;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
