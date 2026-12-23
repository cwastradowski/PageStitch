// A small web site with the kinds of paging PageStitch has to cope with.
import { createServer } from 'node:http';

export async function startSite() {
  let flaky = 0;
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://x');
    const n = Number(searchParams.get('page') ?? 1);
    const send = (body, status = 200, type = 'text/html; charset=utf-8') => {
      res.writeHead(status, { 'content-type': type });
      res.end(body);
    };
    const html = (nav, extra = '') => `<!DOCTYPE html><title>Site</title>
      <noscript><style>p, div { display: none }</style></noscript>
      <header style="position:fixed;top:0">Header</header>
      <p class="item">${pathname} item ${n}</p><img data-src="pic.png" src="data:,">
      <script>window.runs = (window.runs || 0) + 1</script>${extra}<nav>${nav}</nav>`;
    const next = to => `<a id="next" href="?page=${to}">Next</a>`;
    switch (pathname) {
      case '/numbered': return send(html([n - 1, n, n + 1].filter(i => i > 0 && i <= 12)
        .map(i => `<a ${i === n + 1 ? 'id="p' + i + '"' : ''} class="num" href="?page=${i}">${i}</a>`).join(' ')));
      case '/next': return send(html(n < 4 ? next(n + 1) : '<a class="x" href="?page=3">Previous</a>'));
      case '/loop': return send(html(next(n < 3 ? n + 1 : 1)));
      case '/flaky': return n === 2 && flaky++ < 1 ? send('busy', 503) : send(html(n < 3 ? next(n + 1) : ''));
      case '/missing': return n === 3 ? send('gone', 404) : send(html(next(n + 1)));
      case '/endless': return send(html(next(n + 1)));
      case '/latin': return send(Buffer.from(html(n < 2 ? next(2) : '', '<b>caf\u00e9</b>'), 'latin1'), 200, 'text/html; charset=iso-8859-1');
      default: return send('', 404);
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

// [name, path, menu item, pages expected, words in the closing note]
export const CASES = [
  ['numbers run to the last page', '/numbered', 'all', 12, 'no more pages'],
  ['limit is respected', '/numbered', 'limit_5', 6, 'done'],
  ['Next runs to the last page', '/next', 'all', 4, 'no more pages'],
  ['loop back to the start ends', '/loop', 'all', 3, 'no more pages'],
  ['temporary failure is retried', '/flaky', 'all', 3, 'no more pages'],
  ['missing page keeps what it has', '/missing', 'all', 2, 'would not load'],
  ['old text encoding survives', '/latin', 'all', 2, 'no more pages'],
];

// Runs in the page once stitching is over.
export const inspect = `(() => ({
  items: document.querySelectorAll('.item').length,
  hidden: [...document.querySelectorAll('.item')].filter(e => !e.offsetHeight).length,
  note: document.getElementById('pagestitch-note')?.textContent ?? '',
  title: document.title,
  runs: window.runs,
  headers: [...document.querySelectorAll('header')].filter(e => getComputedStyle(e).display !== 'none').length,
  lazy: [...document.querySelectorAll('.pagestitch-page img')].every(i => i.src.endsWith('/pic.png')),
  cafes: [...document.querySelectorAll('b')].every(b => b.textContent === 'caf\\u00e9'),
}))()`;

export function verify(r, pages, note) {
  const bad = [];
  if (r.items !== pages) bad.push(`pages ${r.items}, expected ${pages}`);
  if (r.hidden) bad.push(`${r.hidden} pages invisible`);
  if (!r.note.includes(note)) bad.push(`note "${r.note}"`);
  if (r.title !== 'Site') bad.push(`title "${r.title}"`);
  if (r.runs !== 1) bad.push(`scripts ran ${r.runs} times`);
  if (r.headers !== 1) bad.push(`${r.headers} headers showing`);
  if (!r.lazy) bad.push('lazy images missing');
  if (!r.cafes) bad.push('text garbled');
  return bad;
}
