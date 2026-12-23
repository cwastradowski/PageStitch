// Runs every browser test at once. Name browsers to run only those.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const names = process.argv.length > 2 ? process.argv.slice(2) : ['chrome', 'edge', 'brave', 'opera', 'firefox'];
const here = file => fileURLToPath(new URL(file, import.meta.url));
const codes = await Promise.all(names.map(name => new Promise(done => {
  const args = name === 'firefox' ? [here('firefox.js')] : [here('chromium.js'), name];
  spawn(process.execPath, args, { stdio: 'inherit' }).on('exit', done);
})));
process.exit(codes.every(code => code === 0) ? 0 : 1);
