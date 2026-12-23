// Runs the unmodified extension in Firefox through its real right-click menu, so
// this also proves that the menu click grants access to the page.
import { launchFirefox, sleep } from './firefox-driver.js';
import { CASES, inspect, startSite, verify } from './site.js';

const LABEL = { all: 'Load all pages', limit_5: 'Load 5 pages' };
const DONE = '!!document.getElementById("pagestitch-note")';
let failed = 0;
const report = (label, bad) => {
  failed += bad.length ? 1 : 0;
  console.log(`firefox: ${bad.length ? 'FAIL' : 'ok  '} ${label}${bad.length ? ': ' + bad.join('; ') : ''}`);
};
const site = await startSite();
let ff;
try {
  ff = await launchFirefox();
  console.log(`firefox: ${ff.version}`);
  for (const [label, path, item, pages, note] of CASES) {
    await ff.go(site.url + path);
    await ff.choose('nav a[id]', LABEL[item]);
    await ff.until(DONE);
    report(label, verify(await ff.inPage(`return ${inspect}`), pages, note));
  }
  await ff.go(`${site.url}/endless`);
  await ff.choose('nav a[id]', LABEL.all);
  await ff.until('document.querySelectorAll(".item").length >= 3');
  await ff.choose('.item', 'Stop loading pages');
  await ff.until(DONE);
  const count = () => ff.inPage('return document.querySelectorAll(".item").length');
  const stopped = await count();
  await sleep(1000);
  report('Stop works from the menu', (await count()) === stopped ? [] : ['kept loading']);
} catch (error) {
  report('run', [error.message]);
} finally {
  await ff?.close();
  site.close();
}
process.exit(failed ? 1 : 0);
