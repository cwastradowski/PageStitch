# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

PageStitch is a Manifest V3 rewrite of the Firefox add-on Re-Pagination. `extension/` is loaded by the browser as is; there is no build step. The design is in `docs/superpowers/specs/`.

## Commands

- `npm test`: link-finder tests (jsdom, fast). One test: `node --test --test-name-pattern="pnnext" test/finder.test.js`
- `npm run test:browser`: full tests in the installed Chrome, Edge, Brave, Opera and Firefox, in parallel with throwaway profiles. Some only: `npm run test:browser firefox chrome`
- `node test/live.js <name>`: the real extension on a real site, in Firefox. Sites other than Google are defined in `test/live.local.json`, which is private: never commit it or name its sites in committed files. Set `SHOTS=<folder>` for a screenshot. Google shows automated browsers a CAPTCHA, so check it by hand.

## Firefox release

Raise `version` in `extension/manifest.json`, keep the add-on ID, then run `npx web-ext lint --source-dir extension` and `npx web-ext build --source-dir extension --artifacts-dir dist`. The user uploads the zip to addons.mozilla.org as "On your own" (unlisted), Firefox desktop only, and installs the signed `.xpi`. There are no automatic updates.

## Architecture

- `background.js` builds the menu. On a click it injects `finder.js` and `stitcher.js` into that frame, then calls `PageStitch.start`. There are no permanent content scripts or host permissions: the menu click grants `activeTab`. The worker can be shut down at any time, so running tabs are kept in `storage.session`.
- `finder.js` only reads documents. `describe` identifies the clicked link by the strongest trait it has (rel, id, label, text, image, class); `findNext` finds the same trait on the next page, trying number + 1 first. If unsure it returns null: stopping early beats following a wrong link.
- `stitcher.js` is the loop: load, find next, insert, repeat. It stops on a repeated address or repeated content.

## Things that broke before

- Firefox content scripts cannot iterate `URLSearchParams.keys()`; use `forEach`. Test Firefox after any change to injected code.
- Fetched pages are parsed with scripting off, so `<noscript>` contents are live elements. Google's contains a style that hides everything.
- Chromium tests run a copy with localhost access added, because the native menu cannot be automated there. Only the Firefox tests prove the real menu and `activeTab`.
