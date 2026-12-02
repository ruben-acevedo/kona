// H1: downloads — button with ring in the bar, list in the sidebar (Ctrl+J), pause/resume, cancel,
// retry, Windows icon and saved list. A local server delivers files slowly.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-dl-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'downloads'); fs.mkdirSync(OUT, { recursive: true });
const DL_DIR = path.join(os.tmpdir(), `kona-dl-files-${process.pid}`); fs.mkdirSync(DL_DIR, { recursive: true });

// /file/<name>?kb=N&ms=M → N KB in 32 KB chunks every M ms
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const name = decodeURIComponent(u.pathname.split('/').pop());
  const kb = +u.searchParams.get('kb') || 512; const ms = +u.searchParams.get('ms') || 50;
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': kb * 1024, 'Content-Disposition': `attachment; filename="${name}"` });
  let sent = 0;
  const tick = () => {
    if (res.destroyed) return;
    const n = Math.min(32, kb - sent); sent += n;
    res.write(Buffer.alloc(n * 1024, 65));
    if (sent >= kb) res.end(); else setTimeout(tick, ms);
  };
  tick();
});

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/file/`;
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  await sleep(3500);
  wc.on('console-message', (e) => { if (e.level === 'error' || /Uncaught/.test(e.message)) console.log('C error:', e.message); });
  const js = (c) => wc.executeJavaScript(c);
  const log = (...a) => console.log('R', ...a);
  const shot = async (name) => { await sleep(300); fs.writeFileSync(path.join(OUT, name), (await wc.capturePage()).toPNG()); };
  const until = async (c, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(c)) return true; await sleep(150); } return false; };
  const key = (k, mods = []) => { wc.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: mods }); wc.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: mods }); };
  await js(`settings.sounds = false; settings.downloadDir = ${JSON.stringify(DL_DIR)}; saveSettings(); 0`);
  log('button before 1st download:', await js(`document.querySelector('#btn-downloads').hidden ? 'hidden' : 'visible'`));

  // 1. slow download: progress, button with ring, row in list
  await js(`navigate(active(), ${JSON.stringify(base + 'report.pdf?kb=3072&ms=60')}); 0`);
  await until(`downloadsList.active().length === 1 && downloadsList.active()[0].received > 200000`);
  key('J', ['control']); await sleep(700);
  log('Ctrl+J opens the list:', await js(`sb.view === 'downloads' && document.body.classList.contains('sidebar-open')`));
  log('button:', await js(`(() => { const b = document.querySelector('#btn-downloads'); return (b.hidden ? 'hidden' : 'visible') + ' · active: ' + b.classList.contains('active') + ' · ring: ' + getComputedStyle(b).getPropertyValue('--dl-pct') + '%'; })()`));
  log('row:', await js(`document.querySelector('#sb-list .dl-row')?.innerText.replace(/\\s+/g, ' ')`), '· count:', await js(`document.querySelector('#sb-dl-count').textContent`));
  await shot('progress.png');

  // 2. pause and resume
  await js(`document.querySelector('#sb-list .dl-row [data-dl-act="pause"]').click(); 0`); await sleep(900);
  const r1 = await js(`downloadsList.items[0].received`); await sleep(800); const r2 = await js(`downloadsList.items[0].received`);
  log('paused:', await js(`document.querySelector('#sb-list .dl-row .dl-status').textContent`), '· stopped downloading:', r1 === r2);
  await shot('paused.png');
  await js(`document.querySelector('#sb-list .dl-row [data-dl-act="resume"]').click(); 0`);
  const finished = await until(`downloadsList.items[0].state === 'completed'`, 60000);
  await sleep(800);
  log('completed:', finished, '·', await js(`document.querySelector('#sb-list .dl-row')?.innerText.replace(/\\s+/g, ' ')`), '· file exists:', fs.existsSync(path.join(DL_DIR, 'report.pdf')));
  log('Windows icon:', await js(`!!document.querySelector('#sb-list .dl-row .dl-icon img')`), '· draggable:', await js(`document.querySelector('#sb-list .dl-row').draggable`), '· active ring:', await js(`document.querySelector('#btn-downloads').classList.contains('active')`));

  // 3. cancel → "Canceled" with Retry; Retry downloads again
  await js(`navigate(active(), ${JSON.stringify(base + 'video.zip?kb=4096&ms=60')}); 0`);
  await until(`downloadsList.active().length === 1 && downloadsList.active()[0].received > 100000`);
  await sleep(300);
  await js(`document.querySelector('#sb-list .dl-row.active [data-dl-act="cancel"]').click(); 0`);
  await until(`downloadsList.items[0].state === 'cancelled'`);
  await sleep(400);
  log('cancelled:', await js(`document.querySelector('#sb-list .dl-row')?.innerText.replace(/\\s+/g, ' ')`), '· Retry button:', await js(`!!document.querySelector('#sb-list .dl-row [data-dl-act="retry"]')`));
  await shot('cancelled.png');
  await js(`document.querySelector('#sb-list .dl-row [data-dl-act="retry"]').click(); 0`);
  log('Retry restarted:', await until(`downloadsList.active().length === 1`), '· items:', await js(`downloadsList.items.length`));
  await js(`api.downloadCancel(downloadsList.active()[0].id); 0`); await sleep(800);

  // 4. file deleted from disk appears as "Deleted"; saved list survives reload
  fs.rmSync(path.join(DL_DIR, 'report.pdf'));
  await js(`missingChecked = 0; renderSub(); 0`); await sleep(1200);
  log('deleted from disk:', await js(`[...document.querySelectorAll('#sb-list .dl-row.missing .dl-status')].map((x) => x.textContent).join(', ')`));
  log('saved:', await js(`(() => { const d = JSON.parse(localStorage.getItem(profileKey('downloads'))); return d.length + ' items · ' + d.map((x) => x.name + ':' + x.state).join(', '); })()`));
  await js(`document.querySelector('#sb-subfoot [data-act="clear-downloads"]').click(); 0`); await sleep(400);
  log('Clear list:', await js(`downloadsList.items.length`), 'items ·', await js(`document.querySelector('#sb-list').innerText.replace(/\\s+/g, ' ').slice(0, 60)`));
  await shot('empty.png');
  server.close();
  app.exit(0);
});
