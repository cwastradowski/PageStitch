# PageStitch

Right-click a **Next** or page-number link and load the following pages into the same tab.
Works in Chrome, Edge, Brave, Opera, Vivaldi and other Chromium browsers (version 121 or later), and Firefox 140 or later.

## Install

**Chrome, Edge, Brave, Opera, Vivaldi**
1. Open the extensions page: `chrome://extensions`, `edge://extensions`, `brave://extensions`, `opera://extensions` or `vivaldi://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `extension` folder. Keep the folder where it is; the browser loads it from there.

Opera also blocks extensions on search pages. To use PageStitch on Google there, open its details on the extensions page and turn on **Allow access to search page results**.

**Firefox**
1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on** and pick `extension/manifest.json`.

Firefox removes temporary add-ons when it closes. Installing for good needs the extension signed by Mozilla, which is free but requires a Mozilla add-on developer account.

## Use

Right-click a link to the next page, open **PageStitch**, and choose:
- **Load all pages**, or **Load 5, 10, 25, 50 or 100 pages**.
- **Slideshow**, which replaces the page every few seconds. Turn it on in the extension's options first.
- **Stop loading pages**, on any part of the page while it is running.

The tab title shows progress, and a note says why it finished. If a page will not load, PageStitch retries a few times, then stops and keeps what it has.

## Limits

- The link must be a real link to the same site. Buttons that load results by script will not work.
- Scripts and embedded frames in added pages are removed, so some buttons and videos there will not work.
- **Load all** has no upper limit. A search site may ask you to prove you are human after many pages.

## Privacy

PageStitch has no standing access to any site. It runs only in the tab where you choose it, and it collects nothing.

## Credits

Based on [Re-Pagination](https://github.com/Mathnerd314/repagination) by Omar Lev, Nils Maier and Mathnerd314. [MPL 2.0](LICENSE).
