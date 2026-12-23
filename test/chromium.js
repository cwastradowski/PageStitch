// Usage: node test/chromium.js chrome|edge|brave|opera
// Runs a copy of the extension with access to the test site added, because a test
// cannot open the browser's native right-click menu, which is what grants access.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { CASES, inspect, startSite, verify } from './site.js';

const { ProgramFiles: pf, LOCALAPPDATA: local } = process.env;
const PATHS = {
  chrome: [`${pf}/Google/Chrome/Application/chrome.exe`],
  edge: [`${pf} (x86)/Microsoft/Edge/Application/msedge.exe`],
  brave: [`${pf}/BraveSoftware/Brave-Browser/Application/brave.exe`],
  opera: [`${local}/Programs/Opera/opera.exe`],
};
const name = process.argv[2];
const executablePath = process.env.BROWSER_PATH ?? PATHS[name].find(existsSync);
const dir = mkdtempSync(join(tmpdir(), 'pagestitch-'));
const ext = join(dir, 'ext');
cpSync(fileURLToPath(new URL('../extension', import.meta.url)), ext, { recursive: true });
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json')));
manifest.host_permissions = ['http://127.0.0.1/*'];
writeFileSync(join(ext, 'manifest.json'), JSON.stringify(manifest));

const site = await startSite();
let browser;
let failed = 0;
const report = (label, bad) => {
  failed += bad.length ? 1 : 0;
  console.log(`${name}: ${bad.length ? 'FAIL' : 'ok  '} ${label}${bad.length ? ': ' + bad.join('; ') : ''}`);
};
try {
  browser = await puppeteer.launch({
    executablePath, headless: true, pipe: true, enableExtensions: [ext], userDataDir: join(dir, 'profile'),
  });
  console.log(`${name}: ${await browser.version()}`);
  const target = await browser.waitForTarget(t => t.type() === 'service_worker' && t.url().endsWith('/background.js'), { timeout: 20000 });
  const worker = await target.worker();
  const click = (url, menuItemId, linkUrl) => worker.evaluate(async (url, menuItemId, linkUrl) => {
    const [tab] = await chrome.tabs.query({ url: url + '*' });
    await onMenu({ menuItemId, linkUrl, frameId: 0 }, tab);
  }, url, menuItemId, linkUrl);
  const open = async path => {
    const page = await browser.newPage();
    await page.goto(site.url + path);
    return page;
  };
  const noted = page => page.waitForSelector('#pagestitch-note', { timeout: 30000 });

  await Promise.all(CASES.map(async ([label, path, item, pages, note], i) => {
    const page = await open(`${path}?case=${i}`);
    await click(page.url(), item, `${site.url}${path}?page=2`);
    await noted(page);
    report(label, verify(await page.evaluate(inspect), pages, note));
    await page.close();
  }));

  const page = await open('/endless');
  await click(page.url(), 'all', `${site.url}/endless?page=2`);
  await page.waitForFunction('document.querySelectorAll(".item").length >= 3');
  const during = await worker.evaluate(() => runningTabs());
  await click(page.url(), 'stop');
  await noted(page);
  const count = () => page.$$eval('.item', e => e.length);
  const stopped = await count();
  await new Promise(done => setTimeout(done, 1000));
  const after = await worker.evaluate(() => runningTabs());
  report('Stop works, and is offered only while running', [
    during.length !== 1 && 'not marked running', after.length && 'still marked running',
    (await count()) !== stopped && 'kept loading'].filter(Boolean));

  await page.goto(`${site.url}/next`);
  await click(page.url(), 'slide_0', `${site.url}/next?page=2`);
  await noted(page);
  const items = await page.$$eval('.item', e => e.map(x => x.textContent));
  report('slideshow replaces the page', items.join() === '/next item 4' ? [] : [items.join()]);
} catch (error) {
  report('run', [error.message]);
} finally {
  await browser?.close().catch(() => {});
  site.close();
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
}
process.exit(failed ? 1 : 0);
