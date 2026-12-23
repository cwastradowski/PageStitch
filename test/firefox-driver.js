// Starts Firefox with a throwaway profile and the unmodified extension, and drives
// its real right-click menu through Marionette, Firefox's built-in remote control.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const exe = process.env.BROWSER_PATH ?? `${process.env.ProgramFiles}/Mozilla Firefox/firefox.exe`;
export const sleep = ms => new Promise(done => setTimeout(done, ms));

// Marionette: messages are "<length>:<json>".
async function marionette(port) {
  let socket;
  for (let i = 0; !socket; i++) {
    socket = await new Promise(done => {
      const s = connect(port, '127.0.0.1', () => done(s)).on('error', () => done(null));
    });
    if (!socket && i > 60) throw new Error('Firefox did not start');
    if (!socket) await sleep(300);
  }
  let buffer = Buffer.alloc(0);
  let id = 0;
  const waiting = new Map();
  socket.on('data', data => {
    buffer = Buffer.concat([buffer, data]);
    for (;;) {
      const colon = buffer.indexOf(':');
      const size = Number(buffer.subarray(0, colon));
      if (colon < 0 || buffer.length < colon + 1 + size) return;
      const message = JSON.parse(buffer.subarray(colon + 1, colon + 1 + size));
      buffer = buffer.subarray(colon + 1 + size);
      if (!Array.isArray(message)) continue;
      const [, n, error, value] = message;
      const { resolve, reject } = waiting.get(n);
      error ? reject(new Error(error.message)) : resolve(value?.value ?? value);
    }
  });
  return (command, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject });
    const text = JSON.stringify([0, id, command, params]);
    socket.write(`${Buffer.byteLength(text)}:${text}`);
  });
}

export async function launchFirefox() {
  const port = await new Promise(done => {
    const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); });
  });
  const profile = mkdtempSync(join(tmpdir(), 'pagestitch-ff-'));
  writeFileSync(join(profile, 'user.js'), `user_pref("marionette.port", ${port});\n`);
  const firefox = spawn(exe, ['--headless', '--marionette', '--no-remote', '--profile', profile], {
    stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  });
  const close = async () => {
    firefox.kill();
    await sleep(500);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
  };
  try {
    const send = await marionette(port);
    const { capabilities } = await send('WebDriver:NewSession', {});
    await send('Addon:Install', { path: fileURLToPath(new URL('../extension', import.meta.url)), temporary: true });

    const inPage = script => send('WebDriver:ExecuteScript', { script, args: [] });
    const until = async (script, ms = 30000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await inPage(`return ${script}`)) return;
      throw new Error(`timed out: ${script}`);
    };
    const inBrowser = async (script, args) => {
      await send('Marionette:SetContext', { value: 'chrome' });
      try { return await send('WebDriver:ExecuteAsyncScript', { script, args }); }
      finally { await send('Marionette:SetContext', { value: 'content' }); }
    };
    // Right-click the element, then choose the menu item with this label.
    const tryChoose = async (selector, label) => {
      const [x, y] = await inPage(`const e = document.querySelector(${JSON.stringify(selector)});
        e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect();
        return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];`);
      await send('WebDriver:PerformActions', { actions: [{ type: 'pointer', id: 'mouse', actions: [
        { type: 'pointerMove', x, y, origin: 'viewport' }, { type: 'pointerDown', button: 2 }, { type: 'pointerUp', button: 2 }] }] });
      const outcome = await inBrowser(`
        const [label, done] = arguments;
        (async () => {
          const wait = async test => {
            for (let i = 0; i < 50 && !test(); i++) await new Promise(r => setTimeout(r, 100));
            return test();
          };
          const menu = document.getElementById('contentAreaContextMenu');
          if (!await wait(() => menu.state === 'open')) return 'the menu did not open';
          const item = [...menu.querySelectorAll('menuitem, menu')].find(i => i.label === label);
          if (!item) { menu.hidePopup(); return 'the menu lacks ' + label; }
          const parent = item.closest('menupopup');
          if (parent !== menu) {
            parent.parentNode.openMenu(true);
            if (!await wait(() => parent.state === 'open')) return 'the submenu did not open';
          }
          parent.activateItem(item);
          return 'ok';
        })().then(done, e => done(String(e)));`, [label]);
      return outcome;
    };
    // The menu is built a moment after installing or after loading starts.
    const choose = async (selector, label) => {
      let outcome;
      for (let i = 0; i < 10; i++) {
        outcome = await tryChoose(selector, label);
        if (outcome === 'ok') return;
        await sleep(300);
      }
      throw new Error(outcome);
    };
    // Errors the extension reported, for diagnosis.
    const errors = () => inBrowser(`const done = arguments[0];
      const api = Cc['@mozilla.org/consoleAPI-storage;1'].getService(Ci.nsIConsoleAPIStorage);
      done([...api.getEvents().filter(e => /PageStitch/.test(String(e.arguments?.[0]))).map(e => e.arguments.map(a => String(a) + ' ' + (a?.stack ?? '')).join(' ')),
        ...Services.console.getMessageArray().map(String).filter(m => /moz-extension|stitcher|finder/.test(m)).slice(-5)]);`, []);
    const go = url => send('WebDriver:Navigate', { url });
    return { version: capabilities.browserVersion, send, inPage, until, choose, errors, go, close };
  } catch (error) {
    await close();
    throw error;
  }
}
