// A download the server cuts midway, or refuses with an error, ends as "Failed" with Retry, and Retry continues it from
// where it stopped. Taking it off the list deletes the unfinished file.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
const DATA = process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-cut-download-${process.pid}`);
const FILES = `${DATA}-files`;
fs.mkdirSync(FILES, { recursive: true });
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const body = Buffer.from(Array.from({ length: 200000 }, (_, i) => i % 251));
let healthy = false; let asked = [];
const server = http.createServer((req, res) => {
  const from = Number(/bytes=(\d+)/.exec(req.headers.range || '')?.[1] || 0);
  asked.push(from);
  if (!healthy && req.url.startsWith('/error')) { res.writeHead(500); res.end('no'); return; }
  res.writeHead(from ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Accept-Ranges': 'bytes', ETag: '"a"', 'Content-Length': body.length - from,
    ...(from ? { 'Content-Range': `bytes ${from}-${body.length - 1}/${body.length}` } : {}) });
  if (healthy) { res.end(body.subarray(from)); return; }
  res.write(body.subarray(from, from + 15000)); setTimeout(() => res.destroy(), 100);
});
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log('R', ok ? 'PASS' : 'FAIL', name, '·', JSON.stringify(detail)); };
setTimeout(() => { console.log('R FAIL took too long'); app.exit(1); }, 60000);

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  const js = (c) => wc.executeJavaScript(c);
  const until = async (c, ms = 6000) => { const end = Date.now() + ms; let ok; while (!(ok = await js(c).catch(() => false)) && Date.now() < end) await sleep(50); return !!ok; };
  await until('document.readyState === "complete" && !!active()');
  await js(`Object.assign(settings, { sounds: false, downloadDir: ${JSON.stringify(FILES)} }); saveSettings(); navigate(active(), '${base}/page'); 0`);
  await until('!!active().wv');
  await sleep(1500);
  await js(`downloadsList.clear(); openSidebarView('downloads'); 0`); // the address above also counts as one
  const row = () => js(`document.querySelector('#sb-list .dl-row')?.innerText.replace(/\\s+/g, ' ')`);
  const press = (act) => until(`(() => { if (!sidebarOpen()) openSidebarView('downloads'); const b = document.querySelector('#sb-list [data-dl-act="${act}"]'); b?.click(); return !!b; })()`);
  const file = (n) => path.join(FILES, n);
  const start = async (n) => { healthy = false; asked = []; await js(`active().wv.downloadURL('${base}/${n}'); 0`); await until(`downloadsList.items[0]?.name === '${n}'`); };
  const cut = `document.querySelector('#sb-list .dl-row .dl-status')?.textContent === tl('Failed') && !!document.querySelector('#sb-list [data-dl-act="retry"]')`;

  for (const n of ['cut.bin', 'error.bin']) {
    await start(n);
    check(`${n}: shows Failed, with Retry`, await until(cut), await row());
    if (n === 'error.bin') await js('downloadsList.load(); refreshDownloadsView(); 0'); // as in a window opened after the failure
    healthy = true; asked = [];
    await press('retry');
    const done = await until(`downloadsList.items[0].state === 'completed'`);
    check(`${n}: Retry finishes it, whole and in the same row`, done && fs.readFileSync(file(n)).equals(body) && await js(`downloadsList.items.filter((x) => x.name === '${n}').length`) === 1, await row());
    if (n === 'cut.bin') check('continuing from where it stopped', asked.length === 1 && asked[0] > 0, asked);
  }
  await start('gone.bin'); await until(cut);
  const partial = fs.existsSync(file('gone.bin'));
  await js('downloadsList.load(); refreshDownloadsView(); 0');
  await press('remove');
  const end = Date.now() + 3000; while (fs.existsSync(file('gone.bin')) && Date.now() < end) await sleep(50);
  check('removing a failed one deletes its unfinished file', partial && !fs.existsSync(file('gone.bin')), fs.readdirSync(FILES));
}).catch((e) => { failed += 1; console.log('R FAIL', e); }).finally(() => { console.log('R', failed ? `${failed} FAILED` : 'ALL PASSED'); server.close(); app.exit(failed ? 1 : 0); });
