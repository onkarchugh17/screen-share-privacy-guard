# Chrome Web Store Submission Guide

Use this checklist and copy-paste text when submitting **Screen Share Privacy Guard** in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

---

## 1. Build the Upload `.zip`

Run:

```bash
./scripts/package-cws.sh
```

This runs all tests and creates `dist/screen-share-privacy-guard-v1.1.0.zip` containing only `manifest.json`, `icons/`, and `src/`.

---

## 2. Store Listing Details

- **Title:** `Screen Share Privacy Guard`
- **Summary (≤ 132 chars):**
  `Auto-masks other tabs' titles, meta tags & favicons, and blurs sensitive data, chats & notifications during screen sharing.`
- **Category:** `Privacy & Security` (or `Productivity`)
- **Language:** `English`

### Detailed Description (Copy-Paste)

```text
Never leak private tabs, emails, messages, API keys, or financial balances during a live call again.

Screen Share Privacy Guard automatically activates the moment you start sharing your screen on Google Meet, Zoom Web, Microsoft Teams Web, Discord Web, Loom, or other web meeting apps — and restores everything cleanly when you stop sharing.

KEY FEATURES:
• Automatic Screen-Share Detection: Hooks browser screen-share APIs (getDisplayMedia) to turn protection ON/OFF automatically, plus a 1-click manual switch and keyboard shortcut (Alt+Shift+P) for desktop apps like Zoom Desktop or OBS.
• Other Tabs Masking: Replaces inactive tabs' titles (e.g. "🔒 Private Tab"), meta titles/descriptions, and favicons with a neutral lock icon so your tab strip stays private.
• Privacy Curtain & Panic Shortcut (Alt+Shift+X): Keeps background tabs behind a frosted blur curtain until you explicitly click "Reveal Tab" (Alt+Shift+R).
• Sensitive Info Auto-Blur: Automatically blurs emails, phone numbers, API keys/tokens (OpenAI, GitHub, AWS, JWTs, .env values), password inputs, Luhn-validated card numbers, UPI IDs, IPv4 addresses, and currency/balances.
• Smart Chat, Search & SaaS Presets: Blurs sidebars/previews on Gmail, WhatsApp Web, Slack, Discord, Telegram, ChatGPT/Claude/Gemini, search suggestion dropdowns (Google, YouTube, GitHub), and account/balance badges on AWS, GCP, Stripe, Vercel, Supabase, and GitHub.
• Spotlight Mode & Click-to-Blur (Alt+Shift+B): Blur any specific element permanently per site, or spotlight a single chart/section and blur the entire rest of the page.
• Call Hygiene: Suppresses website notification popups during calls and shows a brief Bookmarks Bar shortcut reminder.
• Custom Keywords, Regex & JSON Backup: Add custom words or /regex/ patterns right from the popup, and export/import rules as JSON.

100% LOCAL & PRIVATE:
All scanning, masking, and blurring run completely inside your browser. Zero telemetry, zero analytics, zero external servers.
```

---

## 3. Privacy Practices Tab (Copy-Paste)

### Single Purpose Description
```text
Protects user privacy during screen sharing by automatically masking inactive browser tab titles, meta tags, and favicons, and blurring sensitive on-page information while screen sharing is active.
```

### Permission Justifications

- **`tabs`**:
  `Used to identify active vs. background tabs so inactive tabs' titles, meta tags, and favicons are masked during screen sharing, and to clean up active screen-share session state when a tab is closed or navigated.`
- **`storage`**:
  `Used to store user privacy settings, custom blur keywords/regex patterns, domain whitelist/curtain lists, per-site blurred element selectors locally in chrome.storage.local, and transient active screen-share session flags in chrome.storage.session.`
- **`scripting`**:
  `Used to inject content scripts and styles into already-open web tabs upon installation or activation so users do not need to reload existing tabs before screen-share protection works.`
- **`activeTab`**:
  `Used to run user-initiated actions on the currently active tab from the popup or keyboard shortcuts, such as Element Picker, Spotlight Mode, Tab Reveal, and Panic Curtain.`
- **Host Permission (`<all_urls>`)**:
  `Screen sharing and tab switching can occur across any website a user has open. Host access is required to mask inactive tab titles/favicons, apply privacy curtains, and blur sensitive text locally on whichever sites the user visits during a call. No page data is ever collected or transmitted.`
- **Are you using remote code?**:
  `No, I am not using Remote code` (all scripts are bundled locally in `src/`).

### Data Usage Certification
- Check **none** of the data collection categories (no personal info, no browsing history, no web activity collected/transmitted).
- Host `PRIVACY_POLICY.md` publicly (e.g. GitHub repository raw/pages URL or your site) and paste its URL into the **Privacy policy** field.

---

## 4. Graphic Assets Checklist

- **Store Icon (`128×128`)**: `icons/icon128.png`
- **Promo Tile (`440×280`, no alpha)**: `store-assets/promo-tile-440x280.png`
- **Feature Banner (`1280×800`, no alpha)**: `store-assets/feature-banner-1280x800.png`
- **Recommended**: Also take 2–3 real Chrome screenshots (`1280×800`) showing:
  1. Masked tab strip + Privacy Curtain in action
  2. Extension Popup with live status & Quick Keywords
  3. Blurred emails/API keys/balances on a sample page
