// Probe: page in fullscreen (F, as YouTube) → Ctrl+T → typing. Where do the keys go, and is anything fullscreen?
//   node scripts/windows.js --run=tests/debug/fullscreen-newtab-probe.js [--url=https://www.youtube.com/watch?v=...]
const os = require('os'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-fsprobe-${process.pid}`);
const PAGE = `<title>fs</title><div id=v style="width:400px;height:200px;background:#333"></div><script>window.keys=[];
addEventListener('keydown',e=>{keys.push(e.key);if(e.key==='f')document.fullscreenElement?document.exitFullscreen():v.requestFullscreen()})</script>`;
const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(PAGE); });
const ready = new Promise((r) => server.listen(0, '127.0.0.1', r));
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const { osMouse } = require('./os-mouse');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const urlArg = (process.argv.find((a) => a.startsWith('--url=')) || '').slice(6);
setTimeout(() => { console.log('R TIMEOUT'); app.exit(1); }, 90000);
app.whenReady().then(async () => {
  let mouse;
  try {
    await ready;
    const url = urlArg || `http://127.0.0.1:${server.address().port}/fs`;
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    const js = (c) => w.webContents.executeJavaScript(c);
    w.unmaximize(); w.setBounds({ x: 60, y: 60, width: 1100, height: 650 }); w.setAlwaysOnTop(true, 'screen-saver'); w.show(); w.focus(); await sleep(500);
    await js(`settings.sounds = false; navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(urlArg ? 8000 : 1500);
    const guest = () => webContents.getAllWebContents().find((c) => c.getType() === 'webview' && c.getURL().startsWith(url.slice(0, 20)));
    const state = async (label) => {
      const f = webContents.getFocusedWebContents();
      const g = guest();
      const out = { win: w.isFullScreen(), focused: f ? (f === w.webContents ? 'ui' : f.getURL().slice(0, 40)) : null,
        ui: await js('(document.activeElement?.tagName || "") + "." + (document.activeElement?.className || "") + " · tabs " + tabs.length + " · active " + (active().url || "").slice(0, 30) + " · input=" + JSON.stringify(document.querySelector("#tabs .tab.active input")?.value)'),
        page: g && await g.executeJavaScript('({ fs: !!document.fullscreenElement, keys: (window.keys || []).join("") })') };
      console.log('R', label, JSON.stringify(out));
    };
    mouse = osMouse();
    const c = w.getContentBounds();
    await mouse.move(c.x + 300, c.y + 250); await mouse.down(); await sleep(60); await mouse.up(); await sleep(400);
    await js('document.activeElement.blur(); active().wv.focus(); 0'); await sleep(300);
    await mouse.tap(0x46); await sleep(1500); // F
    await state('after F');
    await mouse.ctrl(true); await sleep(60); await mouse.tap(0x54); await sleep(60); await mouse.ctrl(false); await sleep(1500);
    await state('after Ctrl+T');
    for (const k of [0x46, 0x41, 0x42]) { await mouse.tap(k); await sleep(150); } // f a b
    await sleep(1200);
    await state('after typing f a b');
  } catch (e) { console.log('R ERROR', e && e.stack || e); }
  try { mouse?.close(); } catch { /* gone */ }
  app.exit(0);
});
