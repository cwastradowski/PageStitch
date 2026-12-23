# PageStitch: design plan

**Name:** PageStitch (it stitches pages together). My searches found no extension using it; I'd check the Chrome and Edge stores directly before any publishing. Alternatives: PageJoiner, NextPages.

## Goal
- Right-click a "Next" or page-number link in Chrome, Edge, Brave, Vivaldi, Opera or Firefox and load the following pages into the same tab.
- Not included: auto-loading on scroll, getting around Google's bot blocking, "Next" buttons that aren't real links.

## Approach
- **Chosen: rewrite.** New code in the current extension format (Manifest V3), using the original as a reference for behavior.
- Not chosen: patching the 2021 Chrome branch. It is less new code, but keeps the old format's structure, a large compatibility library and known bugs.
- Plain JavaScript with no build step, so the project's `extension` folder loads straight into the browser.
- Keep the original's MPL 2.0 license and credit its authors, since the link-finding logic will be based on theirs.

## How it works
- **Menu:** Load all; 5, 10, 25, 50 or 100 pages; Slideshow if enabled in options; Stop while running.
- **Finding the next link:** use the clicked link's address to find it on the page, then recognize the same link on each new page by its "next" marker, ID, text or position. Numbered links count upward (2, 3, 4).
- **Loading:** fetch one page at a time with your normal sign-in, remove its scripts and embedded frames, fix relative links and images, then add it below.
- **Stopping:** last page, page limit, any address already loaded, Stop, or leaving the page. Failed loads retry a few times, then it stops and keeps what it has.
- **Feedback:** progress in the tab title, and a short on-page message saying why it finished.
- **Permissions:** only the tab you use it on, only when you use it. Next pages must be on the same site.

## Decisions, 2026-12-22
- Approved: the features, the rewrite and the name PageStitch, with Firefox and Opera added as targets.
- Acceptance checks: the Next link in Google search results, and the page-number links on a long listing site.
- One `extension` folder serves every browser. Firefox gets its background script from the same manifest.
- Finder rule: when unsure, stop. Loading too few pages is better than wandering to a wrong link.
