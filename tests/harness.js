'use strict';
// Kona's test suite: performance, visuals and bugs. Drives the real app with real clicks and
// keys (sendInputEvent). Run with `npm test` (see scripts/test.js).
const T0 = Date.now();
const path = require('path');
const fs = require('fs');

const OUT = process.env.KONA_TEST_OUT || path.join(__dirname, 'output');
const PASS = process.env.KONA_TEST_PASS || 'cold'; // cold = new profile; warm = reused profile
const NET = process.env.KONA_TEST_NET === '1';
const UPDATE_BASELINE = process.env.KONA_TEST_UPDATE_BASELINE === '1';
// --only=a,b runs only those suites (a test focused on one feature)
const ONLY = (process.env.KONA_TEST_ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);
const want = (name) => !ONLY.length || ONLY.includes(name);
require('./suites').checkOnly(ONLY.join(',')); // a wrong name (e.g. --only=perfil) doesn't pass silently
process.env.KONA_USER_DATA = process.env.KONA_TEST_PROFILE || path.join(OUT, 'profile');

const { app, webContents, screen, session, nativeTheme } = require('electron');
// In tests, the window keeps painting even if another window covers it (on Windows Chromium
// pauses covered windows, which would freeze frames and focus in the middle of a measurement)
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
const startServer = require('./fixtures/server');
require('../main/main.js');

const SCREENS = path.join(OUT, 'screens');
const SETTINGS_URL = 'kona://settings';
const BASELINE = path.join(__dirname, 'baseline', process.platform); // fonts and smoothing differ per system
fs.mkdirSync(SCREENS, { recursive: true });

const results = [];
const consoleErrors = [];
const crashes = [];
const timings = {};
let win; let wc; let base; let HZ = 60; let BUDGET = 1000 / 60; let bootFrames = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 10000, every = 50) {
  const t = Date.now();
  while (Date.now() - t < timeout) {
    try { if (await fn()) return true; } catch { /* try again */ }
    await sleep(every);
  }
  return false;
}
const js = (code) => wc.executeJavaScript(code, true);

function record(suite, name, status, detail = '', metrics = null) {
  results.push({ pass: PASS, suite, name, status, detail, metrics });
  const mark = { PASS: '✓', WARN: '!', FAIL: '✗', INFO: '·' }[status];
  console.log(`${mark} [${PASS}/${suite}] ${name}${detail ? ' — ' + detail : ''}`);
}

/* ───────────── Frame measurement ───────────── */
const MEASURE_SRC = `(ms) => new Promise((res) => {
  const f = []; const loaf = []; let last = performance.now(); const t0 = last;
  let po; try {
    po = new PerformanceObserver((l) => l.getEntries().forEach((e) => {
      const script = (e.scripts || []).reduce((a, s) => a + s.duration, 0);
      loaf.push({ d: Math.round(e.duration), script: Math.round(script),
        render: Math.round(e.renderStart ? e.startTime + e.duration - e.renderStart : 0),
        fn: (e.scripts || []).map((s) => s.sourceFunctionName || s.invoker).filter(Boolean).slice(0, 2).join(',') });
    }));
    po.observe({ type: 'long-animation-frame' });
  } catch {}
  const tick = (t) => { f.push(t - last); last = t; if (t - t0 < ms) requestAnimationFrame(tick); else { po && po.disconnect(); res({ f: f.slice(1), loaf }); } };
  requestAnimationFrame(tick);
})`;

function stats(m) {
  const frames = Array.isArray(m) ? m : m?.f;
  const loaf = Array.isArray(m) ? [] : m?.loaf || [];
  if (!frames?.length) return { fps: 0, p95: 0, max: 0, jank: 0, n: 0 };
  const s = [...frames].sort((a, b) => a - b);
  const total = frames.reduce((a, b) => a + b, 0);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return {
    fps: Math.round(frames.length / (total / 1000)),
    p95: +q(0.95).toFixed(1),
    max: +s[s.length - 1].toFixed(1),
    jank: frames.filter((x) => x > BUDGET * 1.5).length, // frames that missed vsync
    n: frames.length,
    // Long main-thread frames: how much was script and how much was style/layout/paint
    causes: loaf.filter((l) => l.d > 30).slice(0, 3).map((l) => `${l.d}ms (script ${l.script}${l.fn ? ' ' + l.fn : ''}, render ${l.render})`),
  };
}
function grade(st, stress = false) {
  if (stress) return st.fps >= HZ * 0.92 && st.max <= BUDGET * 2.1 ? 'PASS' : st.fps >= HZ * 0.8 ? 'WARN' : 'FAIL';
  if (st.jank === 0) return 'PASS';
  if (st.jank <= 2 && st.max <= BUDGET * 4) return 'WARN';
  return 'FAIL';
}
const fmt = (st) => `${st.fps} fps · p95 ${st.p95} ms · worst ${st.max} ms · ${st.jank} dropped frame(s)`
  + (st.jank && st.causes?.length ? ` · main thread: ${st.causes.join('; ')}` : st.jank ? ' · main thread free (cost on the GPU/compositor)' : '');

/** Measures the UI's (or a page's) frames while running the action. */
async function perf(suite, name, action, { ms = 900, target = wc, stress = false } = {}) {
  const pending = target.executeJavaScript(`(${MEASURE_SRC})(${ms})`, true);
  await sleep(40);
  await action();
  const st = stats(await pending);
  record(suite, name + (stress ? ' [stress]' : ''), grade(st, stress), fmt(st), st);
  return st;
}

/* ───────────── Entrada real ───────────── */
function key(keyCode, modifiers = [], target = wc) {
  if (keyCode === 'Return') {
    target.sendInputEvent({ type: 'keyDown', keyCode: 'Enter', modifiers });
    target.sendInputEvent({ type: 'char', keyCode: '\r', modifiers });
    target.sendInputEvent({ type: 'keyUp', keyCode: 'Enter', modifiers });
    return;
  }
  target.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
  target.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
}
async function center(sel, index = 0) {
  return js(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${index}]; if (!el) return null;
    const r = el.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
}
async function click(sel, index = 0) {
  const p = await center(sel, index);
  if (!p) throw new Error(`element not found: ${sel}`);
  const [x, y] = p;
  wc.sendInputEvent({ type: 'mouseMove', x, y });
  wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
}
// insertText is asynchronous: an Enter sent right after it can arrive before the text (1 in ~20 runs)
async function typeEnter(text) {
  wc.insertText(text);
  await until(() => js(`document.activeElement?.value?.includes(${JSON.stringify(text)})`), 2000);
  key('Return');
}
async function hover(sel, index = 0) {
  const [x, y] = await center(sel, index);
  wc.sendInputEvent({ type: 'mouseMove', x, y });
}
function wheel(target, x, y, dy) {
  target.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, wheelTicksY: dy / 100, canScroll: true });
}
async function scrollFor(target, x, y, ms, dy = -100) {
  const end = Date.now() + ms;
  while (Date.now() < end) { wheel(target, x, y, dy); await sleep(16); }
}

/* ───────────── Helpers inside the UI ───────────── */
const HELPERS = `window.__kt = {
  visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
    return this.opacity(el) > 0.05 && getComputedStyle(el).visibility !== 'hidden';
  },
  opacity(el) { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; },
  hit(sel) {
    return [...document.querySelectorAll(sel)].filter((el) => this.visible(el) && !el.disabled).map((el) => {
      const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { sel, ok: !!t && (t === el || el.contains(t)), got: t ? (t.id || String(t.className) || t.tagName) : null };
    });
  },
  textBoxes(sels) {
    const out = [];
    for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
      if (!this.visible(el) || !el.textContent.trim()) continue;
      const br = el.getBoundingClientRect(); const top = document.elementFromPoint(br.x + br.width / 2, br.y + br.height / 2);
      if (!top || !(top === el || el.contains(top) || top.contains(el))) continue; // covered by another layer
      const range = document.createRange(); range.selectNodeContents(el);
      const r = range.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
      const cs = getComputedStyle(el);
      const ctx = this._ctx || (this._ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }));
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = cs.color; ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data; const c = [d[0], d[1], d[2], d[3] / 255];
      out.push({ sel, text: el.textContent.trim().slice(0, 40), rect: [r.x, r.y, r.width, r.height],
        color: [c[0], c[1], c[2], c[3] ?? 1], opacity: this.opacity(el), size: parseFloat(cs.fontSize), weight: +cs.fontWeight });
    }
    return out;
  },
  toolbarLayout() {
    const tb = document.getElementById('toolbar');
    const kids = [...tb.children].map((el) => ({ id: el.id || el.className, r: el.getBoundingClientRect() }));
    const overlaps = []; const outside = [];
    for (let i = 0; i < kids.length; i++) {
      if (kids[i].r.right > innerWidth + 0.5 || kids[i].r.left < -0.5) outside.push(kids[i].id);
      if (i && kids[i].r.left < kids[i - 1].r.right - 0.5) overlaps.push(kids[i - 1].id + ' × ' + kids[i].id);
    }
    const strip = document.getElementById('tabs').getBoundingClientRect();
    const tabs = [...document.querySelectorAll('#tabs .tab:not(.leaving)')];
    const hiddenTabs = tabs.filter((t) => { const r = t.getBoundingClientRect(); return r.right > strip.right + 1 || r.left < strip.left - 1; }).length;
    const act = document.querySelector('#tabs .tab.active');
    const st = document.getElementById('tabs');
    const scrollable = st.scrollWidth > st.clientWidth + 1 && getComputedStyle(st).overflowX !== 'visible';
    return { overlaps, outside, hiddenTabs, scrollable, tabs: tabs.length, activeWidth: act ? Math.round(act.getBoundingClientRect().width) : 0,
             activeVisible: act ? (() => { const r = act.getBoundingClientRect(); return r.left >= strip.left - 1 && r.right <= strip.right + 1; })() : false };
  },
};
document.title; 0`;

const injectHelpers = () => js(HELPERS);

async function guestOf(tabIndexExpr = 'tabs.indexOf(active())') {
  const id = await js(`(() => { const t = tabs[${tabIndexExpr}]; return t && t.wv ? t.wv.getWebContentsId() : null; })()`);
  return id ? webContents.fromId(id) : null;
}
async function openUrlInActiveTab(url) {
  await click('#tabs .tab.active input');
  await sleep(120);
  const before = await js(`({ focus: document.activeElement.tagName + '.' + (document.activeElement.closest('.tab')?.className || document.activeElement.className), active: active().url })`);
  wc.insertText(url);
  await sleep(50);
  const typed = await js('document.activeElement.value');
  key('Return');
  const ok = await until(() => js(`!active().loading && active().url.startsWith(${JSON.stringify(url)})`), 15000);
  openUrlInActiveTab.debug = { ...before, typed, after: await js('active().url') };
  return ok;
}
async function resetUI() {
  await js(`document.activeElement?.blur(); while (closeProfileLayers()); closeOverview(); toggleCustomize(false); closeSheet('#ext-sheet'); closeSheet('#confirm-sheet');
    if (document.body.classList.contains('sidebar-open')) toggleSidebar(); 0`);
  await sleep(450);
}
async function goStart() {
  // clean state: text left typed in a tab by a previous check is not carried over
  await js(`(() => { tabs.forEach((x) => { x.draft = null; }); const t = tabs.find((x) => x.url === START); if (t) activate(t.id); else newTab(START, false); })(); 0`);
  await sleep(500);
}
async function memoryMB() {
  return Math.round(app.getAppMetrics().reduce((a, m) => a + (m.memory?.workingSetSize || 0), 0) / 1024);
}

/* ───────────── Visual: capture, contrast and comparison ───────────── */
function lum([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

async function shot(name) {
  const img = await wc.capturePage();
  fs.writeFileSync(path.join(SCREENS, `${PASS}-${name}.png`), img.toPNG());
  return img;
}

/** Real contrast: text color against the median of the background pixels captured behind it. */
async function contrast(suite, label, selectors, img) {
  const boxes = await js(`__kt.textBoxes(${JSON.stringify(selectors)})`);
  const size = img.getSize();
  const scale = size.width / (await js('innerWidth'));
  const bmp = img.toBitmap(); // BGRA
  const worst = {};
  for (const b of boxes) {
    const [x, y, w, h] = b.rect.map((v) => Math.round(v * scale));
    const px = [[], [], []];
    for (let yy = Math.max(0, y); yy < Math.min(size.height, y + h); yy += 1)
      for (let xx = Math.max(0, x); xx < Math.min(size.width, x + w); xx += 1) {
        const i = (yy * size.width + xx) * 4;
        px[0].push(bmp[i + 2]); px[1].push(bmp[i + 1]); px[2].push(bmp[i]);
      }
    if (!px[0].length) continue;
    const med = px.map((ch) => ch.sort((p, q) => p - q)[ch.length >> 1]);
    const a = b.color[3] * b.opacity;
    const fg = b.color.slice(0, 3).map((c, i) => c * a + med[i] * (1 - a));
    const r = ratio(fg, med);
    const need = b.size >= 18 || (b.size >= 14 && b.weight >= 600) ? 3 : 4.5;
    if (!worst[b.sel] || r / need < worst[b.sel].r / worst[b.sel].need) worst[b.sel] = { r, need, text: b.text };
  }
  for (const [sel, w] of Object.entries(worst)) {
    const st = w.r >= w.need ? 'PASS' : w.r >= 3 ? 'WARN' : 'FAIL';
    record(suite, `contrast ${label}: ${sel}`, st, `${w.r.toFixed(2)}:1 (minimum ${w.need}:1) “${w.text}”`);
  }
}

async function compareBaseline(suite, name, img) {
  const file = path.join(BASELINE, `${name}.png`);
  if (UPDATE_BASELINE || !fs.existsSync(file)) {
    fs.mkdirSync(BASELINE, { recursive: true });
    fs.writeFileSync(file, img.toPNG());
    record(suite, `visual reference: ${name}`, 'INFO', 'reference capture created');
    return;
  }
  const { nativeImage } = require('electron');
  const ref = nativeImage.createFromPath(file);
  const a = img.toBitmap(); const b = ref.toBitmap();
  const sa = img.getSize(); const sb = ref.getSize();
  if (sa.width !== sb.width || sa.height !== sb.height) {
    record(suite, `visual reference: ${name}`, 'WARN', `size changed (${sb.width}×${sb.height} → ${sa.width}×${sa.height})`);
    return;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 4)
    if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 32) diff++;
  const pct = (diff / (a.length / 4)) * 100;
  fs.writeFileSync(path.join(SCREENS, `${PASS}-${name}.png`), img.toPNG());
  record(suite, `visual reference: ${name}`, pct < 0.5 ? 'PASS' : pct < 3 ? 'WARN' : 'FAIL', `${pct.toFixed(2)}% of pixels differ`);
}

/* ───────────── Suites ───────────── */
async function suiteBoot() {
  const S = 'startup';
  const g = timings.ready < 1500 ? 'PASS' : timings.ready < 3000 ? 'WARN' : 'FAIL';
  record(S, 'time until the UI appears', g, `window ${timings.readyToShow} ms · ready ${timings.ready} ms (since the process started)`);
  if (bootFrames) { const st = stats(bootFrames); record(S, 'opening animation', grade(st), fmt(st), st); }
}

const PANELS = {
  sidebar: { open: () => key('L', ['control', 'shift']), close: () => key('L', ['control', 'shift']) },
  customize: { open: () => click('#btn-customize'), close: () => key('Escape') },
  overview: { open: () => click('#btn-overview'), close: () => key('Escape') },
  'new tab': { open: () => key('T', ['control']), close: () => key('W', ['control']) },
  extensions: { open: () => js('openExtensions(); 0'), close: () => key('Escape') },
  suggestions: { open: async () => { await click('#tabs .tab.active input'); await sleep(30); wc.insertText('kona'); }, close: () => js('document.activeElement.blur(); 0') },
  'profiles menu': { open: () => js('toggleSidebar(); toggleProfilePop(true); 0'), close: () => js('toggleProfilePop(false); toggleSidebar(); 0') },
};

async function suiteFirstOpens() {
  const S = PASS === 'cold' ? 'first openings (new profile)' : 'first openings (right after startup)';
  if (PASS === 'cold') {
    await until(() => js(`!document.body.classList.contains('warming') && !document.getElementById('warm')`), 8000);
    await sleep(1200);
  } else {
    await sleep(400);
  }
  for (const [name, p] of Object.entries(PANELS)) {
    await perf(S, `1st time: ${name}`, p.open);
    await sleep(250); await p.close(); await sleep(550);
  }
  if (PASS !== 'cold') return;
  const S2 = 'repeated openings';
  for (const [name, p] of Object.entries(PANELS)) {
    await perf(S2, `2nd time: ${name}`, p.open);
    await sleep(250); await p.close(); await sleep(550);
  }
  await click('#btn-customize'); await sleep(500);
  await perf(S2, 'switch theme (dark → light)', () => click('#seg-theme [data-theme="light"]'));
  await perf(S2, 'switch theme (light → dark)', () => click('#seg-theme [data-theme="dark"]'));
  await perf(S2, 'switch background (fade)', () => click('.wp-swatch[data-wp="oceano"]'));
  await sleep(300);
  await click('.wp-swatch[data-wp="aurora"]');
  await resetUI();
}

async function suitePages() {
  const S = 'pages';
  await goStart();
  const t0 = Date.now();
  const ok = await openUrlInActiveTab(`${base}/text`);
  record('bugs', 'type an address and open the page', ok ? 'PASS' : 'FAIL', ok ? `loaded in ${Date.now() - t0} ms` : `didn't load ${JSON.stringify(openUrlInActiveTab.debug)}`);
  if (!ok) return;
  await sleep(500);
  const guest = await guestOf();

  // Layout: the page starts below the bar; the site's sticky header stays visible and clickable
  const tbBottom = await js(`document.getElementById('toolbar').getBoundingClientRect().bottom`);
  const wvTop = await js(`active().wv.getBoundingClientRect().top`);
  record('bugs', 'page starts right below the bar', Math.abs(tbBottom - wvTop) < 1 ? 'PASS' : 'FAIL', `bar ends at ${tbBottom}px, page starts at ${wvTop}px`);
  await guest.executeJavaScript('window.scrollTo(0, 900); 0');
  await sleep(200);
  const sticky = await guest.executeJavaScript(`(() => { const h = document.getElementById('sticky').getBoundingClientRect();
    const t = document.elementFromPoint(30, 20); return { top: h.top, hit: t && t.id === 'sticky' }; })()`);
  record('bugs', 'site’s “sticky” header visible and clickable', sticky.top === 0 && sticky.hit ? 'PASS' : 'FAIL', `top ${sticky.top}px, click hits: ${sticky.hit}`);
  await guest.executeJavaScript('window.scrollTo(0, 0); 0');

  const tbFilter = await js(`getComputedStyle(document.getElementById('toolbar'), '::before').backdropFilter`);
  record('visual', 'solid bar without blur on site tabs', tbFilter === 'none' ? 'PASS' : 'FAIL', `backdrop-filter: ${tbFilter}`);

  // Text scrolling: page and UI frames at the same time
  const scrollPerf = async (label, g) => {
    await g.executeJavaScript('window.scrollTo(0, 0); 0');
    await sleep(300);
    const pg = g.executeJavaScript(`(${MEASURE_SRC})(1300)`, true);
    const ui = js(`(${MEASURE_SRC})(1300)`);
    await sleep(40);
    await scrollFor(g, 500, 400, 1100, -120);
    const [fp, fu] = [stats(await pg), stats(await ui)];
    const y = await g.executeJavaScript('scrollY');
    record(S, `${label}: page frames`, y > 200 ? grade(fp) : 'FAIL', `${fmt(fp)} · scrolled ${Math.round(y)}px`, fp);
    record(S, `${label}: UI frames`, grade(fu), fmt(fu), fu);
  };
  await scrollPerf('scroll a long article', guest);

  // Heavy page in a new tab
  await js(`newTab(${JSON.stringify(base + '/heavy')}, false); 0`);
  await until(() => js(`!active().loading && active().url.includes('/heavy')`), 15000);
  await sleep(800);
  await scrollPerf('scroll a heavy page (animations + 360 cards)', await guestOf());

  // Switching tabs: article ↔ heavy ↔ new tab
  for (let i = 1; i <= 3; i++) await perf(S, `switch tab with Ctrl+Tab (${i}/3)`, () => key('Tab', ['control'])), await sleep(400);

  // position:fixed header
  await js(`newTab(${JSON.stringify(base + '/fixed')}, false); 0`);
  await until(() => js(`!active().loading && active().url.includes('/fixed')`), 15000);
  await sleep(300);
  const fixedHit = await (await guestOf()).executeJavaScript(`(() => { const t = document.elementFromPoint(30, 20); return t && t.id; })()`);
  record('bugs', 'site’s “fixed” header visible and clickable', fixedHit === 'fixed' ? 'PASS' : 'FAIL', `click hits: ${fixedHit}`);

  // Popup becomes a new tab
  await js(`newTab(${JSON.stringify(base + '/popup')}, false); 0`);
  await until(() => js(`!active().loading && active().url.includes('/popup')`), 15000);
  const before = await js('tabs.length');
  // a real click (pop-up blocking only allows opening right after a click by the person)
  const g = await guestOf();
  const [bx, by] = await g.executeJavaScript(`(() => { const r = document.getElementById('open').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
  g.sendInputEvent({ type: 'mouseDown', x: bx, y: by, button: 'left', clickCount: 1 });
  g.sendInputEvent({ type: 'mouseUp', x: bx, y: by, button: 'left', clickCount: 1 });
  const popOk = await until(() => js(`tabs.length === ${before + 1} && tabs.some((t) => t.url.endsWith('/text') && t !== tabs[0])`), 5000);
  record('bugs', 'the site’s window.open() opens a new tab', popOk ? 'PASS' : 'FAIL');

  // Going back from the page to the new tab and forward again
  await js(`activate(tabs[0].id); 0`); await sleep(400);
  await click('#back');
  const backOk = await until(() => js(`active().url === START && document.getElementById('start').classList.contains('show')`), 3000);
  record('bugs', 'go back from a page to the new tab', backOk ? 'PASS' : 'FAIL');
  const fwd = await js(`!document.getElementById('fwd').disabled`);
  record('bugs', 'go forward after going back to the new tab', fwd ? 'PASS' : 'WARN', fwd ? '' : 'the Forward button stays disabled (the previous page is lost)');
}

async function suiteManyTabs() {
  const S = 'many tabs';
  await resetUI();
  await perf('pages', 'open a tab with a page (common case)', () => js(`newTab(${JSON.stringify(base + '/text?single')}, false); 0`), { ms: 1200 });
  await sleep(600);
  await perf('pages', 'close that tab', () => key('W', ['control']), { ms: 900 });
  await sleep(600);
  const memBefore = await memoryMB();
  const t0 = Date.now();
  await perf(S, 'open 12 tabs in a row', async () => {
    for (let i = 0; i < 12; i++) { await js(`newTab(${JSON.stringify(`${base}/text?n=${i}`)}, false); 0`); await sleep(60); }
  }, { ms: 1400, stress: true });
  await until(() => js(`tabs.every((t) => !t.loading)`), 20000);
  record(S, 'time to load 12 tabs', 'INFO', `${Date.now() - t0} ms`);
  const memPeak = await memoryMB();
  await sleep(400);
  await perf(S, 'overview with every tab', () => click('#btn-overview'));
  await sleep(300); key('Escape'); await sleep(500);
  const n = await js('tabs.length');
  await perf(S, `close ${n - 1} tabs quickly with Ctrl+W`, async () => {
    for (let i = 0; i < n - 1; i++) { key('W', ['control']); await sleep(40); }
  }, { ms: 1400, stress: true });
  await sleep(1800);
  const dom = await js(`({ tabs: tabs.length, els: document.querySelectorAll('#tabs .tab').length,
    wv: document.querySelectorAll('#views webview').length, wvExpected: tabs.filter((t) => t.wv).length + tabs.filter((t) => t.parked).length })`);
  const guests = webContents.getAllWebContents().filter((w) => w.getType() === 'webview' && !w.isDestroyed()).length;
  const okDom = dom.els === dom.tabs && dom.wv === dom.wvExpected && guests === dom.wvExpected;
  record('bugs', 'closed tabs leave the DOM and free the page', okDom ? 'PASS' : 'FAIL', JSON.stringify({ ...dom, processes: guests }));
  await sleep(1500);
  const memAfter = await memoryMB();
  record(S, 'memory (startup → 13 tabs → after closing)', memAfter <= memBefore * 1.35 ? 'PASS' : 'WARN', `${memBefore} MB → ${memPeak} MB → ${memAfter} MB`);
}

async function suiteWindow() {
  const S = 'window';
  await resetUI(); await goStart();
  const b = win.getBounds();
  await perf(S, 'resize (30 steps)', async () => {
    for (let i = 0; i < 30; i++) { win.setBounds({ ...b, width: b.width - i * 12, height: b.height - i * 7 }); await sleep(16); }
    win.setBounds(b);
  }, { ms: 1100 });
  await sleep(400);
  await perf(S, 'maximize', () => win.maximize(), { ms: 800 });
  await sleep(500);
  await perf(S, 'restore', () => win.unmaximize(), { ms: 800 });
  await sleep(500);
  win.setBounds(b);

  // Scrolling the new tab with every section: content passing under the acrylic bar
  // enough content for the new tab to need scrolling (extra favorites, removed at the end)
  await js(`Object.keys(settings.sections).forEach((k) => settings.sections[k] = true); applySections();
    window.__bmBackup = structuredClone(bookmarks.list);
    for (let i = 0; i < 16; i++) bookmarks.list.push({ id: 'x' + i, url: 'https://example' + i + '.test', title: 'Example ' + i });
    renderStartContent(); 0`);
  win.setSize(b.width, 520);
  await sleep(600);
  const scrollable = await js(`(() => { const s = document.querySelector('.start-scroll'); return s.scrollHeight > s.clientHeight + 50; })()`);
  if (scrollable) {
    const st = await perf(S, 'scroll the new tab under the acrylic bar', () => scrollFor(wc, 600, 400, 1000, -100), { ms: 1200 });
    const moved = await js(`document.querySelector('.start-scroll').scrollTop`);
    if (moved < 50) record(S, 'the new tab actually scrolled in the test', 'FAIL', `scrolled ${moved}px`);
    else record(S, 'the new tab actually scrolled in the test', 'PASS', `scrolled ${Math.round(moved)}px`);
  } else {
    record(S, 'scroll the new tab under the acrylic bar', 'WARN', 'content didn’t become scrollable in the test');
  }
  await js(`bookmarks.list = window.__bmBackup; bookmarks.save(); renderStartContent();
    settings.sections = { favorites: true, frequent: false, privacy: false, reading: false }; applySections();
    document.querySelector('.start-scroll').scrollTop = 0; 0`);
  win.setBounds(b);
  await sleep(500);
}

async function suiteBugs() {
  const S = 'bugs';
  await resetUI(); await goStart();

  // Clicks reach the controls (regression of the invisible layer that stole clicks)
  const states = {
    'new tab': null,
    'sidebar open': () => js('toggleSidebar(); 0'),
    'customize open': () => js('toggleCustomize(true); 0'),
  };
  const sels = {
    'new tab': '#toolbar button, #tabs .tab, .fav-item, #btn-customize',
    'sidebar open': '#sidebar button',
    'customize open': '#custom-pop button, #custom-pop .wp-swatch',
  };
  for (const [st, enter] of Object.entries(states)) {
    if (enter) { await enter(); await sleep(600); }
    const hits = await js(`__kt.hit(${JSON.stringify(sels[st])})`);
    const bad = hits.filter((h) => !h.ok);
    record(S, `clicks reach the controls (${st})`, bad.length ? 'FAIL' : 'PASS', bad.length ? `${bad.length}/${hits.length} blocked: ${bad.slice(0, 4).map((h) => h.sel + '→' + h.got).join(', ')}` : `${hits.length} controls`);
    await resetUI();
  }

  // Shortcuts
  const n0 = await js('tabs.length');
  key('T', ['control']); await sleep(400);
  const n1 = await js('tabs.length');
  const focused = await js(`document.activeElement === document.querySelector('#tabs .tab.active input')`);
  key('W', ['control']); await sleep(400);
  const n2 = await js('tabs.length');
  key('L', ['control']); await sleep(200);
  const lFocus = await js(`document.activeElement === document.querySelector('#tabs .tab.active input')`);
  key('Escape'); await sleep(100);
  await js(`newTab(START, false); 0`); await sleep(300);
  const id0 = await js('activeId'); key('Tab', ['control']); await sleep(300);
  const id1 = await js('activeId');
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`); await sleep(400);
  record(S, 'Ctrl+T opens a tab with the address focused', n1 === n0 + 1 && focused ? 'PASS' : 'FAIL', `tabs ${n0}→${n1}, focus on the address: ${focused}`);
  record(S, 'Ctrl+W closes the tab', n2 === n0 ? 'PASS' : 'FAIL', `tabs ${n1}→${n2}`);
  record(S, 'Ctrl+L focuses the address', lFocus ? 'PASS' : 'FAIL');
  record(S, 'Ctrl+Tab switches tabs', id0 !== id1 ? 'PASS' : 'FAIL');

  const sb = () => js(`document.body.classList.contains('sidebar-open')`);
  key('Z', ['alt']); await sleep(300);
  const opened = await sb();
  key('Z', ['alt']); await sleep(300);
  record(S, 'Alt+Z opens and closes the sidebar', opened && !(await sb()) ? 'PASS' : 'FAIL');
  await js(`newTab(${JSON.stringify(base + '/blank')}, false); 0`);
  await until(() => js(`!active().loading`), 8000); await sleep(300);
  const g = await guestOf();
  g.focus(); key('Z', ['alt'], g); await sleep(400);
  const fromPage = await sb();
  if (fromPage) await js('toggleSidebar(); 0');
  record(S, 'Alt+Z works with focus inside a page', fromPage ? 'PASS' : 'FAIL');
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`); await sleep(500);

  // Ctrl+W with a single tab closes the browser (the test intercepts the close)
  let closeAttempts = 0;
  const block = (e) => { closeAttempts++; e.preventDefault(); };
  win.on('close', block);
  key('W', ['control']); await sleep(400);
  win.removeListener('close', block);
  const stillOne = await js('tabs.length === 1');
  record(S, 'Ctrl+W on the last tab closes the browser', closeAttempts === 1 && stillOne ? 'PASS' : 'FAIL', `close requests: ${closeAttempts}`);
  await goStart();

  // Interpreting what is typed in the address
  const cases = await js(`[
    ['kona.dev', toUrl('kona.dev')], ['localhost:3000', toUrl('localhost:3000')],
    ['127.0.0.1:8080/a', toUrl('127.0.0.1:8080/a')], ['como fazer pão', toUrl('como fazer pão')],
    ['http://x.y/z', toUrl('http://x.y/z')], ['   ', toUrl('   ')], ['arquivo.pdf', toUrl('arquivo.pdf')],
  ]`);
  const expect = {
    'kona.dev': 'https://kona.dev', 'localhost:3000': 'http://localhost:3000', '127.0.0.1:8080/a': 'http://127.0.0.1:8080/a',
    'como fazer pão': 'https://www.google.com/search?q=como%20fazer%20p%C3%A3o&oq=como%20fazer%20p%C3%A3o&sourceid=chrome&ie=UTF-8', 'http://x.y/z': 'http://x.y/z', '   ': null,
  };
  const wrong = cases.filter(([i, o]) => i in expect && expect[i] !== o);
  record(S, 'typed address becomes a URL or a search', wrong.length ? 'FAIL' : 'PASS', wrong.map(([i, o]) => `“${i}” → ${o}`).join('; '));
  const pdf = cases.find(([i]) => i === 'arquivo.pdf')[1];
  record(S, '“arquivo.pdf” is treated as a site', 'INFO', `becomes ${pdf}`);

  // Closing every tab leaves a new tab
  await js(`[...tabs].forEach((t) => closeTab(t.id)); 0`); await sleep(700);
  const last = await js(`({ n: tabs.length, start: active().url === START, els: document.querySelectorAll('#tabs .tab:not(.leaving)').length })`);
  record(S, 'closing every tab leaves a new tab', last.n === 1 && last.start && last.els === 1 ? 'PASS' : 'FAIL', JSON.stringify(last));

  // Stress: opening and closing very fast
  for (let i = 0; i < 10; i++) key('T', ['control']);
  await sleep(50);
  for (let i = 0; i < 10; i++) key('W', ['control']);
  await sleep(1000);
  const st = await js(`({ tabs: tabs.length, els: document.querySelectorAll('#tabs .tab:not(.leaving)').length,
    leaving: document.querySelectorAll('#tabs .tab.leaving').length, active: !!document.querySelector('#tabs .tab.active') })`);
  record(S, 'opening/closing 10 tabs very fast keeps everything consistent', st.tabs === st.els && st.leaving === 0 && st.active ? 'PASS' : 'FAIL', JSON.stringify(st));

  // Fast background switching doesn't pile up layers
  await js('toggleCustomize(true); 0'); await sleep(400);
  for (const wp of ['grafite', 'noite', 'oceano', 'floresta', 'brasa', 'areia', 'nevoa', 'aurora']) { await click(`.wp-swatch[data-wp="${wp}"]`); await sleep(40); }
  await sleep(1200);
  const layers = await js(`document.querySelectorAll('.wp-layer').length`);
  record(S, 'fast background switching doesn’t pile up layers', layers <= 2 ? 'PASS' : 'FAIL', `${layers} layer(s) left`);
  await resetUI();

  // Hover on favorites
  await hover('.fav-item', 0); await sleep(500);
  const tf = await js(`getComputedStyle(document.querySelector('.fav-item .tile')).transform`);
  record(S, 'hover on favorites', tf !== 'none' ? 'PASS' : 'FAIL', `transform: ${tf}`);
  await hover('#tabs'); await sleep(200);

  // Extensions sheet
  await js('openExtensions(); 0'); await sleep(500);
  const open = await js(`document.getElementById('scrim').classList.contains('show') && document.getElementById('ext-sheet').classList.contains('show')`);
  key('Escape'); await sleep(500);
  const closed = await js(`!document.getElementById('scrim').classList.contains('show') && !document.getElementById('ext-sheet').classList.contains('show')`);
  record(S, 'extensions sheet opens and closes with Esc', open && closed ? 'PASS' : 'FAIL');

  // GPU warm-up finished and left no garbage
  const warm = await js(`({ warming: document.body.classList.contains('warming'), box: !!document.getElementById('warm') })`);
  record(S, 'GPU warm-up leaves no residue', !warm.warming && !warm.box ? 'PASS' : 'FAIL', JSON.stringify(warm));

  // Font loaded
  const font = await js(`document.fonts.check('13px "Inter Variable"')`);
  record(S, 'Inter font loaded', font ? 'PASS' : 'WARN');

  // Theme: UI + pages (nativeTheme)
  await js(`settings.theme = 'light'; applyTheme(); 0`); await sleep(300);
  const light = { ui: await js(`document.documentElement.dataset.theme`), native: nativeTheme.shouldUseDarkColors };
  await js(`settings.theme = 'dark'; applyTheme(); 0`); await sleep(300);
  record(S, 'light theme applies to the UI and the pages', light.ui === 'light' && light.native === false ? 'PASS' : 'FAIL', JSON.stringify(light));

  // The floating bar follows the new tab background's tone (no bar of its own there: the address capsule is glass,
  // the buttons float loose)
  // built-in wallpapers have a dark variant in the dark theme: a light custom color is the light background
  await js(`settings.customColor = '#f5efe6'; settings.wallpaper = 'color'; applyWallpaper(); 0`); await sleep(400);
  const tone = await js(`({ cls: document.getElementById('toolbar').className, filter: getComputedStyle(document.querySelector('#toolbar .tab.active')).backdropFilter })`);
  await js(`settings.wallpaper = 'aurora'; applyWallpaper(); 0`); await sleep(400);
  record(S, 'floating bar follows the background tone (light background in dark theme)', tone.cls.includes('tone-light') && tone.filter.includes('blur') ? 'PASS' : 'FAIL', JSON.stringify(tone));

  // Settings persist across reloads
  await js(`settings.theme = 'light'; settings.wallpaper = 'oceano'; saveSettings(); 0`);
  wc.reload();
  await sleep(500);
  await until(() => js(`document.body.classList.contains('ready')`), 10000);
  await injectHelpers();
  const persisted = await js(`({ theme: settings.theme, wp: settings.wallpaper, attr: document.documentElement.dataset.theme })`);
  record(S, 'settings persist after reloading', persisted.theme === 'light' && persisted.wp === 'oceano' && persisted.attr === 'light' ? 'PASS' : 'FAIL', JSON.stringify(persisted));
  await js(`settings.theme = 'dark'; settings.wallpaper = 'aurora'; saveSettings(); applyTheme(); 0`);
  await sleep(2500); // lets warm-up and preloading finish
}

const omRows = () => js(`[...document.querySelectorAll('#omnibox.show .om-row')].map((r) => r.querySelector('.om-text').innerText.trim())`);

async function suiteAddress() {
  const S = 'address';
  await resetUI(); await goStart();
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`); await sleep(700);
  const b0 = win.getBounds();
  const centerOff = () => js(`(() => { const r = document.querySelector('#tabs .tab.active').getBoundingClientRect(); return Math.round(r.left + r.width / 2 - innerWidth / 2); })()`);
  for (const width of [1360, 900]) {
    win.setBounds({ ...b0, width }); await sleep(700);
    const off = await centerOff();
    record(S, `single tab: box centered in the window (${width}px)`, Math.abs(off) <= 2 ? 'PASS' : 'FAIL', `${off}px from center`);
  }
  win.setBounds(b0); await sleep(400);
  await perf(S, 'open a 2nd tab: box slides from the center to the left', () => js('newTab(START, false); 0'), { ms: 700 });
  await sleep(300);
  const padTwo = await js(`getComputedStyle(document.getElementById('tabs')).paddingLeft`);
  record(S, 'with two tabs the strip starts at the left again', padTwo === '4px' ? 'PASS' : 'FAIL', `padding-left ${padTwo}`);
  await perf(S, 'close the 2nd tab: box goes back to the center', () => js('closeTab(activeId); 0'), { ms: 800 });
  await sleep(300);
  const offBack = await centerOff();
  record(S, 'going back to one tab re-centers the box', Math.abs(offBack) <= 2 ? 'PASS' : 'FAIL', `${offBack}px from center`);
  const tryClick = async (label, fx) => {
    await js('document.activeElement?.blur(); 0'); await sleep(250);
    const p = await js(`(() => { const r = document.querySelector('#tabs .tab.active').getBoundingClientRect();
      return [Math.round(r.left + r.width * ${fx}), Math.round(r.top + r.height / 2)]; })()`);
    const what = await js(`(() => { const e = document.elementFromPoint(${p[0]}, ${p[1]}); return e.tagName + '.' + e.className; })()`);
    wc.sendInputEvent({ type: 'mouseMove', x: p[0], y: p[1] });
    wc.sendInputEvent({ type: 'mouseDown', x: p[0], y: p[1], button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: p[0], y: p[1], button: 'left', clickCount: 1 });
    await sleep(200);
    const ok = await js(`document.activeElement === document.querySelector('#tabs .tab.active input') && document.querySelector('#tabs .tab.active').classList.contains('editing')`);
    record(S, `clicking ${label} focuses the field`, ok ? 'PASS' : 'FAIL', `point at ${(fx * 100).toFixed(0)}% of the box (${what})`);
  };
  for (const fx of [0.12, 0.3, 0.7, 0.92]) await tryClick(`on the new tab, at ${(fx * 100).toFixed(0)}% of the box`, fx);
  await js(`document.activeElement?.blur(); newTab(${JSON.stringify(base + '/text')}, false); 0`);
  await until(() => js('!active().loading'), 8000); await sleep(300);
  for (const fx of [0.15, 0.35, 0.65, 0.85]) await tryClick(`on a site tab, at ${(fx * 100).toFixed(0)}% of the box`, fx);
  // the reload button keeps reloading (and doesn't focus the field)
  await js('document.activeElement?.blur(); 0'); await sleep(250);
  const reloads = await js(`(() => { let n = 0; const wv = active().wv; wv.addEventListener('did-start-loading', () => n++); window.__reloads = () => n; return 0; })()`);
  await hover('#tabs .tab.active'); await sleep(150);
  await click('#tabs .tab.active .reload'); await sleep(500);
  const rel = await js(`({ n: __reloads(), focused: document.activeElement === document.querySelector('#tabs .tab.active input') })`);
  record(S, 'reload button reloads and doesn’t focus the field', rel.n >= 1 && !rel.focused ? 'PASS' : 'FAIL', JSON.stringify(rel));
  await js(`document.activeElement?.blur(); while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`); await sleep(400);
}

async function suiteSidebar() {
  const S = 'sidebar';
  await resetUI(); await goStart();
  const isOpen = () => js(`document.body.classList.contains('sidebar-open')`);
  const open = async () => { if (!(await isOpen())) key('Z', ['alt']); await sleep(450); };
  const at = async (x, y) => {
    wc.sendInputEvent({ type: 'mouseMove', x, y });
    wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    await sleep(350);
  };
  const W = (await js('innerWidth'));

  await open(); await at(Math.round(W * 0.6), 600);
  record(S, 'clicking the new tab (outside the menu) closes it', !(await isOpen()) ? 'PASS' : 'FAIL');

  await open(); await click('#tabs .tab.active input'); await sleep(300);
  record(S, 'clicking the address bar closes the menu', !(await isOpen()) ? 'PASS' : 'FAIL');
  await js('document.activeElement.blur(); 0'); await sleep(200);

  await open(); await click('.sb-item', 2); await sleep(200);
  record(S, 'clicking an item inside the menu doesn’t close it', (await isOpen()) ? 'PASS' : 'FAIL');

  await click('#sb-profile'); await sleep(350);
  const popOpen = await js(`document.getElementById('profile-pop').classList.contains('show')`);
  await click('#pf-edit'); await sleep(500);
  await click('#pf-name'); await sleep(150);
  record(S, 'profiles menu and profile window don’t close the menu', popOpen && (await isOpen()) ? 'PASS' : 'FAIL');
  key('Escape'); await sleep(400);

  await click('#btn-sidebar'); await sleep(400);
  const closedByBtn = !(await isOpen());
  await click('#btn-sidebar'); await sleep(400);
  record(S, 'menu button keeps opening and closing', closedByBtn && (await isOpen()) ? 'PASS' : 'FAIL');

  key('Escape'); await sleep(300);
  record(S, 'Esc closes the menu', !(await isOpen()) ? 'PASS' : 'FAIL');

  // clicking inside a site page (another process): focus goes to the page and the menu closes
  await js(`newTab(${JSON.stringify(base + '/text')}, false); 0`);
  await until(() => js('!active().loading'), 8000); await sleep(300);
  const g = await guestOf();
  g.focus(); await sleep(200); // focus was already on the page before opening the menu (the Alt+Z case)
  key('Z', ['alt'], g); await sleep(450);
  const openedFromPage = await isOpen();
  g.sendInputEvent({ type: 'mouseDown', x: 400, y: 300, button: 'left', clickCount: 1 });
  g.sendInputEvent({ type: 'mouseUp', x: 400, y: 300, button: 'left', clickCount: 1 });
  await sleep(400);
  record(S, 'clicking inside a site page closes the menu', openedFromPage && !(await isOpen()) ? 'PASS' : 'FAIL', `opened with Alt+Z on the page: ${openedFromPage}`);
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`); await sleep(400);
}

async function suiteLibrary() {
  const S = 'library';
  await resetUI(); await goStart();
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); browseHistory.clear(); 0`); await sleep(500);
  const T = (p) => `${base}${p}`;
  await openUrlInActiveTab(T('/text')); await sleep(300);
  await js(`newTab(${JSON.stringify(T('/heavy'))}, false); 0`); await until(() => js('!active().loading'), 8000);
  await sleep(1500); // lets the heavy page settle before measuring

  // tab list in the menu
  await perf(S, 'open the menu with the tab list', () => js('toggleSidebar(true); 0'), { ms: 700 });
  await sleep(300);
  const rows = await js(`[...document.querySelectorAll('#sb-sets .sb-tab:not(.new)')].map((r) => r.textContent.trim())`);
  record(S, 'menu lists the open tabs', rows.length === 2 && rows[0].includes('Test article') ? 'PASS' : 'FAIL', JSON.stringify(rows));
  await click('#sb-sets .sb-tab:not(.new)', 0); await sleep(300);
  record(S, 'clicking a tab in the menu activates it', (await js('active().url')).endsWith('/text') ? 'PASS' : 'FAIL');

  // group: create through the UI
  await click('[data-act="new-group"]');
  // type only once the name field has focus (a fixed wait sometimes lost the text)
  await until(() => js(`document.activeElement?.matches('#sidebar .sb-edit')`), 3000);
  await typeEnter('Trip'); await sleep(900);
  const g = await js(`({ key: library.currentKey(), name: tabSets.group(library.currentKey())?.name, tabs: tabs.length, start: active().url === START })`);
  record(S, 'create a tab group (opens with a new tab)', g.name === 'Trip' && g.tabs === 1 && g.start ? 'PASS' : 'FAIL', JSON.stringify(g));
  await openUrlInActiveTab(T('/fixed')); await sleep(300);
  await js('toggleSidebar(true); 0'); await sleep(450); // typing the address is a click outside the menu
  await perf(S, 'switch to the ungrouped tabs', () => click('#sb-sets [data-set="default"]'), { ms: 900 });
  await sleep(500);
  const back = await js(`tabs.map((t) => t.url.split('/').pop())`);
  record(S, 'going back to the ungrouped tabs restores their tabs', JSON.stringify(back) === '["text","heavy"]' ? 'PASS' : 'FAIL', JSON.stringify(back));
  await click('#sb-groups [data-set]'); await sleep(800);
  const inGroup = await js(`tabs.map((t) => t.url.split('/').pop())`);
  record(S, 'going back to the group restores the page open in it', JSON.stringify(inGroup) === '["fixed"]' ? 'PASS' : 'FAIL', JSON.stringify(inGroup));
  // rename and delete
  await hover('#sb-groups .sb-item.set'); await sleep(150);
  await click('#sb-groups [data-act="rename-group"]'); await sleep(200);
  await js(`document.querySelector('#sidebar .sb-edit').select(); 0`); await typeEnter('Lisbon'); await sleep(300);
  const renamed = await js(`tabSets.data.groups[0]?.name`);
  record(S, 'rename a group', renamed === 'Lisbon' ? 'PASS' : 'FAIL', renamed);
  await hover('#sb-groups .sb-item.set'); await sleep(150);
  await click('#sb-groups [data-act="delete-group"]'); await sleep(400);
  await click('#ask-yes'); await sleep(900);
  const del = await js(`({ groups: tabSets.data.groups.length, key: library.currentKey(), tabs: tabs.length })`);
  record(S, 'delete a group (with confirmation) goes back to the ungrouped tabs', del.groups === 0 && del.key === 'default' && del.tabs === 2 ? 'PASS' : 'FAIL', JSON.stringify(del));

  // favorites: star, menu, new tab, rename, remove, Ctrl+D
  await js(`activate(tabs[0].id); 0`); await sleep(300);
  await hover('#tabs .tab.active'); await sleep(100);
  await click('#tabs .tab.active .bm'); await sleep(300);
  const bm = await js(`({ saved: !!bookmarks.find(active().url), star: document.querySelector('#tabs .tab.active').classList.contains('bookmarked') })`);
  record(S, 'star on the bar adds to Favorites', bm.saved && bm.star ? 'PASS' : 'FAIL', JSON.stringify(bm));
  await js('toggleSidebar(true); 0'); await sleep(450); // the star is on the bar (a click outside the menu)
  await click('[data-view="bookmarks"]'); await sleep(500);
  const bmRows = await js(`[...document.querySelectorAll('#sb-list .sb-row')].map((r) => r.querySelector('b')?.textContent)`);
  record(S, 'Favorites subview shows the new favorite', bmRows.includes('Test article') ? 'PASS' : 'FAIL', `${bmRows.length} favorites`);
  const idx = bmRows.indexOf('Test article');
  await hover('#sb-list .sb-row', idx); await sleep(120);
  await click('#sb-list .sb-row [data-act="rename-bm"]', 0 + (await js(`[...document.querySelectorAll('#sb-list .sb-row')].slice(0, ${idx}).length`) )); await sleep(200);
  await js(`document.querySelector('#sidebar .sb-edit').select(); 0`); await typeEnter('My article'); await sleep(300);
  record(S, 'rename a favorite', (await js(`bookmarks.find(${JSON.stringify(T('/text'))})?.title`)) === 'My article' ? 'PASS' : 'FAIL');
  key('D', ['control']); await sleep(300);
  record(S, 'Ctrl+D removes the page’s favorite', !(await js(`!!bookmarks.find(active().url)`)) ? 'PASS' : 'FAIL');

  // reading list
  key('D', ['control', 'shift']); await sleep(300);
  await click('#sb-back'); await sleep(450);
  await click('[data-view="reading"]'); await sleep(500);
  const rl = await js(`[...document.querySelectorAll('#sb-list .sb-row')].map((r) => r.querySelector('b').textContent)`);
  record(S, 'Ctrl+Shift+D saves to the Reading List', rl.includes('Test article') ? 'PASS' : 'FAIL', JSON.stringify(rl));
  // a new tab closes the menu (as Ctrl+T does): reopen it before clicking the item
  await js(`newTab(START, false); toggleSidebar(true); 0`); await sleep(500);
  await click('#sb-list .sb-row'); await sleep(600);
  const read = await js(`({ url: active().url, read: readingList.items[0].read, unreadShown: document.querySelectorAll('#sb-list .sb-row').length })`);
  record(S, 'opening a list item marks it read (and it leaves “Unread”)', read.url.endsWith('/text') && read.read && read.unreadShown === 0 ? 'PASS' : 'FAIL', JSON.stringify(read));

  // history
  await click('#sb-back'); await sleep(450);
  await perf(S, 'open the History subview', () => click('[data-view="history"]'), { ms: 700 });
  await sleep(200);
  const hist = await js(`({ day: document.querySelector('#sb-list .sb-day')?.textContent, n: document.querySelectorAll('#sb-list .sb-row').length })`);
  record(S, 'history grouped by day', hist.day === await js("tl('Today')") && hist.n >= 2 ? 'PASS' : 'FAIL', JSON.stringify(hist));
  wc.insertText('heavy'); await sleep(300);
  const found = await js(`[...document.querySelectorAll('#sb-list .sb-row b')].map((b) => b.textContent)`);
  record(S, 'history search', found.length === 1 && found[0] === 'Heavy page' ? 'PASS' : 'FAIL', JSON.stringify(found));
  await hover('#sb-list .sb-row'); await sleep(120);
  await click('#sb-list .sb-row [data-act="remove-hist"]'); await sleep(300);
  record(S, 'remove a history item', !(await js(`browseHistory.data.visits.some((v) => v.url.endsWith('/heavy'))`)) ? 'PASS' : 'FAIL');
  await click('[data-act="clear-history"]'); await sleep(450);
  await click('#clear-period input[value="all"]'); await click('#clear-yes'); await sleep(500);
  record(S, 'clear the whole history', (await js(`browseHistory.data.visits.length + browseHistory.data.searches.length`)) === 0 ? 'PASS' : 'FAIL');
  key('Escape'); await sleep(450);
  const escBack = await js(`!document.getElementById('sidebar').classList.contains('sub-open') && document.body.classList.contains('sidebar-open')`);
  key('Escape'); await sleep(400);
  record(S, 'Esc goes back from the subview and then closes the menu', escBack && !(await js(`document.body.classList.contains('sidebar-open')`)) ? 'PASS' : 'FAIL');

  // private mode: its own window (the helpers act on `wc`, which points to it meanwhile)
  await js('toggleSidebar(true); 0'); await sleep(400);
  const normalWc = wc; const tabsBefore = await js('tabs.map((t) => t.url).join()');
  const { BrowserWindow } = require('electron');
  const open = new Set(BrowserWindow.getAllWindows());
  await perf(S, 'open a private window', () => click('#sb-sets [data-set="private"]'), { ms: 900 });
  let privWin; await until(() => (privWin = BrowserWindow.getAllWindows().find((x) => !open.has(x))), 5000);
  wc = privWin.webContents;
  await until(() => js(`document.body.classList.contains('ready')`), 10000);
  await injectHelpers(); await sleep(400);
  const pv = await js(`({ priv: document.body.classList.contains('private'), part: active().partition, ph: document.querySelector('#tabs .tab.active input').placeholder })`);
  record(S, 'private mode: in-memory session and a bar showing it', pv.priv && /^kona-private-/.test(pv.part) && pv.ph.startsWith('Private browsing') ? 'PASS' : 'FAIL', JSON.stringify(pv));
  await js('toggleSidebar(false); 0'); await sleep(300);
  await openUrlInActiveTab(T('/text')); await sleep(300);
  await (await guestOf()).executeJavaScript(`document.cookie = 'private_test=1; max-age=3600'; 0`);
  await click('#tabs .tab.active'); await sleep(150); await typeEnter('secret search'); await sleep(400);
  const noHist = await js(`!browseHistory.data.visits.length && !browseHistory.data.searches.length`);
  record(S, 'private mode doesn’t record history or searches', noHist ? 'PASS' : 'FAIL');
  privWin.close(); wc = normalWc;
  await until(async () => privWin.isDestroyed() && !(await session.fromPartition(pv.part).cookies.get({})).length, 3000);
  const leftover = await session.fromPartition(pv.part).cookies.get({});
  record(S, 'closing the private window deletes the session data', privWin.isDestroyed() && leftover.length === 0 ? 'PASS' : 'FAIL', `${leftover.length} cookie(s)`);
  const kept = await js(`({ priv: document.body.classList.contains('private'), tabs: tabs.map((t) => t.url).join() })`);
  record(S, 'the window it was opened from keeps its tabs', !kept.priv && kept.tabs === tabsBefore ? 'PASS' : 'FAIL', kept.tabs);
  await js('toggleSidebar(false); 0'); await sleep(300);

  // session: restore tabs on reopening
  await js(`settings.startup = 'restore'; saveSettings(); library.saveCurrent(); 0`);
  wc.reload(); await sleep(500);
  await until(() => js(`document.body.classList.contains('ready')`), 10000);
  await injectHelpers(); await sleep(600);
  const restored = await js(`tabs.map((t) => t.url === START ? 'new' : t.url.split('/').pop())`);
  record(S, 'reopening with “restore tabs” brings the tabs back', restored.includes('text') && restored.length >= 2 ? 'PASS' : 'FAIL', JSON.stringify(restored));
  await js(`settings.startup = 'newtab'; saveSettings(); 0`);
  wc.reload(); await sleep(500);
  await until(() => js(`document.body.classList.contains('ready')`), 10000);
  await injectHelpers(); await sleep(600);
  const fresh = await js(`tabs.map((t) => t.url === START ? 'new' : t.url.split('/').pop())`);
  record(S, 'reopening with “new tab” starts with just a new tab', JSON.stringify(fresh) === '["new"]' ? 'PASS' : 'FAIL', JSON.stringify(fresh));
}

async function suiteSettings() {
  const S = 'settings';
  await resetUI(); await goStart();
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`); await sleep(400);
  const part = await js('PROFILES.currentProfile().partition');
  const ses = session.fromPartition(part);
  const setSel = (sel, value) => js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(String(value))}; el.dispatchEvent(new Event('change', { bubbles: true })); })(); 0`);

  // open and navigate
  await perf(S, 'open Settings (Ctrl+,)', async () => key(',', ['control']), { ms: 800 });
  await sleep(400);
  const open = await js(`({ url: active().url, show: document.getElementById('settings').classList.contains('show'), secs: document.querySelectorAll('.st-sec').length })`);
  record(S, 'Ctrl+, opens the page with the 12 sections', open.url === SETTINGS_URL && open.show && open.secs === 12 ? 'PASS' : 'FAIL', JSON.stringify(open));
  await click('.st-nav-item[data-go="downloads"]'); await sleep(900);
  const marked = await js(`document.querySelector('.st-nav-item.on')?.dataset.go`);
  record(S, 'side navigation goes to the section', marked === 'downloads' ? 'PASS' : 'FAIL', `marked: ${marked}`);

  // search engine and suggestions
  await setSel('[data-set="searchEngine"]', 'duckduckgo'); await sleep(200);
  key('T', ['control']); await sleep(400); await typeEnter('test'); await sleep(400);
  const ddg = await js('active().url');
  record(S, 'changing the search engine applies to the address bar', ddg.startsWith('https://duckduckgo.com/?q=test') ? 'PASS' : 'FAIL', ddg);
  await js(`settings.searchEngine = 'google'; settings.suggestions = false; saveSettings(); closeTab(activeId); 0`); await sleep(400);
  key('T', ['control']); await sleep(400); wc.insertText('hel'); await sleep(500);
  const off = await js(`({ rows: [...document.querySelectorAll('#omnibox.show .om-row')].map((r) => r.innerText.trim()),
    focus: document.activeElement.tagName, value: document.activeElement.value, url: active().url, tabs: tabs.length })`);
  record(S, 'turning suggestions off: nothing is fetched while typing', off.rows.length === 1 ? 'PASS' : 'FAIL', JSON.stringify(off));
  await js(`document.activeElement.blur(); settings.suggestions = true; saveSettings(); closeTab(activeId); 0`); await sleep(400);

  // third-party cookies
  await ses.clearStorageData();
  const tpCookie = async () => (await ses.cookies.get({})).filter((c) => c.name === 'kona_tp').length;
  const visit3p = async () => {
    await js(`newTab(${JSON.stringify(base + '/3p')}, false); 0`);
    await until(() => js('!active().loading'), 8000); await sleep(500);
    await js('closeTab(activeId); 0'); await sleep(300);
  };
  await js(`settings.cookies = 'block-third-party'; saveSettings(); 0`); await sleep(200);
  await visit3p();
  const blocked = await tpCookie();
  await js(`settings.cookies = 'allow'; saveSettings(); 0`); await sleep(200);
  await visit3p();
  const allowed = await tpCookie();
  record(S, 'third-party cookies blocked (and stored when allowed)', blocked === 0 && allowed === 1 ? 'PASS' : 'FAIL', `blocking: ${blocked} · allowing: ${allowed}`);
  await js(`settings.cookies = 'block-third-party'; saveSettings(); 0`);

  // site data: view and remove
  await js(`openSettings('privacidade'); 0`); await sleep(500);
  await click('[data-do="sites"]'); await sleep(900);
  const siteRows = await js(`[...document.querySelectorAll('#sites-list .sb-row')].map((r) => r.dataset.site)`);
  const lhIdx = siteRows.indexOf('localhost');
  if (lhIdx >= 0) { await click('#sites-list [data-remove-site]', lhIdx); await sleep(700); }
  record(S, 'site data: lists and removes a site’s cookies', lhIdx >= 0 && (await tpCookie()) === 0 ? 'PASS' : 'FAIL', JSON.stringify(siteRows));
  key('Escape'); await sleep(400);

  // GPC
  const echo = async () => {
    await js(`newTab(${JSON.stringify(base + '/echo')}, false); 0`);
    await until(() => js('!active().loading'), 8000); await sleep(200);
    const h = JSON.parse(await (await guestOf()).executeJavaScript(`document.getElementById('h').textContent`));
    await js('closeTab(activeId); 0'); await sleep(300);
    return h;
  };
  const withGpc = (await echo())['sec-gpc'];
  await js(`settings.gpc = false; saveSettings(); 0`); await sleep(200);
  const withoutGpc = (await echo())['sec-gpc'];
  await js(`settings.gpc = true; saveSettings(); 0`);
  record(S, 'GPC: the signal is only sent when on', withGpc === '1' && withoutGpc === undefined ? 'PASS' : 'FAIL', `on: ${withGpc} · off: ${withoutGpc}`);

  // permission: asks, remembers, and follows the default
  await js(`settings.sites = {}; settings.permissions.location = 'ask'; saveSettings(); newTab(${JSON.stringify(base + '/geo')}, false); 0`);
  await until(() => js('!active().loading'), 8000); await sleep(300);
  const geo = async () => (await guestOf()).executeJavaScript(`new Promise((r) => { navigator.geolocation.getCurrentPosition(() => r('ok'), (e) => r('error ' + e.code), { timeout: 4000 }); }); 0`, true);
  geo();
  const asked = await until(() => js(`document.getElementById('perm-sheet').classList.contains('show')`), 5000);
  const askTitle = await js(`document.getElementById('perm-title').textContent`);
  await click('#perm-no'); await sleep(400);
  const saved = await js(`settings.sites[${JSON.stringify(base)}]?.location`);
  record(S, 'site asks for location: Kona asks and remembers the answer', asked && saved === 'block' ? 'PASS' : 'FAIL', `“${askTitle}” · saved: ${saved}`);
  geo(); await sleep(1200);
  const askedAgain = await js(`document.getElementById('perm-sheet').classList.contains('show')`);
  record(S, 'remembered answer: doesn’t ask again', !askedAgain ? 'PASS' : 'FAIL');
  await js(`settings.sites = {}; settings.permissions.location = 'block'; saveSettings(); 0`); await sleep(200);
  geo(); await sleep(1200);
  const askedBlocked = await js(`document.getElementById('perm-sheet').classList.contains('show')`);
  record(S, '“Block” default: doesn’t ask', !askedBlocked ? 'PASS' : 'FAIL');
  if (askedBlocked) await click('#perm-no');
  await js(`settings.permissions.location = 'ask'; saveSettings(); closeTab(activeId); 0`); await sleep(300);

  // default zoom
  await js(`settings.zoom = 1.25; saveSettings(); newTab(${JSON.stringify(base + '/text')}, false); 0`);
  await until(() => js('!active().loading'), 8000); await sleep(400);
  const zoom = await js('active().wv.getZoomFactor()');
  record(S, 'default zoom applied to pages', Math.abs(zoom - 1.25) < 0.01 ? 'PASS' : 'FAIL', `${zoom}`);
  await js(`settings.zoom = 1; saveSettings(); closeTab(activeId); 0`); await sleep(300);

  // downloads into the chosen folder
  const dlDir = path.join(OUT, 'downloads');
  fs.rmSync(dlDir, { recursive: true, force: true }); fs.mkdirSync(dlDir, { recursive: true });
  await js(`settings.downloadDir = ${JSON.stringify(dlDir)}; settings.downloadAsk = false; saveSettings(); newTab(${JSON.stringify(base + '/blank')}, false); 0`);
  await until(() => js('!active().loading'), 8000);
  await js(`navigate(active(), ${JSON.stringify(base + '/file.txt')}); 0`);
  const got = await until(() => fs.existsSync(path.join(dlDir, 'kona-test.txt')), 8000);
  await sleep(300);
  const toastTxt = await js(`document.getElementById('toast').textContent`);
  record(S, 'download goes to the chosen folder and notifies', got && toastTxt.includes('downloaded') ? 'PASS' : 'FAIL', `file: ${got} · notice: “${toastTxt}”`);
  await js(`settings.downloadDir = null; saveSettings(); while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`); await sleep(300);

  // page appearance in both themes
  for (const theme of ['dark', 'light']) {
    await js(`settings.theme = '${theme}'; applyTheme(); openSettings('privacidade'); 0`); await sleep(900);
    const img = await shot(`settings-${theme}`);
    await contrast('visual', `settings ${theme}`, ['.st-text b', '.st-text p', '.st-nav-item', '.st-intro', '.st-sec h2'], img);
  }
  await js(`settings.theme = 'dark'; applyTheme(); 0`);
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); if (active().url !== START) { active().url = START; active().title = 'New Tab'; render(); } 0`); await sleep(400);
}

async function suiteOmnibox() {
  const S = 'suggestions';
  await resetUI(); await goStart();
  await js(`browseHistory.clear(); 0`);
  // 1st search
  await click('#tabs .tab.active input'); await sleep(150);
  wc.insertText('hello world'); await sleep(150);
  key('Return'); await sleep(400);
  const url1 = await js('active().url');
  record(S, 'searching “hello world” goes to Google', url1.startsWith('https://www.google.com/search?q=hello%20world') ? 'PASS' : 'FAIL', url1);
  // 2nd time: the previous search shows up
  key('T', ['control']); await sleep(500);
  const recent = await omRows();
  // a new tab only selects the bar: nothing is suggested until typing
  record(S, 'new tab shows no suggestions until typing', recent.length === 0 ? 'PASS' : 'FAIL', JSON.stringify(recent));
  // suggestions while typing
  const st = await perf(S, 'typing with suggestions (6 letters)', async () => {
    for (const ch of 'hellow') { wc.insertText(ch); await sleep(55); }
  }, { ms: 900 });
  await js(`document.activeElement.select(); 0`); wc.insertText('hel'); await sleep(500);
  const rows = await omRows();
  const okRows = rows[0]?.startsWith('hel') && rows.some((t) => t.startsWith('hello world')) && rows.some((t) => t.startsWith('hel tutorial'));
  record(S, 'while typing: action, history and Google suggestions', okRows ? 'PASS' : 'FAIL', JSON.stringify(rows));
  // keyboard: arrow, Esc back to what was typed, Esc closes
  key('Down'); await sleep(80);
  const afterDown = await js('document.activeElement.value');
  key('Escape'); await sleep(80);
  const afterEsc = await js('document.activeElement.value');
  key('Escape'); await sleep(200);
  const closed = await js(`!document.getElementById('omnibox').classList.contains('show')`);
  record(S, 'arrows choose; Esc goes back to what was typed; Esc closes', afterDown !== 'hel' && afterEsc === 'hel' && closed ? 'PASS' : 'FAIL', `↓ “${afterDown}” · Esc “${afterEsc}” · closed: ${closed}`);
  // choose a Google suggestion with the keyboard
  await js(`document.activeElement.blur(); 0`); await sleep(200);
  await click('#tabs .tab.active input'); await sleep(150); wc.insertText('hel'); await sleep(500);
  const idx = (await omRows()).findIndex((t) => t.startsWith('hel tutorial'));
  for (let i = 0; i < idx; i++) { key('Down'); await sleep(40); }
  key('Return'); await sleep(400);
  const url2 = await js('active().url');
  const saved = await js(`browseHistory.data.searches.some((x) => x.q === 'hel tutorial')`);
  record(S, 'Enter on a suggestion searches for it and saves it to history', url2.includes('q=hel%20tutorial') && saved ? 'PASS' : 'FAIL', url2);
  // remove from history with the “×”
  key('T', ['control']); await sleep(500);
  wc.insertText('hello'); await sleep(500);
  // index among the “×” buttons (only history rows have one)
  const xi = await js(`[...document.querySelectorAll('#omnibox .om-row .om-x')].findIndex((b) => b.closest('.om-row').innerText.trim().startsWith('hello world'))`);
  if (xi < 0) record(S, 'history search is offered when typing in a new tab', 'FAIL', JSON.stringify(await omRows()));
  else { await hover('#omnibox .om-row .om-x', xi); await sleep(150); await click('#omnibox .om-row .om-x', xi); await sleep(300); }
  const gone = await js(`!browseHistory.data.searches.some((x) => x.q === 'hello world')`);
  record(S, 'remove a search from history with the “×”', gone ? 'PASS' : 'FAIL');
  await js(`document.activeElement.blur(); 0`); await sleep(200);
  // what was typed stays with its tab when switching away and back
  await click('#tabs .tab.active input'); await sleep(150); wc.insertText('draft text'); await sleep(150);
  key('T', ['control']); await sleep(400);
  wc.insertText('second draft'); await sleep(150); // the new tab (to the right) keeps its own text too
  key('Tab', ['control', 'shift']); await sleep(700); // back to the tab before the new one (the tab finishes growing)
  const kept = await js(`document.querySelector('#tabs .tab.active input').value`);
  record(S, 'text typed in a tab is still there after switching away and back', kept === 'draft text' ? 'PASS' : 'FAIL', kept);
  // the suggestion list sits under the tab it belongs to, not where the tab was while growing
  const gap = await js(`(() => { const o = document.getElementById('omnibox').getBoundingClientRect(), t = document.querySelector('#tabs .tab.active').getBoundingClientRect(); return { show: document.getElementById('omnibox').classList.contains('show'), dx: Math.round(o.left - t.left), dy: Math.round(o.top - t.bottom) }; })()`);
  record(S, 'suggestions stay aligned under the tab after switching back to typed text', gap.show && Math.abs(gap.dx) <= 2 && gap.dy >= 0 && gap.dy <= 12 ? 'PASS' : 'FAIL', JSON.stringify(gap));
  // going to the tab on the right (narrow, then it grows and moves left): the list must end up under it as well
  key('Tab', ['control']); await sleep(700);
  const gapRight = await js(`(() => { const o = document.getElementById('omnibox').getBoundingClientRect(), t = document.querySelector('#tabs .tab.active').getBoundingClientRect(); return { text: document.querySelector('#tabs .tab.active input').value, show: document.getElementById('omnibox').classList.contains('show'), dx: Math.round(o.left - t.left), dy: Math.round(o.top - t.bottom) }; })()`);
  record(S, 'suggestions stay aligned when switching to a tab on the right that has typed text', gapRight.text === 'second draft' && gapRight.show && Math.abs(gapRight.dx) <= 2 && gapRight.dy >= 0 && gapRight.dy <= 12 ? 'PASS' : 'FAIL', JSON.stringify(gapRight));
  // a click on the bar outside the text closes the editing
  await click('#tabs .tab.active input'); await sleep(150);
  await click('#tabs .tab.active .title'); await sleep(300);
  const barClosed = await js(`!document.getElementById('omnibox').classList.contains('show') && !document.querySelector('#tabs .tab.active').classList.contains('editing')`);
  record(S, 'click on the bar outside the text closes the editing', barClosed ? 'PASS' : 'FAIL');
  await js(`document.activeElement.blur(); 0`); await sleep(200);
  // Ctrl+Tab onto an empty tab puts the cursor in its bar: typing goes there, with nothing suggested before it
  await js(`(() => { tabs.forEach((x) => { x.draft = null; }); document.activeElement.blur(); const p = tabs.find((x) => x.url !== START); newTab(START, false); document.activeElement.blur(); activate(p.id); })(); 0`); await sleep(300);
  for (let i = 0; i < 6 && !(await js('active().url === START')); i++) { key('Tab', ['control']); await sleep(250); }
  await sleep(300);
  const onBar = await js(`document.activeElement === document.querySelector('#tabs .tab.active input')`);
  const rowsBefore = (await omRows()).length;
  wc.insertText('abc'); await sleep(300);
  const typedIn = await js(`document.querySelector('#tabs .tab.active input').value`);
  record(S, 'Ctrl+Tab onto an empty tab focuses its address bar with no suggestions until typing', onBar && rowsBefore === 0 && typedIn === 'abc' ? 'PASS' : 'FAIL', JSON.stringify({ onBar, rowsBefore, typedIn }));
  await js(`document.activeElement.blur(); 0`); await sleep(200);
  // visited sites show up by title
  await openUrlInActiveTab(`${base}/text`); await sleep(400);
  key('T', ['control']); await sleep(400); wc.insertText('article'); await sleep(400);
  const vis = await js(`[...document.querySelectorAll('#omnibox .om-row')].map((r) => r.innerText.trim())`);
  const switchTab = await js("tl('Switch to this tab')"); // the site is open in another tab: the suggestion is to go there
  record(S, 'visited site shows up when typing part of the title', vis.some((t) => t.includes('Test article') && (t.includes('127.0.0.1') || t.includes(switchTab))) ? 'PASS' : 'FAIL', JSON.stringify(vis.slice(0, 4)));
  await js(`document.activeElement.blur(); 0`);
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`); await sleep(500);
  return st;
}

// leaves the window "alone and empty" (only the new tab): since O7, that's the only way the profile switch happens in place
async function emptyWindow() {
  await js(`(() => { const s = tabs.find((t) => t.url === START && !t.pinned) || makeTab(START);
    activate(s.id); tabs.filter((t) => t !== s).forEach((t) => closeTab(t.id, { force: true })); })(); 0`);
  await sleep(500);
}

async function suiteProfiles() {
  const S = 'profiles';
  // since O7, switching profiles only happens in the window itself when it is alone and empty;
  // windows left over from earlier suites would make the profile open in a new window
  const extra = require('electron').BrowserWindow.getAllWindows().filter((x) => x !== win);
  record(S, 'extra windows before the profiles suite', 'INFO', `${extra.length}: ${extra.map((x) => x.webContents.getURL().slice(-40)).join(', ')}`);
  for (const x of extra) x.destroy();
  await sleep(300);
  await resetUI(); await goStart();
  const first = await js('PROFILES.current');
  await js(`settings.wallpaper = 'aurora'; saveSettings(); applyWallpaper(); browseHistory.addSearch('profile 1 search'); 0`);
  // cookie in profile 1
  await js(`newTab(${JSON.stringify(base + '/text')}, false); 0`);
  await until(() => js('!active().loading'), 8000);
  await (await guestOf()).executeJavaScript(`document.cookie = 'kona_test=profile1; max-age=3600'; 0`);
  await emptyWindow();

  // create through the UI
  await js('toggleSidebar(); 0'); await sleep(500);
  await perf(S, 'open the profiles menu', () => click('#sb-profile'), { ms: 600 });
  await sleep(200);
  await click('#pf-new'); await sleep(600);
  await js(`document.getElementById('pf-name').select(); 0`);
  wc.insertText('Work');
  await click('.pf-tile[data-group="dog"]'); await sleep(250);
  await click('#pf-variants .pf-tile[data-av="dog-pug"]'); await sleep(150);
  await perf(S, 'create a profile and switch to it', () => click('#pf-save'), { ms: 1000 });
  await sleep(600);
  const p2 = await js(`({ id: PROFILES.current, name: PROFILES.currentProfile().name, av: PROFILES.currentProfile().avatar, sb: document.querySelector('#sb-profile .pf-name').textContent, part: PROFILES.currentProfile().partition })`);
  record(S, 'create a profile through the UI (name + avatar) and switch to it', p2.id !== first && p2.name === 'Work' && p2.av.id === 'dog-pug' && p2.sb === 'Work' ? 'PASS' : 'FAIL', JSON.stringify(p2));

  // isolation: settings, history, cookies
  await js(`settings.wallpaper = 'oceano'; saveSettings(); applyWallpaper(); 0`);
  const hist2 = await js('browseHistory.data.searches.length');
  await js(`newTab(${JSON.stringify(base + '/text')}, false); 0`);
  await until(() => js('!active().loading'), 8000);
  const g2 = await guestOf();
  const cookie2 = await g2.executeJavaScript('document.cookie');
  const part2 = await js(`active().wv.getAttribute('partition')`);
  record(S, 'new profile starts without history', hist2 === 0 ? 'PASS' : 'FAIL', `${hist2} searches`);
  record(S, 'new profile has its own session (cookies don’t leak)', !cookie2.includes('kona_test') && part2 === p2.part ? 'PASS' : 'FAIL', `cookie: “${cookie2}” · session ${part2}`);
  // window alone and empty: the switch happens in it (with pages open, the profile would open in a new window)
  await emptyWindow();
  await perf(S, 'switch profiles', () => js(`switchProfile(${JSON.stringify(first)}); 0`), { ms: 1000 });
  await sleep(500);
  // each profile's tabs are kept in it: going back reopens profile 1's tabs
  const back = await js(`({ wp: settings.wallpaper, hist: browseHistory.data.searches.some((x) => x.q === 'profile 1 search'), part: active().partition })`);
  record(S, 'going back to profile 1 restores its background, history and session', back.wp === 'aurora' && back.hist && back.part === 'persist:kona' ? 'PASS' : 'FAIL', JSON.stringify(back));

  // uploaded photo: 256×256 square crop
  await js(`switchProfile(${JSON.stringify(p2.id)}); 0`); await sleep(800);
  await js(`openProfileSheet('edit', PROFILES.current); 0`); await sleep(500);
  await js(`(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 900, height: 500 });
    const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 900, 500); x.fillStyle = '#3c3'; x.fillRect(325, 0, 250, 500);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'photo.png', { type: 'image/png' }));
    const input = document.getElementById('avatar-file'); input.files = dt.files; input.dispatchEvent(new Event('change'));
  })(); 0`);
  await sleep(800);
  await js(`document.getElementById('pf-name').select(); 0`); wc.insertText('New Work');
  await click('#pf-save'); await sleep(500);
  const photo = await js(`(async () => { const a = PROFILES.currentProfile().avatar; if (a.type !== 'image') return { type: a.type };
    const img = new Image(); img.src = a.data; await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }); const x = c.getContext('2d');
    x.drawImage(img, 128, 128, 1, 1, 0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data;
    return { type: a.type, w: img.naturalWidth, h: img.naturalHeight, kb: Math.round(a.data.length / 1024), center: [d[0], d[1], d[2]],
      name: PROFILES.currentProfile().name, sb: !!document.querySelector('#sb-profile .avatar img') }; })()`);
  const photoOk = photo.type === 'image' && photo.w === 256 && photo.h === 256 && photo.center[1] > 150 && photo.center[0] < 120 && photo.sb && photo.name === 'New Work';
  record(S, 'upload photo (256×256 center crop) and rename', photoOk ? 'PASS' : 'FAIL', JSON.stringify(photo));

  // delete with confirmation; the session data goes away
  const partToDelete = p2.part;
  await js(`openProfileSheet('edit', PROFILES.current); 0`); await sleep(500);
  await click('#pf-delete'); await sleep(500);
  const askShown = await js(`document.getElementById('ask-sheet').classList.contains('show') && document.getElementById('ask-yes').classList.contains('danger')`);
  await click('#ask-yes'); await sleep(1500);
  const after = await js(`({ n: PROFILES.list.length, current: PROFILES.current, sb: document.querySelector('#sb-profile .pf-name').textContent })`);
  const leftover = await session.fromPartition(partToDelete).cookies.get({});
  record(S, 'deleting a profile asks for confirmation and goes back to the other profile', askShown && after.n === 1 && after.current === first ? 'PASS' : 'FAIL', JSON.stringify(after));
  record(S, 'deleting a profile deletes its session data', leftover.length === 0 ? 'PASS' : 'FAIL', `${leftover.length} cookie(s) left`);
  await js(`openProfileSheet('edit', PROFILES.current); 0`); await sleep(400);
  const canDeleteLast = await js(`!document.getElementById('pf-delete').hidden`);
  record(S, 'doesn’t allow deleting the last profile', canDeleteLast ? 'FAIL' : 'PASS');
  await resetUI();
}

async function suiteVisual() {
  const S = 'visual';
  await resetUI(); await goStart();
  win.setBounds({ ...win.getBounds(), width: 1360, height: 860 });
  await sleep(400);
  const textSels = ['.fav-item .label', '.start-block h2', '#tabs .tab:not(.active) .title', '.sb-item .sb-label', '.sb-heading',
    '.pp-head', '.pp-label', '.toggle > span:first-child', '.seg button', '.ov-title', '.ov-card .cap > span:last-child',
    '.sheet-head h2', '.sheet-head p', '.ext-empty b', '.ext-empty p', '.hint',
    '.om-text', '.om-sub', '.om-head', '.pf-row-name', '.popover-pf .pp-head', '.popover-pf .pop-item', '.pf-label', '.profile .pf-name'];
  const STATES = {
    'new-tab': async () => {},
    sidebar: () => js('toggleSidebar(); 0'),
    customize: () => js('toggleCustomize(true); 0'),
    overview: () => js('openOverview(); 0'),
    extensions: () => js('openExtensions(); 0'),
    suggestions: async () => {
      await js(`browseHistory.addSearch('hello world'); 0`);
      await click('#tabs .tab.active input'); await sleep(150); wc.insertText('hel'); await sleep(500);
    },
    'profiles-menu': () => js('toggleSidebar(); toggleProfilePop(true); 0'),
    'profile-edit': () => js(`openProfileSheet('edit', PROFILES.current); 0`),
  };
  for (const theme of ['dark', 'light']) {
    await js(`settings.theme = '${theme}'; applyTheme(); 0`);
    await sleep(500);
    for (const [name, enter] of Object.entries(STATES)) {
      await resetUI(); await goStart(); await hover('#views'); await enter(); await sleep(800);
      const img = await shot(`${theme}-${name}`);
      await contrast(S, `${theme}/${name}`, textSels, img);
      await compareBaseline(S, `${theme}-${name}`, img);
    }
    // Site page
    await resetUI();
    await js(`newTab(${JSON.stringify(base + '/text')}, false); 0`);
    await until(() => js(`!active().loading`), 10000); await sleep(600);
    const img = await shot(`${theme}-page`);
    await contrast(S, `${theme}/page`, ['#tabs .tab:not(.active) .title'], img);
    await js('closeTab(activeId); 0'); await sleep(400);
  }
  await js(`settings.theme = 'dark'; applyTheme(); 0`);

  // Every background: the text of the new tab and of the tabs on the bar must stay readable
  await resetUI(); await goStart();
  for (const wp of ['aurora', 'grafite', 'noite', 'oceano', 'floresta', 'brasa', 'areia', 'nevoa']) {
    await js(`settings.wallpaper = '${wp}'; applyWallpaper(); 0`);
    await sleep(900);
    const img = await shot(`background-${wp}`);
    await contrast(S, `background ${wp}`, ['.fav-item .label', '.start-block h2', '#tabs .tab:not(.active) .title'], img);
  }
  await js(`settings.wallpaper = 'aurora'; applyWallpaper(); 0`);

  // Bar with many tabs, in a wide window and at the minimum width
  for (const width of [1360, 760]) {
    win.setBounds({ ...win.getBounds(), width });
    for (const count of [1, 6, 14, 30]) {
      await js(`while (tabs.length > ${count}) closeTab(tabs[tabs.length - 1].id);
        while (tabs.length < ${count}) newTab(START, false); activate(tabs[tabs.length - 1].id); 0`);
      await sleep(1200);
      const L = await js('__kt.toolbarLayout()');
      const bad = L.overlaps.length || L.outside.length || (L.hiddenTabs && !L.scrollable) || !L.activeVisible;
      record(S, `bar with ${count} tab(s) at ${width}px`, bad ? 'FAIL' : 'PASS',
        `${L.hiddenTabs} tab(s) outside the visible area${L.hiddenTabs ? (L.scrollable ? ' (strip scrolls)' : ' (no scrolling!)') : ''} · active tab ${L.activeWidth}px${L.activeVisible ? '' : ' (out of view!)'}${L.overlaps.length ? ' · overlap: ' + L.overlaps.join(', ') : ''}${L.outside.length ? ' · outside the window: ' + L.outside.join(', ') : ''}`);
      if (count === 30) await shot(`bar-30-tabs-${width}`);
    }
  }
  win.setBounds({ ...win.getBounds(), width: 1360 });
  await js(`while (tabs.length > 1) closeTab(tabs[tabs.length - 1].id); 0`);
  await sleep(500);
}

async function suiteNetwork() {
  const S = 'real sites';
  await resetUI(); await goStart();
  for (const url of ['https://pt.wikipedia.org/wiki/Brasil', 'https://github.com/electron/electron']) {
    await js(`newTab(${JSON.stringify(url)}, false); 0`);
    const t0 = Date.now();
    const ok = await until(() => js(`!active().loading`), 30000);
    record(S, `load ${url}`, ok ? 'INFO' : 'WARN', `${Date.now() - t0} ms`);
    await sleep(1500);
    const g = await guestOf();
    const pg = g.executeJavaScript(`(${MEASURE_SRC})(1300)`, true);
    await sleep(40);
    await scrollFor(g, 500, 400, 1100, -120);
    const st = stats(await pg);
    record(S, `scroll ${url}`, grade(st), fmt(st), st);
    await js('closeTab(activeId); 0'); await sleep(400);
  }
}

/* ───────────── Run ───────────── */
app.on('browser-window-created', (_e, w) => {
  if (win) return;
  win = w; wc = w.webContents;
  timings.created = Date.now() - T0;
  w.once('ready-to-show', () => { timings.readyToShow = Date.now() - T0; });
  wc.on('console-message', (e, level, message) => {
    const lv = e?.level ?? level; const msg = e?.message ?? message;
    if ((lv === 'error' || lv === 3) && !/ERR_BLOCKED_BY_CLIENT|Failed to load resource/.test(msg)) consoleErrors.push(msg);
  });
  // The opening animation starts when the UI gets the "ready" class: measure from there
  w.once('show', () => {
    wc.executeJavaScript(`new Promise((res) => {
      const go = () => (${MEASURE_SRC})(1000).then(res);
      if (document.body.classList.contains('ready')) go();
      else new MutationObserver((_, mo) => { if (document.body.classList.contains('ready')) { mo.disconnect(); go(); } })
        .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    })`).then((f) => { bootFrames = f; }).catch(() => {});
  });
});
app.on('render-process-gone', (_e, contents, details) => crashes.push(`${contents.getType()}: ${details.reason}`));
app.on('child-process-gone', (_e, details) => { if (details.reason !== 'clean-exit' && details.reason !== 'killed') crashes.push(`${details.type}: ${details.reason}`); });

app.whenReady().then(async () => {
  // No internet in the tests (stable results), except the local server — unless --net
  if (!NET) {
    const allow = (u) => /^(http:\/\/(127\.0\.0\.1|localhost)|file:|data:|blob:|devtools:|chrome)/.test(u);
    const block = (ses) => ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !allow(d.url) }));
    for (const ses of [session.defaultSession, session.fromPartition('persist:kona')]) block(ses);
    app.on('session-created', block);
  }
  ({ base } = await startServer());
  process.env.KONA_SUGGEST_URL = `${base}/complete/search`;
  const timeout = setTimeout(() => { record('harness', 'suite timeout', 'FAIL', 'the suite froze'); finish(); }, 8 * 60 * 1000);
  try {
    await until(() => wc, 20000);
    await until(() => js(`document.body.classList.contains('ready')`), 20000);
    timings.ready = Date.now() - T0;
    const d = screen.getDisplayMatching(win.getBounds());
    HZ = Math.round(d.displayFrequency) || 60; BUDGET = 1000 / HZ;
    record('environment', 'monitor', 'INFO', `${HZ} Hz · budget ${BUDGET.toFixed(1)} ms per frame · scale ${d.scaleFactor}`);
    // Kona always opens maximized; tests run in a fixed-size window (comparable results)
    record('startup', 'opens maximized', win.isMaximized() ? 'PASS' : 'FAIL');
    win.unmaximize(); await sleep(400);
    win.setBounds({ x: 40, y: 40, width: 1360, height: 860 }); await sleep(500);
    const gpu = app.getGPUFeatureStatus();
    record('environment', 'GPU acceleration', gpu.gpu_compositing.startsWith('enabled') ? 'PASS' : 'WARN', `compositing: ${gpu.gpu_compositing}, rasterization: ${gpu.rasterization}`);
    await injectHelpers();
    await sleep(1600); // the opening animation finishes
    if (want('abertura')) await suiteBoot();
    if (want('primeiras')) await suiteFirstOpens();
    if (PASS === 'cold') {
      if (want('paginas')) await suitePages();
      if (want('abas')) await suiteManyTabs();
      if (want('janela')) await suiteWindow();
      if (want('bugs')) await suiteBugs();
      if (want('endereco')) await suiteAddress();
      if (want('menu')) await suiteSidebar();
      if (want('biblioteca')) await suiteLibrary();
      if (want('configuracoes')) await suiteSettings();
      if (want('sugestoes')) await suiteOmnibox();
      if (want('perfis')) await suiteProfiles();
      if (want('visual')) await suiteVisual();
      if (NET) await suiteNetwork();
    }
  } catch (err) {
    record('harness', 'unexpected error in the suite', 'FAIL', err.stack.split('\n').slice(0, 3).join(' | '));
  }
  clearTimeout(timeout);
  finish();
});

function finish() {
  record('bugs', 'UI console errors', consoleErrors.length ? 'FAIL' : 'PASS', consoleErrors.slice(0, 5).join(' | '));
  record('bugs', 'crashed processes', crashes.length ? 'FAIL' : 'PASS', crashes.join(', '));
  fs.writeFileSync(path.join(OUT, `results-${PASS}.json`), JSON.stringify({ pass: PASS, hz: HZ, timings, results }, null, 2));
  app.exit(0);
}
