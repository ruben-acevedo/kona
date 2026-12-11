// Probe: after switching tabs by keyboard, which page has the keyboard (does Space reach the new tab's page?).
//   node scripts/windows.js --run=tests/debug/tab-focus-probe.js
const os = require('os'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-focusprobe-${process.pid}`);
const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(`<title>${q.url.slice(1)}</title><h1>${q.url}</h1><script>window.keys=[];addEventListener('keydown',e=>keys.push(e.key===' '?'SPACE':e.key))</script>`); });
const ready = new Promise((r) => server.listen(0, '127.0.0.1', r));
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const { osMouse } = require('./os-mouse');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log('R TIMEOUT'); app.exit(1); }, 90000);
app.whenReady().then(async () => {
  let mouse;
  try {
    await ready;
    const base = `http://127.0.0.1:${server.address().port}`;
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    const js = (c) => w.webContents.executeJavaScript(c);
    w.unmaximize(); w.setBounds({ x: 60, y: 60, width: 1100, height: 600 }); w.setAlwaysOnTop(true, 'screen-saver'); w.show(); w.focus(); await sleep(500);
    await js(`settings.sounds = false; navigate(active(), '${base}/one'); newTab('${base}/two', false); 0`); await sleep(1500);
    await js("activate(tabs.find((t) => t.url.endsWith('/one')).id); 0"); await sleep(500);
    const guest = (name) => webContents.getAllWebContents().find((c) => c.getURL().endsWith('/' + name));
    const state = async (label) => {
      const f = webContents.getFocusedWebContents();
      const out = { focused: f ? f.getURL().replace(/^.*\//, '') : null, ui: await js('document.activeElement && (document.activeElement.tagName + "." + document.activeElement.className)') };
      for (const n of ['one', 'two']) out[n] = await guest(n).executeJavaScript('({ hasFocus: document.hasFocus(), keys: keys.join(",") })');
      console.log('R', label, JSON.stringify(out));
    };
    // a real click on page one gives it the keyboard, as a person reading it would have
    mouse = osMouse();
    const c = w.getContentBounds();
    await mouse.move(c.x + 500, c.y + 300); await sleep(100); await mouse.down(); await sleep(60); await mouse.up(); await sleep(400);
    await state('after clicking page one');
    // the real keyboard, as a person: Ctrl+Tab, then Space
    await mouse.ctrl(true); await sleep(60); await mouse.tap(9); await sleep(60); await mouse.ctrl(false); await sleep(800);
    await state('after Ctrl+Tab (showing: ' + (await js('active().url.replace(/^.*\\//, "")')) + ')');
    await mouse.tap(32); await sleep(400);
    await state('after Space');
    // sweep: how long after the switch a blur+focus hands the keyboard over (app's own attempt runs too)
    const count = async () => { const o = {}; for (const n of ['one', 'two']) o[n] = (await guest(n).executeJavaScript('keys.filter((k) => k === "SPACE").length')); return o; };
    for (const [d, hold] of [[-1, 60], [-1, 60], [-1, 400], [-1, 400], [-1, 20], [-1, 20]]) {
      const before = await count();
      await mouse.ctrl(true); await sleep(60); await mouse.tap(9); await sleep(hold); await mouse.ctrl(false);
      if (d >= 0) { await sleep(d); await js('active().wv.blur(); active().wv.focus(); 0'); }
      await sleep(900 - Math.max(d, 0)); await mouse.tap(32); await sleep(300);
      const after = await count(); const showing = await js('active().url.replace(/^.*\\//, "")');
      const got = Object.keys(after).filter((n) => after[n] > before[n]).join('+') || 'nobody';
      console.log('R sweep', d < 0 ? 'app only' : `extra blur+focus ${d} ms after Ctrl is released`, `· Ctrl held ${hold} ms · showing ${showing} · Space went to ${got}`);
    }
  } catch (e) { console.log('R ERROR', e && e.stack || e); }
  try { mouse?.close(); } catch { /* gone */ }
  app.exit(0);
});
