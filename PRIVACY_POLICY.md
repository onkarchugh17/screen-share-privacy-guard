# Privacy Policy — Screen Share Privacy Guard

**Last Updated:** December 13, 2026

**Screen Share Privacy Guard** is built with a strict privacy-first design. All detection, tab masking, and content blurring happen **100% locally inside your browser**.

## 1. Data Collection & Transmission

- We **do not** collect, store, transmit, sell, or share any personal data, browsing history, webpage contents, screen-share streams, keywords, or analytics.
- The extension makes **zero external network requests** and has **no backend servers or third-party trackers**.

## 2. How Permissions Are Used Locally

- **`tabs` & `<all_urls>`**: Used locally to detect when screen sharing starts/stops in a browser tab, mask inactive tabs' titles, meta tags, and favicons, and apply blur overlays on pages during screen sharing.
- **`scripting` & `activeTab`**: Used locally to inject privacy masking/blurring scripts into open tabs and run user-triggered tools (Click-to-Blur Picker, Spotlight Mode, Panic Curtain).
- **`storage`**: Used locally (`chrome.storage.local` and `chrome.storage.session`) to save your settings, custom keywords/regex patterns, domain whitelist/curtain rules, custom blurred element selectors, and active screen-share session state on your device.

## 3. Data Retention & Deletion

All settings stay strictly on your device (or your own exported JSON backup if you choose to export rules). Uninstalling the extension or clearing extension storage permanently deletes all locally stored settings.

## 4. Contact

If you have questions about this privacy policy, please contact the developer via the support email listed on the Chrome Web Store listing or via the project repository.
