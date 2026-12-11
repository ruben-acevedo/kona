// Probe (AD4): where on another window's top bar a dragged tab is accepted, with the real mouse.
//   node scripts/windows.js --run=tests/debug/tab-drop-probe.js
// The target window has a single tab. For each drop point: was the gap/label shown while hovering,
// and where did the tab end up (target window, a new window, or nowhere).
const os = require('os'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-dropprobe-${process.pid}`);
const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(`<title>${q.url.slice(1)}</title><h1>${q.url}</h1>`); });
const ready = new Promise((r) => server.listen(0, '127.0.0.1', r));
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const { osMouse } = require('./os-mouse');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
setTimeout(() => { console.log('R TIMEOUT'); app.exit(1); }, 320000); // never leave a window behind

app.whenReady().then(async () => {
  let mouse;
  try {
    await ready;
    const base = `http://127.0.0.1:${server.address().port}`;
    let w1; while (!(w1 = wins()[0])) await sleep(50);
    await sleep(3000);
    mouse = osMouse();
    const js = (w, c) => w.webContents.executeJavaScript(c);
    const front = async (w) => { w.setAlwaysOnTop(true, 'screen-saver'); w.moveTop(); w.show(); w.focus(); await sleep(300); };
    const names = (w) => js(w, 'tabs.map((t) => t.url.replace(/^.*\\//, ""))');
    w1.unmaximize(); w1.setBounds({ x: 20, y: 20, width: 1100, height: 500 }); await sleep(400);
    await js(w1, `settings.sounds = false; navigate(active(), '${base}/home'); 0`); await sleep(1000);
    await js(w1, "shortcut('n'); 0");
    let w2; for (let i = 0; i < 60 && !(w2 = wins().find((w) => w !== w1)); i++) await sleep(100);
    await sleep(2000);
    w2.unmaximize(); w2.setBounds({ x: 200, y: 560, width: 1100, height: 440 }); await sleep(500);
    await js(w2, `settings.sounds = false; navigate(active(), '${base}/target'); 0`); await sleep(1000);
    await front(w2); await front(w1);

    const rect = (w, sel) => js(w, `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
    const scr = (w, p) => { const c = w.getContentBounds(); return { x: c.x + p.x, y: c.y + p.y }; };
    const bar = await rect(w2, '#toolbar'), strip = await rect(w2, '#tabs'), tab = await rect(w2, '#tabs .tab');
    const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    console.log('R layout', JSON.stringify({ bar, strip, tab, bounds: w2.getBounds(), content: w2.getContentBounds() }));
    // focus trace: does anything take the keyboard window away from window 1 during a drag
    const T0 = Date.now(); const trace = [];
    const mark = (m) => trace.push(`${Date.now() - T0}:${m}`);
    w1.on('blur', () => mark('w1-blur')); w1.on('focus', () => mark('w1-focus')); w2.on('focus', () => mark('w2-focus'));
    app.on('browser-window-created', (_e, w) => { mark('created'); w.on('show', () => mark('label-show')); w.on('focus', () => mark('new-focus')); });
    const drops = {
      'on the tab (middle)': mid(tab),
      'on the tab (left edge)': { x: tab.x + 5, y: tab.y + tab.h / 2 },
      'empty strip, right of the tab': { x: (tab.x + tab.w + strip.x + strip.w) / 2, y: tab.y + tab.h / 2 },
      'empty strip, left of the tab': { x: (strip.x + tab.x) / 2, y: tab.y + tab.h / 2 },
      'back button': mid(await rect(w2, '#back')),
      'new tab button': mid(await rect(w2, '#btn-new')),
      'window controls': mid(await rect(w2, '#winctl')),
      'bottom edge of the bar': { x: tab.x + tab.w / 2, y: bar.h - 2 },
      'page, 20px under the bar': { x: tab.x + tab.w / 2, y: bar.h + 20 },
      'desktop, beside both windows': { x: 1200, y: -260 }, // screen (1400, 300): outside window 1 (20..1120) and window 2 (200..1300 from y 560)
    };
    // where the drag starts in window 1: [label, setup, selector]
    const grabs = [
      ['inactive tab', '', (id) => `#tabs .tab[data-id="${id}"] .title`],
      ['active tab (its address)', 'activate(ID); 0', (id) => `#tabs .tab[data-id="${id}"] input`],
      ['active tab, address in edit (all selected)', 'activate(ID); setTimeout(focusAddress, 700); 0', (id) => `#tabs .tab[data-id="${id}"] input`],
      ['active tab, address in edit (all selected), pressed on the text', 'activate(ID); setTimeout(focusAddress, 700); 0', (id) => `#tabs .tab[data-id="${id}"] input`, 25],
    ];
    let n = 0;
    for (const [grab, setup, selOf, fx] of (process.env.KONA_PROBE_SHORT ? [grabs[0], grabs[0], grabs[1]] : grabs)) {
      for (const [where, p] of Object.entries(drops)) {
        if (grab !== 'inactive tab' && !/middle|right of|back button|page/.test(where)) continue;
        // target back to a single tab; source with a fresh tab to carry
        await js(w2, 'tabs.slice(1).forEach((t) => closeTab(t.id, { force: true })); 0');
        const name = `d${++n}`;
        await js(w1, `(() => { const keep = active().id; newTab('${base}/${name}', false); activate(keep); })(); 0`); await sleep(900);
        const id = await js(w1, `tabs.find((t) => t.url.endsWith('/${name}')).id`);
        if (setup) { await js(w1, setup.replace('ID', id)); await sleep(300); await js(w1, 'document.activeElement?.blur(); 0'); await sleep(900); }
        await front(w1);
        const gr = await rect(w1, selOf(id)); const from = scr(w1, { x: fx ? gr.x + fx : gr.x + gr.w / 2, y: gr.y + gr.h / 2 });
        const to = scr(w2, p);
        const before = await names(w2);
        trace.length = 0; mark('down');
        await js(w1, "window.__pe = []; if (!window.__peOn) { window.__peOn = 1; for (const k of ['pointerdown','pointerup','pointercancel','lostpointercapture','dragstart','mousedown']) addEventListener(k, (e) => __pe.push(k + ':' + String(e.target.className || e.target.tagName).slice(0, 18)), true); } 0".replace(/^/, ''));
        await mouse.move(from.x, from.y); await sleep(80); await mouse.down(); await sleep(150);
        for (let i = 1; i <= 30; i++) { await mouse.move(from.x + (to.x - from.x) * i / 30, from.y + (to.y - from.y) * i / 30); await sleep(20); }
        await sleep(250);
        const hint = await js(w2, "!!document.querySelector('#tabs .drop-gap, #tabs .drop-gap-end') && !!document.querySelector('#tab-ghost-in')");
        const ghost = await js(w1, "JSON.stringify({ g: !!document.querySelector('#tab-ghost'), on: tabDrag.on, out: tabDrag.out, t: !!tabDrag.t, body: document.body.className, n: tabs.length, focus: document.hasFocus(), act: active().url.replace(/^.*\\//, ''), editing: !!document.querySelector('.tab.editing') })");
        // the label window that follows the cursor between windows (hidden over a window that draws its own label)
        const lw = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('index.html'));
        const cur = require('electron').screen.getCursorScreenPoint();
        const label = !lw ? 'none' : !lw.isVisible() ? 'hidden' : `visible at ${lw.getBounds().x - cur.x},${lw.getBounds().y - cur.y} from the cursor`;
        if (!hint && to.y < w2.getBounds().y + 52 && to.y >= w2.getBounds().y) console.log('R state', JSON.stringify({ cur, all: BrowserWindow.getAllWindows().map((w) => ({ id: w.id, url: w.webContents.getURL().slice(-22), b: w.getBounds(), min: w.isMinimized(), vis: w.isVisible(), foc: w.isFocused() })) }));
        mark('up');
        await mouse.up(); await sleep(1500);
        const after = await names(w2);
        const extra = wins().filter((w) => w !== w1 && w !== w2);
        const left = !(await names(w1)).includes(name);
        const result = after.includes(name) ? `ATTACHED at ${after.indexOf(name)} of ${after.length}${after.length === before.length ? ' (REPLACED a tab)' : ''}`
          : extra.length ? 'NEW WINDOW' : left ? 'LOST' : 'stayed in source';
        console.log('R trace', trace.join(' '), '· w1 events', JSON.stringify(await js(w1, 'window.__pe || []')));
        console.log('R', `[${grab}] → ${where}:`, result, `· hint=${hint} label=${label} left=${BrowserWindow.getAllWindows().filter((w) => !w.webContents.getURL().includes('index.html')).length} ghost=${ghost}`);
        for (const w of extra) w.close();
        if (!left) await js(w1, `closeTab(${id}, { force: true }); 0`);
        await sleep(600);
      }
    }
    // how tall is the accepted zone against the bar when the target is maximized
    w2.maximize(); await sleep(800);
    console.log('R maximized', JSON.stringify({ bounds: w2.getBounds(), content: w2.getContentBounds(), bar: await rect(w2, '#toolbar') }));
  } catch (e) { console.log('R ERROR', e && e.stack || e); }
  try { mouse?.close(); } catch { /* gone */ }
  app.exit(0);
});
