// Probe: which pointer events a real (system) mouse drag of a tab delivers to the UI.
//   node scripts/windows.js --run=tests/debug/drag-probe.js
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-probe-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const { osMouse } = require('./os-mouse');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'mousedown', 'mouseup', 'dragstart'];
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  await sleep(4000);
  const js = (c) => w.webContents.executeJavaScript(c);
  await js(`settings.sounds = false; newTab('https://example.com/', false); newTab('https://example.org/', false); 0`); await sleep(1500);
  w.unmaximize(); w.setBounds({ x: 100, y: 100, width: 1000, height: 700 }); w.setAlwaysOnTop(true); w.focus(); await sleep(800);
  await js(`window.__ev = []; for (const t of ${JSON.stringify(EVENTS)}) addEventListener(t, (e) => {
    const l = __ev[__ev.length - 1];
    if (t === 'pointermove' && l && l[0] === t) { l[1]++; l[2] = [e.clientX, e.clientY]; return; }
    __ev.push([t, 1, [e.clientX, e.clientY], String(e.target.className || e.target.tagName).slice(0, 30)]);
  }, true); 0`);
  const b = w.getContentBounds();
  const r = await js(`(() => { const r = $$('#tabs .tab')[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const m = osMouse();
  const a = { x: b.x + r.x, y: b.y + r.y };
  console.log('R from', JSON.stringify(a), 'bounds', JSON.stringify(b));
  await m.move(a.x, a.y); await sleep(200);
  console.log('R cursor after move', JSON.stringify(require('electron').screen.getCursorScreenPoint()));
  await m.drag(a, { x: a.x + 30, y: a.y + 250 });
  await sleep(2000);
  console.log('R events', JSON.stringify(await js('__ev')));
  console.log('R after', await js(`JSON.stringify({ body: document.body.className, at: (() => { const el = document.elementFromPoint(344, 80); return el && el.tagName + '.' + el.className; })(), drag: { on: tabDrag.on, t: !!tabDrag.t }, pressedRule: [...document.styleSheets].some((s) => [...s.cssRules].some((r) => String(r.selectorText).includes('tab-pressed'))) })`));
  console.log('R windows', BrowserWindow.getAllWindows().length, 'tabs', await js('tabs.length'));
  m.close(); app.exit(0);
});
