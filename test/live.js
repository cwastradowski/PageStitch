// Tries the real extension on real sites, in Firefox: node test/live.js [name ...]
// Add your own sites in test/live.local.json, which git ignores, in the same form as SITES:
// { "name": { "url": "...", "link": "selector of the page link", "item": "selector of one result" } }
// Not part of the automatic tests: it depends on sites that change. Loads few pages.
// Saves a screenshot of the join between pages when SHOTS names a folder.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { launchFirefox } from './firefox-driver.js';

const local = new URL('live.local.json', import.meta.url);
const SITES = {
  google: { url: 'https://www.google.com/search?q=history+of+bookbinding', link: '#pnnext', item: '#rso h3' },
  ...(existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : {}),
};
const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SITES);
await Promise.all(names.map(async name => {
  const { url, link, item } = SITES[name];
  let ff;
  try {
    ff = await launchFirefox();
    await ff.go(url);
    const has = await ff.inPage(`return !!document.querySelector(${JSON.stringify(link)})`);
    if (!has) {
      console.log(`${name}: no page link found on "${await ff.inPage('return document.title + " " + location.pathname')}"`);
      return;
    }
    await ff.choose(link, 'Load 5 pages');
    await ff.until('!!document.getElementById("pagestitch-note")', 45000);
    console.log(name, JSON.stringify(await ff.inPage(`
      const all = root => [...root.querySelectorAll(${JSON.stringify(item)})].map(e => e.href || e.closest('a')?.href);
      const parts = [...document.querySelectorAll('.pagestitch-page')];
      return { note: document.getElementById('pagestitch-note').textContent, itemsInTotal: all(document).length,
        differentItems: new Set(all(document)).size, itemsPerAddedPage: parts.map(p => all(p).length),
        heights: parts.map(p => p.offsetHeight) };`)));
    for (const error of await ff.errors()) console.log(`${name}: ${error.slice(0, 600)}`);
    if (process.env.SHOTS) {
      await ff.inPage(`document.querySelector('.pagestitch-page ${item.split(' ').at(-1)}')?.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      const png = await ff.send('WebDriver:TakeScreenshot', { full: false });
      writeFileSync(`${process.env.SHOTS}/${name}.png`, Buffer.from(png, 'base64'));
    }
  } catch (error) {
    console.log(`${name}: ${error.message}`);
  } finally {
    await ff?.close();
  }
}));
process.exit(0);
