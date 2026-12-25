// The tab keeps the site's icon when the next page has the same one (the same address again, a reload, another page of
// the site), and drops it for a page with another icon or that fails to load. In a normal and in a private window.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-tab-icon-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const png = fs.readFileSync(path.join(__dirname, '../../assets/icon-256.png'));
const server = http.createServer((req, res) => {
  if (req.url.endsWith('.png')) { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(png); return; }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(`<title>${req.url}</title><link rel="icon" href="/${req.url.startsWith('/other') ? 'two' : 'one'}.png"><p>Hello</p>`);
});
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log('R', ok ? 'PASS' : 'FAIL', name, '·', JSON.stringify(detail)); };
setTimeout(() => { console.log('R FAIL took too long'); app.exit(1); }, 60000);

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
  const js = (w, c) => w.webContents.executeJavaScript(c);
  const ready = async (n) => { while (wins().length < n || !(await js(wins().at(-1), 'document.readyState === "complete" && !!active()').catch(() => false))) await sleep(50); };
  await ready(1);
  const w1 = wins()[0];
  await js(w1, 'settings.sounds = false; saveSettings(); api.newPrivateWindow()');
  await ready(2);
  for (const [where, w] of [['normal', w1], ['private', wins().find((x) => x !== w1)]]) {
    const steps = [['first visit', `navigate(active(), '${base}/a')`, 'one'], ['same address', `navigate(active(), '${base}/a')`, 'one'], ['reload', 'active().wv.reload()', 'one'],
      ['another page of the site', `navigate(active(), '${base}/b')`, 'one'], ['page with another icon', `navigate(active(), '${base}/other')`, 'two'],
      ['page that fails to load', `navigate(active(), 'http://127.0.0.1:1/')`, null], ['back to the site', `navigate(active(), '${base}/other')`, 'two'],
      ['page without an address of its own', `navigate(active(), 'data:text/html,<p>x')`, null]];
    for (const [name, go, icon] of steps) {
      await js(w, `${go}; 0`); await sleep(1200);
      const src = await js(w, `(() => { const i = document.querySelector('#tabs .tab.active .tfav img'); return i?.naturalWidth ? i.src : null; })()`);
      check(`${where}: ${name}`, icon ? !!src?.includes(`${icon}.png`) : !src, src);
    }
  }
}).catch((e) => { failed += 1; console.log('R FAIL', e); }).finally(() => { console.log('R', failed ? `${failed} FAILED` : 'ALL PASSED'); server.close(); app.exit(failed ? 1 : 0); });
