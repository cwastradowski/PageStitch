/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

// Runs inside the page, only after the user picks a menu item.
globalThis.PageStitch ??= (() => {
  const finder = globalThis.PageStitchFinder;
  const api = globalThis.browser ?? globalThis.chrome;
  const msg = (key, ...args) => api.i18n.getMessage(key, args.map(String));

  const PAUSE_MS = 300; // be gentle with the site
  const RETRY_MS = [1000, 2000, 4000];
  const TIMEOUT_MS = 30000;
  const URL_ATTRIBUTES = ["href", "src", "poster", "action"];
  const LAZY = { "data-src": "src", "data-lazy-src": "src", "data-srcset": "srcset" };

  let run = null;

  const sleep = (ms, signal) => new Promise(resolve => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });

  // XHR rather than fetch: it honours the page's own character encoding.
  const request = (url, signal) => new Promise(resolve => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url);
    xhr.responseType = "document";
    xhr.timeout = TIMEOUT_MS;
    xhr.onloadend = () => resolve({ status: xhr.status, doc: xhr.responseXML, url: xhr.responseURL || url });
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send();
  });

  async function load(url, signal) {
    for (let attempt = 0; ; attempt++) {
      const res = await request(url, signal);
      if (signal.aborted) return null;
      if (res.status === 200 && res.doc?.body) return res;
      const temporary = res.status === 0 || res.status === 429 || res.status >= 500;
      if (!temporary || attempt >= RETRY_MS.length) return null;
      await sleep(RETRY_MS[attempt], signal);
      if (signal.aborted) return null;
    }
  }

  function resolveUrls(doc, base) {
    const absolute = value => {
      try { return new URL(value, base).href; } catch { return value; }
    };
    for (const [lazy, real] of Object.entries(LAZY)) {
      for (const el of doc.querySelectorAll(`img[${lazy}], source[${lazy}]`)) {
        el.setAttribute(real, el.getAttribute(lazy));
      }
    }
    for (const name of URL_ATTRIBUTES) {
      for (const el of doc.querySelectorAll(`[${name}]`)) {
        const value = el.getAttribute(name);
        if (value && !value.startsWith("#")) el.setAttribute(name, absolute(value));
      }
    }
    for (const el of doc.querySelectorAll("[srcset]")) {
      el.setAttribute("srcset", el.getAttribute("srcset").replace(
        /(^|,\s+)([^\s,]\S*)/g, (_, lead, src) => lead + absolute(src)));
    }
  }

  // What a reader would see. Sites can serve one page under several addresses, or
  // repeat the last page forever. Images count, since comics may differ only in those.
  function contentOf(doc) {
    const body = doc.body.cloneNode(true);
    body.querySelectorAll("script, style, noscript").forEach(el => el.remove());
    const images = [...body.querySelectorAll("img")].map(img => img.getAttribute("data-src") || img.getAttribute("src"));
    return body.textContent.replace(/\s+/g, " ").trim() + "\n" + images.join("\n");
  }

  // Styles the new page has and this one lacks.
  function addMissingStyles(doc) {
    const key = el => (el.localName === "style" ? el.textContent : el.href);
    const selector = "style, link[rel~=stylesheet]";
    const have = new Set([...document.querySelectorAll(selector)].map(key));
    for (const el of doc.querySelectorAll(selector)) {
      if (!have.has(key(el))) {
        have.add(key(el));
        document.head.append(document.importNode(el, true));
      }
      el.remove();
    }
  }

  // Headers and sidebars pinned to the window would pile up on top of each other.
  function unpin(section) {
    for (const el of section.querySelectorAll("*")) {
      const { position } = getComputedStyle(el);
      if (position === "fixed") el.style.setProperty("display", "none", "important");
      if (position === "sticky") el.style.setProperty("position", "static", "important");
    }
  }

  function insert(doc, replace) {
    // Fallbacks for browsers without JavaScript. Google's hides the entire page.
    doc.querySelectorAll("noscript").forEach(el => el.remove());
    addMissingStyles(doc);
    doc.querySelectorAll("script, iframe, frame, object, embed, base, meta").forEach(el => el.remove());
    const section = document.createElement("div");
    section.className = "pagestitch-page";
    section.append(...[...doc.body.childNodes].map(node => document.importNode(node, true)));
    if (replace) {
      document.body.replaceChildren(section);
      scrollTo(0, 0);
    } else {
      document.body.append(section);
      unpin(section);
    }
  }

  function notify(text) {
    document.getElementById("pagestitch-note")?.remove();
    const note = document.createElement("div");
    note.id = "pagestitch-note";
    note.setAttribute("role", "status");
    note.textContent = text;
    Object.assign(note.style, {
      position: "fixed", right: "16px", bottom: "16px", zIndex: "2147483647",
      padding: "10px 16px", borderRadius: "8px", background: "#1f2937", color: "#fff",
      font: "14px/1.4 system-ui, sans-serif", boxShadow: "0 2px 10px rgba(0,0,0,.4)",
    });
    document.documentElement.append(note);
    setTimeout(() => note.remove(), 6000);
  }

  const setRunning = running =>
    Promise.resolve(api.runtime.sendMessage({ running })).catch(() => {});

  async function stitch({ linkUrl, limit, slideshow, seconds }, signal) {
    const clicked = finder.findClicked(document, linkUrl);
    let sig = clicked && finder.describe(clicked);
    if (!sig || new URL(linkUrl).origin !== location.origin) return { count: 0, why: "note_unusable" };

    const visited = new Set([finder.normalize(location.href)]);
    const contents = new Set([contentOf(document)]);
    const title = document.title;
    let url = linkUrl;
    let count = 0;
    let why = "note_end";
    try {
      while (!visited.has(finder.normalize(url))) {
        visited.add(finder.normalize(url));
        document.title = limit
          ? msg("title_limited", count, limit) : msg("title_unlimited", count);
        const page = await load(url, signal);
        if (signal.aborted) { why = "note_stopped"; break; }
        if (!page) { why = "note_failed"; break; }

        const content = contentOf(page.doc);
        if (contents.has(content)) break;
        contents.add(content);
        visited.add(finder.normalize(page.url)); // in case of a redirect
        resolveUrls(page.doc, page.doc.baseURI || page.url);
        const next = finder.findNext(page.doc, sig);
        insert(page.doc, slideshow);
        count++;

        if (limit && count >= limit) { why = "note_limit"; break; }
        if (!next) break;
        ({ url, sig } = next);
        await sleep(slideshow ? Math.max(seconds * 1000, PAUSE_MS) : PAUSE_MS, signal);
        if (signal.aborted) { why = "note_stopped"; break; }
      }
    } finally {
      document.title = title;
    }
    return { count, why };
  }

  async function start(options) {
    run?.abort();
    const mine = run = new AbortController();
    await finished; // let a replaced run restore the title first
    if (mine.signal.aborted) return;
    finished = (async () => {
      setRunning(true);
      try {
        const { count, why } = await stitch(options, mine.signal);
        notify(msg(why, count));
      } catch (error) {
        console.error("PageStitch:", error);
        notify(msg("note_error"));
      }
      if (run === mine) {
        run = null;
        setRunning(false);
      }
    })();
  }
  let finished = Promise.resolve();

  return { start, stop: () => run?.abort() };
})();
