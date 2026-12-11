// Probe (AD4, user's report): a maximized window with 10 tabs; drag one out (new window), then drag another
// from the big window onto the new window's bar. Real mouse, no always-on-top tricks.
//   node scripts/windows.js --run=tests/debug/tab-redrop-probe.js
const os = require('os'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-redrop-${process.pid}`);
const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(`<title>${q.url.slice(1)}</title><h1>${q.url}</h1>`); });
const ready = new Promise((r) => server.listen(0, '127.0.0.1', r));
require('../../main/main.js');
const { app, BrowserWindow, screen, desktopCapturer } = require('electron');
const { osMouse } = require('./os-mouse');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
setTimeout(() => { console.log('R TIMEOUT'); app.exit(1); }, 120000);
app.whenReady().then(async () => {
  let mouse;
  try {
    await ready;
    const base = `http://127.0.0.1:${server.address().port}`;
    let w1; while (!(w1 = wins()[0])) await sleep(50);
    await sleep(3000);
    mouse = osMouse();
    const shot = async (name) => { const d = screen.getPrimaryDisplay(); const [src] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: d.size.width, height: d.size.height } }); require('fs').writeFileSync(path.join(os.tmpdir(), name), src.thumbnail.toPNG()); };
    const js = (w, c) => w.webContents.executeJavaScript(c);
    const names = (w) => js(w, 'tabs.map((t) => t.url.replace(/^.*\\//, ""))');
    w1.maximize(); w1.setAlwaysOnTop(true, 'screen-saver'); w1.show(); w1.focus(); await sleep(800); w1.setAlwaysOnTop(false);
    await js(w1, `settings.sounds = false; navigate(active(), '${base}/t0'); for (let i = 1; i < 10; i++) newTab('${base}/t' + i, false); activate(tabs[0].id); 0`); await sleep(3000);
    const tabAt = async (w, name) => { const r = await js(w, `(() => { const t = tabs.find((t) => t.url.endsWith('/${name}')); const r = document.querySelector('#tabs .tab[data-id="' + t.id + '"] .title, #tabs .tab[data-id="' + t.id + '"] input').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); const c = w.getContentBounds(); return { x: c.x + r.x, y: c.y + r.y }; };
    const drag = async (from, to) => {
      await mouse.move(from.x, from.y); await sleep(100); await mouse.down(); await sleep(150);
      for (let i = 1; i <= 30; i++) { await mouse.move(from.x + (to.x - from.x) * i / 30, from.y + (to.y - from.y) * i / 30); await sleep(20); }
      await sleep(300);
    };
    // 1) t5 out to the middle of the screen → new window
    const wa = screen.getPrimaryDisplay().workArea;
    await drag(await tabAt(w1, 't5'), { x: wa.x + wa.width * 0.35, y: wa.y + wa.height * 0.2 });
    await mouse.up(); await sleep(2500);
    const w2 = wins().find((w) => w !== w1);
    console.log('R step1', JSON.stringify({ w2: !!w2, w1: await names(w1), w2tabs: w2 && await names(w2), w2b: w2?.getBounds(), focused: BrowserWindow.getFocusedWindow() === w2 ? 'w2' : 'other' }));
    if (!w2) throw new Error('no new window');
    // 2) t7 from the big window onto the new window's bar (right of its tab)
    const c2 = w2.getContentBounds();
    const r2 = await js(w2, `(() => { const r = document.querySelector('#tabs').getBoundingClientRect(); const t = document.querySelector('#tabs .tab').getBoundingClientRect(); return { x: (t.right + r.right) / 2, y: t.y + t.height / 2 }; })()`);
    const to = { x: c2.x + r2.x, y: c2.y + r2.y };
    { // baseline: a plain click that activates the big window (no drag): does the main process stall the same?
      w2.focus(); await sleep(800);
      let l = Date.now(), g = 0; const iv = setInterval(() => { const n = Date.now(); g = Math.max(g, n - l); l = n; }, 2);
      const p0 = await tabAt(w1, 't9'); await mouse.move(p0.x, p0.y + 200); await sleep(100); await mouse.down(); await sleep(60); await mouse.up(); await sleep(600);
      clearInterval(iv); console.log('R baseline click on the big window: main max stall', g, 'ms');
      w2.focus(); await sleep(800); }
    const from = await tabAt(w1, 't7');
    console.log('R step2 from/to', JSON.stringify({ from, to }));
    await js(w1, "window.__pe = []; for (const k of ['pointerdown','pointerup','pointercancel','lostpointercapture','dragstart']) addEventListener(k, (e) => __pe.push(k), true); 0");
    const moves = []; const origSet = BrowserWindow.prototype.setBounds;
    const cost = { set: [], top: [], show: [] }; const origTop = BrowserWindow.prototype.setAlwaysOnTop, origShow = BrowserWindow.prototype.showInactive;
    BrowserWindow.prototype.setBounds = function (...a) { const t = performance.now(); const r = origSet.apply(this, a); if (!this.webContents.getURL().includes('index.html')) { moves.push(Date.now()); cost.set.push(+(performance.now() - t).toFixed(1)); } return r; };
    BrowserWindow.prototype.setAlwaysOnTop = function (...a) { const t = performance.now(); const r = origTop.apply(this, a); cost.top.push(+(performance.now() - t).toFixed(1)); return r; };
    BrowserWindow.prototype.showInactive = function (...a) { const t = performance.now(); const r = origShow.apply(this, a); cost.show.push(+(performance.now() - t).toFixed(1)); return r; };
    const stalls = [];
    const origGS = desktopCapturer.getSources; desktopCapturer.getSources = function (...a) { const t = Date.now(); stalls.push(`getSources called ${t - tDrag}ms`); return origGS.apply(this, a).then((r) => { stalls.push(`getSources done ${Date.now() - tDrag}ms`); return r; }); };
    app.once('browser-window-created', () => stalls.push(`label created ${Date.now() - tDrag}ms`));
    const tDrag = Date.now();
    let last = Date.now(), maxGap = 0; const lag = setInterval(() => { const n = Date.now(); if (n - last > 30) stalls.push(`${n - tDrag}ms:${n - last}`); maxGap = Math.max(maxGap, n - last); last = n; }, 2);
    await js(w1, "window.__f = []; (function f(t) { __f.push(t); if (__f.length < 2000) requestAnimationFrame(f); })(performance.now()); 0");
    await js(w2, "window.__f = []; (function f(t) { __f.push(t); if (__f.length < 2000) requestAnimationFrame(f); })(performance.now()); 0");
    await mouse.move(from.x, from.y); await sleep(100); await mouse.down(); await sleep(150);
    // out of the bar, across the big window's page, then onto the small one's bar: 8 ms steps (a quick hand)
    const mid = { x: from.x - 400, y: from.y + 500 };
    for (let i = 1; i <= 60; i++) { await mouse.move(from.x + (mid.x - from.x) * i / 60, from.y + (mid.y - from.y) * i / 60); await sleep(8); }
    for (let i = 1; i <= 60; i++) { await mouse.move(mid.x + (to.x - mid.x) * i / 60, mid.y + (to.y - mid.y) * i / 60); await sleep(8); }
    await sleep(300);
    clearInterval(lag); BrowserWindow.prototype.setBounds = origSet; BrowserWindow.prototype.setAlwaysOnTop = origTop; BrowserWindow.prototype.showInactive = origShow; desktopCapturer.getSources = origGS;
    console.log('R costs', JSON.stringify({ set: cost.set.slice(0, 12), top: cost.top, show: cost.show, stalls }));
    const gaps = moves.slice(1).map((t, i) => t - moves[i]); gaps.sort((x, y) => x - y);
    const fr = await js(w2, `(() => { const d = __f.slice(1).map((t, i) => t - __f[i]); d.sort((a, b) => a - b); return { n: d.length, p50: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), max: +d.at(-1).toFixed(1) }; })()`);
    const fr1 = await js(w1, `(() => { const d = __f.slice(1).map((t, i) => t - __f[i]); d.sort((a, b) => a - b); return { n: d.length, p50: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), max: +d.at(-1).toFixed(1), over20: d.filter((x) => x > 20).length }; })()`);
    console.log('R source frames', JSON.stringify(fr1));
    console.log('R perf', JSON.stringify({ labelMoves: moves.length, labelGapP50: gaps[gaps.length >> 1], labelGapP95: gaps[Math.floor(gaps.length * 0.95)], firstLabelMoveAfter: moves[0] - tDrag, mainMaxStall: maxGap, targetFrames: fr }));
    const shot2 = async (name) => { const d = screen.getPrimaryDisplay(); const [src] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: d.size.width, height: d.size.height } }); require('fs').writeFileSync(path.join(os.tmpdir(), name), src.thumbnail.toPNG()); };
    await shot2('redrop-mid.png');
    const hint = await js(w2, "!!document.querySelector('#tabs .drop-gap, #tabs .drop-gap-end')");
    const focusedMid = BrowserWindow.getFocusedWindow() === w1 ? 'w1' : BrowserWindow.getFocusedWindow() === w2 ? 'w2' : 'other';
    await mouse.up(); await sleep(2000);
    console.log('R step2', JSON.stringify({ hint, focusedMid, w1: await names(w1), w2: await names(w2), wins: wins().length, w1ev: await js(w1, '__pe') }));
    // 3) t8: press, leave the bar, Alt+Tab while holding (the user's old workaround): the drag is called off, the tab stays
    { const from3 = await tabAt(w1, 't8'); const c3 = w2.getContentBounds();
      const r3 = await js(w2, `(() => { const r = document.querySelector('#tabs').getBoundingClientRect(); const t = document.querySelector('#tabs .tab:last-child').getBoundingClientRect(); return { x: (t.right + r.right) / 2, y: t.y + t.height / 2 }; })()`);
      const to3 = { x: c3.x + r3.x, y: c3.y + r3.y };
      await js(w2, "window.__pe = []; for (const k of ['pointerdown','pointerup','mouseup','pointermove','mousemove']) addEventListener(k, (e) => { if (__pe.at(-1) !== k) __pe.push(k); }, true); 0");
      await mouse.move(from3.x, from3.y); await sleep(100); await mouse.down(); await sleep(150);
      for (let i = 1; i <= 10; i++) { await mouse.move(from3.x, from3.y + 30 * i); await sleep(20); }
      await mouse.key(18, true); await sleep(50); await mouse.tap(9); await sleep(50); await mouse.key(18, false); await sleep(600);
      const fw = BrowserWindow.getFocusedWindow(); console.log('R after alt+tab focused', fw === w1 ? 'w1' : fw === w2 ? 'w2' : String(fw && fw.getTitle()), '· still dragging', await js(w1, '!!tabDrag.t'), '· label windows', BrowserWindow.getAllWindows().filter((x) => !x.webContents.getURL().includes('index.html')).length);
      for (let i = 1; i <= 20; i++) { await mouse.move(from3.x + (to3.x - from3.x) * i / 20, from3.y + 300 + (to3.y - from3.y - 300) * i / 20); await sleep(20); }
      await sleep(300); await mouse.up(); await sleep(2000);
      console.log('R step3 (alt+tab)', JSON.stringify({ w2ev: await js(w2, '__pe'), w1: await names(w1), w2: await names(w2), wins: wins().length })); }
  } catch (e) { console.log('R ERROR', e && e.stack || e); }
  try { mouse?.close(); } catch { /* gone */ }
  app.exit(0);
});
