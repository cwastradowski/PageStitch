/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

// Recognises "the same link" from page to page. Based on ideas in Re-Pagination
// by Omar Lev, Nils Maier and Mathnerd314.
// When unsure it finds nothing: stopping early beats following a wrong link.
globalThis.PageStitchFinder = (() => {
  const squash = s => (s || "").replace(/\s+/g, " ").trim();
  const increment = s => s.replace(/\d+/, n => String(Number(n) + 1));

  const relOf = a => {
    const rel = (a.getAttribute("rel") || "").toLowerCase().split(/\s+/);
    if (rel.includes("next")) return "next";
    return rel.includes("prev") || rel.includes("previous") ? "prev" : "";
  };

  // Strongest identification first. The first one a link has is the one used.
  const READERS = {
    rel: relOf,
    id: a => (/\d/.test(a.id) ? "" : a.id),
    label: a => squash(a.getAttribute("aria-label") || a.title),
    text: a => squash(a.textContent),
    image: a => {
      const img = a.querySelector("img[src], input[src]");
      return img ? img.getAttribute("src") : "";
    },
    className: a => squash(a.getAttribute("class")),
  };

  function normalize(url) {
    const u = new URL(url);
    u.hash = "";
    return u.href;
  }

  // Addresses of the same kind: equal apart from digits and parameter values.
  function shapeOf(url) {
    const u = new URL(url);
    const names = new Set();
    u.searchParams.forEach((_, name) => names.add(name)); // Firefox forbids keys() here
    const keys = [...names].sort().join("&");
    return u.origin + u.pathname.replace(/\d+/g, "#") + "?" + keys;
  }

  const linksIn = doc => [...doc.querySelectorAll("a[href]")]
    .filter(a => /^https?:/.test(a.href));

  function findClicked(doc, url) {
    const same = linksIn(doc).filter(a => a.href === url);
    const nextLike = a => READERS.rel(a) || /next/i.test(
      [a.id, a.title, a.getAttribute("aria-label"), a.textContent].join(" "));
    return same.find(nextLike) || same[0] || null;
  }

  function describe(link) {
    for (const [kind, read] of Object.entries(READERS)) {
      const value = read(link);
      if (value) return { kind, value, shape: shapeOf(link.href) };
    }
    return null;
  }

  function findNext(doc, sig) {
    const origin = new URL(sig.shape).origin;
    const read = READERS[sig.kind];
    const links = linksIn(doc).filter(a => new URL(a.href).origin === origin);
    const pick = (value, mustMatchShape) => {
      const matches = links.filter(a => read(a) === value);
      const alike = matches.filter(a => shapeOf(a.href) === sig.shape);
      const link = alike.at(-1) || (mustMatchShape ? null : matches.at(-1));
      return link ? { url: link.href, sig: { ...sig, value } } : null;
    };
    const counted = increment(sig.value);
    return (counted !== sig.value && pick(counted, true)) || pick(sig.value, false);
  }

  return { normalize, findClicked, describe, findNext };
})();
