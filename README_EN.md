<div align="center">
  <img src="icons/icon128.png" width="84" height="84" alt="HD Batch Image Downloader Logo" />
  <h1>HD Batch Image Downloader Pro</h1>
  <p><strong>A sleek, noise-free Chrome extension built for downloading original full-resolution post photos from social media & the web</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-6366f1?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Chrome_%7C_Edge_%7C_Brave-114%2B-10b981?style=flat-square" alt="Browser Support" />
    <img src="https://img.shields.io/badge/Dependencies-Zero-f59e0b?style=flat-square" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/Privacy-100%25_Local-0ea5e9?style=flat-square" alt="100% Local" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-slate?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="./README.md">简体中文</a> · <strong>English</strong> · <a href="./CHANGELOG.md">Changelog</a> · <a href="./PRIVACY.md">Privacy Policy</a>
  </p>
</div>

---

<p align="center">
  <img src="docs/screenshots/preview-dark.png" width="48%" alt="Dark Theme Grid View" />
  &nbsp;
  <img src="docs/screenshots/preview-light.png" width="48%" alt="Light Theme Grid View" />
</p>

## Why This Extension?

Most generic image downloader extensions dump hundreds of **user avatars, emojis, sidebar thumbnails, and UI SVG icons** whenever you open **X (Twitter), Facebook, Instagram, Reddit, Weibo, or Xiaohongshu** — turning a quick download into a tedious chore.

**HD Batch Image Downloader Pro** ships with a built-in **"Post Media Only" (`仅正文图`) Smart Filter** enabled by default. By combining URL heuristics, DOM semantics, and circular-avatar detection, it strips away avatars and UI clutter automatically, upgrades post thumbnails to full-resolution originals, and lets you archive clean photo sets in one click.

---

## Key Features

- **✨ Smart "Post Media Only" Noise Filter (On by Default)**
  - Automatically removes user avatars (`profile_images`, circular `border-radius` containers, small square avatars), emojis, link preview thumbnails, video preview thumbs, nav/sidebar widgets, and `.svg`/`.ico` site icons.
  - **Page-Scoped Network Cache**: Navigating from a social timeline into a specific tweet or post automatically isolates stale feed requests so only the active post's photos appear.
  - Toggleable in 1 click whenever you actually want to grab avatars or icons.
- **🔍 Full-Resolution Original Image Restoration**
  - Deep-scans DOM `<img>`, responsive `srcset` / `<picture>`, lazy-load attributes, and browser-cached network requests.
  - Automatically upgrades X / Twitter images to `name=orig`, Weibo photos to `/large/`, and e-commerce CDN thumbnails to unscaled originals while deduplicating multi-size variants.
- **🖼️ Modern Grid & List Views + Built-in Lightbox**
  - Switch seamlessly between a 3-column visual card grid and a detailed list view, with **Dark & Light** themes, checkerboard transparency backdrops, and `HD` resolution badges.
  - Inspect full-size photos inside the popup lightbox with `←` / `→` keyboard navigation, `Space` selection toggle, single-image download, and link copying.
- **⚡ Effortless Batch Selection**
  - Click any card to toggle, hold **`Shift` + Click** for range selection, filter by resolution (`All` / `≥300` / `≥600` / `Ultra HD ≥1000`) or format, and sort by **Largest Size** or **Page Order**.
- **📁 Organized Archiving & Format Conversion**
  - Auto-fill cleaned webpage titles as filename prefixes in one click, or preserve original filenames.
  - Optionally convert `WebP` / `AVIF` images into universal **JPG** or **PNG** files on the fly via `OffscreenCanvas`.
  - Live destination path preview, real-time download progress bar, and a 1-click **Open Folder** button that highlights saved files in your OS file manager.

---

## Installation

Works on all modern Chromium browsers (**Google Chrome 114+**, **Microsoft Edge**, **Brave**, **Arc**, **Vivaldi**).

1. Download the latest release `.zip` from **[Releases](../../releases)** (or click `Code` → `Download ZIP`) and extract it to a local folder.
2. Navigate to `chrome://extensions/` (or `edge://extensions/`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the extracted folder (containing `manifest.json`).
5. Pin the extension to your browser toolbar for 1-click access.

---

## Privacy

This extension runs **100% locally** inside your browser. Zero external servers, zero analytics or telemetry, and zero browsing or image data ever leaves your device. See [PRIVACY.md](./PRIVACY.md) for details.

---

## License

Released under the [MIT License](./LICENSE). Contributions, issues, and pull requests are welcome!
