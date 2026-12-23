import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const source = readFileSync(new URL('../extension/finder.js', import.meta.url), 'utf8');
const finder = new Function(`${source}; return globalThis.PageStitchFinder;`)();
const page = (html, url = 'https://x.test/list') => new JSDOM(html, { url }).window.document;

// Follow links from page to page the way the stitcher does.
function follow(first, clicked, others) {
  const visited = new Set([finder.normalize(first.URL)]);
  let sig = finder.describe(finder.findClicked(first, clicked));
  let url = clicked;
  const seen = [];
  while (url && !visited.has(finder.normalize(url))) {
    visited.add(finder.normalize(url));
    seen.push(new URL(url).pathname + new URL(url).search);
    const html = others[seen.at(-1)];
    const next = html && finder.findNext(page(html, url), sig);
    if (!next) break;
    ({ url, sig } = next);
  }
  return seen;
}

test('follows an id such as Google\'s pnnext', () => {
  const first = page('<a href="/s?start=10" aria-label="Page 2">2</a><a id="pnnext" href="/s?start=10">Next</a>');
  assert.deepEqual(follow(first, 'https://x.test/s?start=10', {
    '/s?start=10': '<a href="/s?start=0">1</a><a id="pnnext" href="/s?start=20">Next</a>',
    '/s?start=20': '<a href="/s?start=10">2</a>',
  }), ['/s?start=10', '/s?start=20']);
});

test('page number and Next button sharing an address', () => {
  const pager = (n, last) => `${[1, 2, 3].map(i => `<a class="p" aria-label="Page ${i}" href="?page=${i}">${i}</a>`).join('')}
    ${n < last ? `<a class="p n" title="Next Page" aria-label="Next Page" href="?page=${n + 1}"><svg></svg></a>` : ''}`;
  assert.deepEqual(follow(page(pager(1, 3)), 'https://x.test/list?page=2', {
    '/list?page=2': pager(2, 3), '/list?page=3': pager(3, 3),
  }), ['/list?page=2', '/list?page=3']);
});

test('plain page numbers count upward, past 9', () => {
  const nums = n => [n - 1, n + 1].map(i => `<a href="/list/${i}">${i}</a>`).join('');
  assert.deepEqual(follow(page(nums(8)), 'https://x.test/list/9', {
    '/list/9': nums(9), '/list/10': nums(10), '/list/11': '<a href="/list/10">10</a>',
  }), ['/list/9', '/list/10', '/list/11']);
});

test('a matching number elsewhere on the page is not a page link', () => {
  const first = page('<a href="/list?page=2">2</a>');
  assert.deepEqual(follow(first, 'https://x.test/list?page=2', {
    '/list?page=2': '<a href="/story/comments">3</a>',
  }), ['/list?page=2']);
});

test('unchanged text containing a number', () => {
  const first = page('<a href="/a?o=25">Next 25</a>');
  assert.deepEqual(follow(first, 'https://x.test/a?o=25', {
    '/a?o=25': '<a href="/a?o=50">Next 25</a>', '/a?o=50': '',
  }), ['/a?o=25', '/a?o=50']);
});

test('rel=next wins, and rel=prev can be followed backward', () => {
  const doc = page('<a rel="prev" href="/4">Older</a><a rel="next nofollow" href="/6">Newer</a>');
  const next = finder.describe(finder.findClicked(doc, 'https://x.test/6'));
  assert.equal(finder.findNext(page('<a href="/9">Newer</a><a rel="next" href="/7">x</a>'), next).url, 'https://x.test/7');
  const prev = finder.describe(finder.findClicked(doc, 'https://x.test/4'));
  assert.equal(finder.findNext(page('<a rel="next" href="/5">n</a><a rel="prev" href="/3">p</a>'), prev).url, 'https://x.test/3');
});

test('image-only links match on the image', () => {
  const sig = finder.describe(page('<a href="/2"><img src="/next.gif"></a>').querySelector('a'));
  const doc = page('<a href="/1"><img src="/prev.gif"></a><a href="/3"><img src="/next.gif"></a>');
  assert.equal(finder.findNext(doc, sig).url, 'https://x.test/3');
});

test('last page without a Next link stops, despite similar classes', () => {
  const sig = finder.describe(page('<a class="p" href="/2">Next</a>').querySelector('a'));
  assert.equal(finder.findNext(page('<a class="p" href="/1">Previous</a>'), sig), null);
});

test('ignores other sites and script links', () => {
  const sig = finder.describe(page('<a href="/2">Next</a>').querySelector('a'));
  assert.equal(finder.findNext(page('<a href="https://evil.test/3">Next</a><a href="javascript:go()">Next</a>'), sig), null);
});

test('quotes in link text are harmless', () => {
  const sig = finder.describe(page(`<a href="/2">What's "next"</a>`).querySelector('a'));
  assert.equal(finder.findNext(page(`<a href="/3">What's "next"</a>`), sig).url, 'https://x.test/3');
});
