// A download the server cuts midway, or refuses with an error, ends as "Failed" with Retry; Retry continues a cut one from
// where it stopped. Taking it off the list, or closing Kona, deletes the unfinished file, but never another with its name.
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
  if (req.url === '/page') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<title>page</title>'); return; }
  const from = Number(/bytes=(\d+)/.exec(req.headers.range || '')?.[1] || 0);
  asked.push(from);
  if (!healthy && req.url.startsWith('/error')) { res.writeHead(500, { 'Content-Type': 'application/octet-stream' }); res.end('no'); return; }
  const empty = !healthy && req.url.startsWith('/empty'); // answers, but the connection drops before the first byte
  res.writeHead(from ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Accept-Ranges': 'bytes', ETag: '"a"', 'Content-Length': body.length - from,
    ...(from ? { 'Content-Range': `bytes ${from}-${body.length - 1}/${body.length}` } : {}) });
  if (empty) { res.flushHeaders(); setTimeout(() => res.destroy(), 100); return; }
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
  await js(`openSidebarView('downloads'); 0`);
  const row = () => js(`document.querySelector('#sb-list .dl-row')?.innerText.replace(/\\s+/g, ' ')`);
  const press = (act) => until(`(() => { if (!sidebarOpen()) openSidebarView('downloads'); const b = document.querySelector('#sb-list .failed [data-dl-act="${act}"]'); b?.click(); return !!b; })()`);
  const file = (n) => path.join(FILES, n);
  const start = async (n) => { healthy = false; asked = []; await js(`active().wv.downloadURL('${base}/${n}'); 0`); await until(`downloadsList.items[0]?.name === '${n}'`); };
  const cut = `document.querySelector('#sb-list .dl-row .dl-status')?.textContent === tl('Failed') && !!document.querySelector('#sb-list [data-dl-act="retry"]')`;

  for (const n of ['cut.bin', 'error.bin']) {
    await start(n);
    check(`${n}: shows Failed, with Retry`, await until(cut), await row());
    if (n === 'error.bin') await js('downloadsList.load(); refreshDownloadsView(); 0'); // as in a window opened after the failure
    healthy = true; asked = [];
    await press('retry');
    const done = await until(`downloadsList.items[0].name === '${n}' && downloadsList.items[0].state === 'completed'`);
    check(`${n}: Retry finishes it, whole and in a single row`, done && fs.readFileSync(file(n)).equals(body) && await js(`downloadsList.items.filter((x) => x.name === '${n}').length`) === 1, await row());
    if (n === 'cut.bin') check('continuing from where it stopped', asked.length === 1 && asked[0] > 0, asked);
  }
  // the refused one left no file, so the same link clicked again takes its name: Retry must not write over that file
  // (a cut one's name is free again if the person deletes the unfinished file)
  const intact = (n) => fs.existsSync(file(n)) && fs.readFileSync(file(n)).equals(body);
  const taken = async (n) => {
    await start(n); await until(cut);
    fs.rmSync(file(n), { force: true });
    healthy = true;
    await js(`active().wv.downloadURL('${base}/${n}'); 0`); await until(`downloadsList.items[0].state === 'completed'`);
    healthy = false; // whatever writes over that file now ruins it
  };
  for (const n of ['error-taken.bin', 'cut-taken.bin']) {
    await taken(n); await press('retry'); await until(cut);
    check(`${n}: Retry keeps another file that took the name meanwhile`, intact(n), fs.readdirSync(FILES));
    await press('remove');
  }
  await taken('remove-taken.bin'); await press('remove'); await sleep(500);
  check('so does removing', intact('remove-taken.bin') && await js(`downloadsList.items.every((x) => x.state === 'completed')`), fs.readdirSync(FILES));
  await taken('quit-taken.bin'); // checked at the end

  for (const n of ['gone.bin', 'empty.bin']) {
    await start(n); await until(cut);
    const partial = fs.existsSync(file(n));
    await js('downloadsList.load(); refreshDownloadsView(); 0');
    await press('remove');
    const end = Date.now() + 3000; while (fs.existsSync(file(n)) && Date.now() < end) await sleep(50);
    check(`${n}: removing it deletes its unfinished file`, partial && !fs.existsSync(file(n)), fs.readdirSync(FILES));
  }
  await start('quit.bin'); await until(cut);
  const left = fs.existsSync(file('quit.bin'));
  await new Promise((done) => { app.once('will-quit', (e) => { e.preventDefault(); done(); }); app.quit(); }); // after Kona's own listener
  check('and so does closing Kona', left && !fs.existsSync(file('quit.bin')) && intact('cut.bin'), fs.readdirSync(FILES));
  check('but not another file with the name of a failed one', intact('quit-taken.bin'), null);
}).catch((e) => { failed += 1; console.log('R FAIL', e); }).finally(() => { console.log('R', failed ? `${failed} FAILED` : 'ALL PASSED'); server.close(); app.exit(failed ? 1 : 0); });
