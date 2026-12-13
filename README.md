# Screen Share Privacy Guard (Chrome Extension - MV3)

Automatically protects your privacy whenever you share your screen on Google Meet, Zoom Web, Microsoft Teams, Discord, Loom, or via manual toggle for desktop apps (Zoom Desktop, OBS, etc.).

## Features

- **Auto Screen-Share Detection**: Hooks `MediaDevices.prototype.getDisplayMedia()` to automatically activate Privacy Guard when screen sharing starts and restore everything when it stops.
- **Other Tabs Masking**: Automatically replaces **other (inactive) tabs'** `document.title`, `<meta name="description">`, `og:title`, `og:description`, `twitter:title`, `twitter:description`, and **favicons** with a neutral lock icon & title (protected with a `MutationObserver`).
- **1-Click Profile Presets**: Switch instantly between **Pair Dev**, **Client Demo**, and **Live Stream** modes.
- **Privacy Curtain & Panic Shortcut (`Alt+Shift+X`)**: Automatically places a frosted blur curtain over sensitive tabs, or drop an instant **Panic Curtain** on any tab with one shortcut.
- **Spotlight Mode**: Click any single element (e.g. a chart or code block) and blur the entire rest of the page around it while keeping that element sharp and interactive.
- **Sensitive Info Auto-Blur**:
  - Emails & Phone numbers
  - API keys, JWTs, Bearer tokens, `.env` secrets & password fields
  - Credit/Debit card numbers (Luhn-verified) & UPI IDs
  - Optional IPv4 addresses, Currency/Balances (`₹`, `$`, `€`), and **Custom Keywords + `/regex/` patterns** (editable right in the Popup!)
- **Smart Site & Search Protections**:
  - Chat & Inbox sidebars (Gmail, WhatsApp Web, Slack, Discord, Telegram, ChatGPT/Claude/Gemini)
  - Search history dropdowns (Google, YouTube, GitHub)
  - Developer & SaaS account badges / balances (AWS, GCP, Stripe, Vercel, Supabase, GitHub)
- **Call Hygiene**: Blocks website `Notification` popups during screen share and shows a brief Bookmarks Bar shortcut reminder HUD (`⌘+Shift+B` / `Ctrl+Shift+B`).
- **Click-to-Blur Element Picker (`Alt+Shift+B`) & JSON Backup**: Pick elements to blur per site, and export/import all rules as JSON.

## Installation (Load Unpacked in Chrome / Edge / Brave)

1. Open `chrome://extensions/` in your browser.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the `/Users/onkarchugh/Projects/screen-share-privacy-guard` folder.
5. Pin **Screen Share Privacy Guard** to your toolbar.

## Keyboard Shortcuts

- `Alt + Shift + P` — Toggle Privacy Guard ON / OFF manually
- `Alt + Shift + R` — Reveal or re-curtain the current tab
- `Alt + Shift + B` — Pick any element on the page to blur
- `Alt + Shift + X` — Instant Panic Curtain on the current tab

## Running Tests

```bash
node --test tests/detectors.test.js tests/tab-masker.test.js
```
