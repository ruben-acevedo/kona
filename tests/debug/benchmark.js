// General benchmark: Kona compared with Chrome and Edge, the same method for the three.
// This script is only the driver (it does not load Kona): it opens each browser with a temporary
// profile and the Chromium remote debugging port, drives it over that port, and reads the process
// numbers from Windows (memory, CPU time, GPU counters).
//
//   KONA_RUN_TIMEOUT=7200000 node scripts/windows.js --run=tests/debug/benchmark.js      (about 1 h, PC idle)
//   KONA_BENCH_ONLY=startup,load   only some sections (startup idle load speedometer motionmark video scroll memory disk)
//   KONA_BENCH_BROWSERS=Kona,Chrome   only some browsers
//   KONA_BENCH_ONLY=shots   screenshots of SHOT_URL in each browser for the website's comparison (only when asked for by name)
//   KONA_BENCH_QUICK=1   short waits and 2 pages, to check that the script works (numbers mean nothing)
//
// shortcut: Kona here is the development copy (electron.exe + the app folder), not the installed build;
// measure the installed one once a release carries the same code.
// shortcut: the GPU counter names are the English ones; on a Windows in another language they come back empty.
const os = require('os'); const path = require('path'); const fs = require('fs');
const { spawn, execFileSync } = require('child_process');
const { app } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const QUICK = !!process.env.KONA_BENCH_QUICK;
const ONLY = process.env.KONA_BENCH_ONLY?.split(',');
const want = (s) => (ONLY ? ONLY.includes(s) : s !== 'shots');
const median = (a) => { const s = a.filter((x) => x != null && !Number.isNaN(x)).sort((x, y) => x - y); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
const round = (x, d = 0) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

const APP = path.join(__dirname, '..', '..');
const PAGES = [
  'https://en.wikipedia.org/wiki/Web_browser',
  'https://www.youtube.com/',
  'https://github.com/electron/electron',
  'https://www.reddit.com/r/technology/',
  'https://www.bbc.com/news',
  'https://www.amazon.com/',
  'https://stackoverflow.com/questions',
  'https://www.theverge.com/',
  'https://docs.python.org/3/library/index.html',
  'https://www.nytimes.com/',
].slice(0, QUICK ? 2 : 10);
const VIDEO = 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_30MB.mp4';
const LONG_PAGE = 'https://en.wikipedia.org/wiki/History_of_the_Internet';
const SHOT_URL = process.env.KONA_SHOT_URL || 'https://www.allrecipes.com/recipe/10813/best-chocolate-chip-cookies/';
const BROWSERS = [
  { name: 'Chrome', port: 9341, exe: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', install: 'C:\\Program Files\\Google\\Chrome\\Application' },
  { name: 'Edge', port: 9342, exe: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', install: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application' },
  { name: 'Kona', port: 9343, kona: true, adblock: true, exe: process.execPath, install: 'C:\\Program Files\\Kona' },
  { name: 'Kona (no blocker)', port: 9344, kona: true, adblock: false, exe: process.execPath, only: ['load'] },
].filter((b) => !process.env.KONA_BENCH_BROWSERS || process.env.KONA_BENCH_BROWSERS.split(',').includes(b.name));

// ---- Chromium remote debugging -------------------------------------------------------------
const getJson = async (port, p, method = 'GET') => (await fetch(`http://127.0.0.1:${port}${p}`, { method })).json();
function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url); let id = 0; const waiting = new Map(); const listeners = new Set();
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (!d.id) { for (const l of listeners) l(d); return; }
      const w = waiting.get(d.id); waiting.delete(d.id);
      if (w) d.error ? w.reject(new Error(d.error.message)) : w.resolve(d.result);
    };
    ws.onerror = () => reject(new Error(`no debugging socket at ${url}`));
    ws.onopen = () => resolve({
      send: (method, params = {}) => new Promise((res, rej) => { waiting.set(++id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method, params })); }),
      on: (f) => { listeners.add(f); return () => listeners.delete(f); },
      close: () => ws.close(),
    });
  });
}
async function evalIn(c, expression) {
  const r = await c.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
/** Polls the page until `expression` gives a value (benchmarks that take minutes). */
async function waitFor(c, expression, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(2000)) {
    const v = await evalIn(c, expression).catch(() => null);
    if (v) return v;
  }
  throw new Error(`no result after ${ms / 1000} s`);
}
const PAINTED = `new Promise((r) => { const go = () => requestAnimationFrame(() => requestAnimationFrame(() => r(1)));
  document.readyState === 'complete' ? go() : addEventListener('load', go); })`;

// ---- Windows process numbers ---------------------------------------------------------------
const powershell = (ps) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference='SilentlyContinue'; ${ps}`], { encoding: 'utf8', maxBuffer: 64e6 });
function snapshot() {
  const j = JSON.parse(powershell(`$p = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,KernelModeTime,UserModeTime;
    $m = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Select-Object IDProcess,WorkingSetPrivate;
    @{ p = $p; m = $m } | ConvertTo-Json -Depth 3 -Compress`));
  const mem = new Map(j.m.map((x) => [x.IDProcess, x.WorkingSetPrivate]));
  return j.p.map((x) => ({ ...x, priv: mem.get(x.ProcessId) || 0, cpu: (Number(x.KernelModeTime) + Number(x.UserModeTime)) / 1e7 }));
}
/** The browser's own processes: the tree under its main process, plus any carrying its profile folder. */
function processesOf(inst) {
  const procs = snapshot(); const set = new Set([inst.child.pid]); const exe = path.win32.basename(inst.b.exe).toLowerCase();
  for (const p of procs) if (p.CommandLine && p.CommandLine.toLowerCase().includes(inst.dir.toLowerCase())) set.add(p.ProcessId);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of procs) if (!set.has(p.ProcessId) && set.has(p.ParentProcessId)) { set.add(p.ProcessId); grew = true; }
  }
  return procs.filter((p) => set.has(p.ProcessId) && p.Name.toLowerCase() === exe);
}
/** Memory now, and CPU and GPU use averaged over `seconds`. CPU is % of one core; GPU is the sum of the engines' use. */
function sample(inst, seconds) {
  const before = processesOf(inst); const t0 = Date.now();
  const rx = `pid_(${before.map((p) => p.ProcessId).join('|')})_`;
  let gpu = {};
  try {
    gpu = JSON.parse(powershell(`$rx='${rx}';
      $u = Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -SampleInterval 1 -MaxSamples ${seconds} | ForEach-Object { ($_.CounterSamples | Where-Object { $_.InstanceName -match $rx } | Measure-Object CookedValue -Sum).Sum };
      $m = ((Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage').CounterSamples | Where-Object { $_.InstanceName -match $rx } | Measure-Object CookedValue -Sum).Sum;
      @{ util = ($u | Measure-Object -Average).Average; mem = $m } | ConvertTo-Json -Compress`));
  } catch { /* no GPU counters on this machine */ }
  const wall = (Date.now() - t0) / 1000;
  const after = new Map(processesOf(inst).map((p) => [p.ProcessId, p.cpu]));
  const cpu = before.reduce((s, p) => s + (after.has(p.ProcessId) ? after.get(p.ProcessId) - p.cpu : 0), 0);
  return {
    processes: before.length,
    memoryMB: round(before.reduce((s, p) => s + p.priv, 0) / 1048576),
    cpuPct: round((cpu / wall) * 100, 1),
    gpuPct: round(gpu.util, 1),
    gpuMemoryMB: round(gpu.mem / 1048576),
  };
}
const folderMB = (dir) => (fs.existsSync(dir) ? round(Number(powershell(`(Get-ChildItem -LiteralPath '${dir}' -Recurse -File -Force | Measure-Object Length -Sum).Sum`)) / 1048576) : null);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// ---- One browser open ----------------------------------------------------------------------
const open = new Set();
async function launch(b, dir) {
  const t0 = performance.now();
  const child = b.kona
    ? spawn(b.exe, [APP, `--remote-debugging-port=${b.port}`], { stdio: 'ignore', env: { ...process.env, KONA_USER_DATA: dir } })
    : spawn(b.exe, [`--remote-debugging-port=${b.port}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--start-maximized', '--new-window'], { stdio: 'ignore' });
  open.add(child.pid);
  const isTab = (t) => (b.kona ? t.type === 'webview' : t.type === 'page' && !/^(chrome-extension|devtools):/.test(t.url));
  let first; let upMs = 0;
  for (;;) {
    if (performance.now() - t0 > 60000) throw new Error(`${b.name} did not start`);
    try {
      const list = await getJson(b.port, '/json/list'); upMs ||= performance.now() - t0;
      first = list.find(b.kona ? (t) => t.url.includes('index.html') : isTab);
      if (first) break;
    } catch { /* not listening yet */ }
    await sleep(15);
  }
  const start = await connect(first.webSocketDebuggerUrl); // Kona: its interface; Chrome and Edge: the first tab
  // the start page can still be swapping documents (Chrome's new tab page); the evaluation is repeated on the new one
  for (let i = 0; ; i++) { try { await evalIn(start, PAINTED); break; } catch (e) { if (i > 100) throw e; await sleep(25); } }
  const inst = { b, dir, child, start, upMs, readyMs: performance.now() - t0 };
  const tabs = async () => (await getJson(b.port, '/json/list')).filter(isTab);
  const ui = (code) => evalIn(start, `${code}; 0`);
  /** A new tab in front, at about:blank, ready to be driven. */
  inst.tab = async () => {
    const had = new Set((await tabs()).map((t) => t.id)); let t;
    if (b.kona) {
      await ui("newTab('about:blank', true)");
      for (let i = 0; i < 200 && !t; i++) { await sleep(50); t = (await tabs()).find((x) => !had.has(x.id)); }
      if (!t) throw new Error('Kona did not create the tab');
    } else t = await getJson(b.port, `/json/new?${encodeURIComponent('about:blank')}`, 'PUT');
    const c = await connect(t.webSocketDebuggerUrl);
    await c.send('Page.enable'); await c.send('Network.enable'); await c.send('Network.setCacheDisabled', { cacheDisabled: true });
    return c;
  };
  /** Loads `urls` as the browser's tabs (the first in the tab it opened with, which stays in front). */
  inst.openAll = async ([url, ...rest]) => {
    if (b.kona) { await ui(`navigate(active(), ${JSON.stringify(url)})`); await ui(`${JSON.stringify(rest)}.forEach((u) => newTab(u, false))`); return; }
    await start.send('Page.navigate', { url });
    for (const u of rest) await getJson(b.port, `/json/new?${encodeURIComponent(u)}`, 'PUT');
    await getJson(b.port, `/json/activate/${first.id}`).catch(() => {});
  };
  /** Brings each tab to the front for 1.5 s, the first one last, as a person going through them: a tab never shown
   *  is never painted, and Chrome opening tabs in a burst measured 69 MB of video memory against ~310 once visited. */
  inst.visitAll = async () => {
    await sleep(8000); // pages load
    if (b.kona) {
      const n = await evalIn(start, 'tabs.length');
      for (let i = n - 1; i >= 0; i--) { await ui(`activate(tabs[${i}].id)`); await sleep(1500); }
      return;
    }
    const list = await tabs();
    for (const t of [...list.filter((x) => x.id !== first.id), list.find((x) => x.id === first.id)].filter(Boolean)) {
      await getJson(b.port, `/json/activate/${t.id}`).catch(() => {}); await sleep(1500);
    }
  };
  inst.version = async () => (await getJson(b.port, '/json/version'))['User-Agent'];
  inst.close = async () => {
    try { const c = await connect((await getJson(b.port, '/json/version')).webSocketDebuggerUrl); c.send('Browser.close').catch(() => {}); } catch { /* already closing */ }
    for (let i = 0; i < 50 && alive(child.pid); i++) await sleep(100);
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* it closed by itself */ }
    open.delete(child.pid);
    await sleep(2000);
  };
  if (b.kona) {
    await ui(`settings.sounds = false; settings.adblock = ${!!b.adblock}; saveSettings()`);
    // a new profile builds the blocker's engine from the lists; measuring before that would be measuring without it
    const engine = path.join(dir, 'adblock', 'engine.bin');
    for (let i = 0; b.adblock && i < 180 && !fs.existsSync(engine); i++) await sleep(1000);
    if (b.adblock && !fs.existsSync(engine)) log(b.name, 'WARNING: the blocker engine was not ready after 3 min');
  }
  return inst;
}

// ---- Sections ------------------------------------------------------------------------------
const TIMING = `new Promise((res) => { const n = performance.getEntriesByType('navigation')[0]; let lcp = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = Math.max(lcp, e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
  setTimeout(() => res({ load: n.loadEventEnd, lcp, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime || null }), 200); })`;
async function loadPage(c, url) {
  let requests = 0; let bytes = 0;
  const off = c.on((m) => { if (m.method === 'Network.loadingFinished') { requests++; bytes += m.params.encodedDataLength; } });
  const loaded = new Promise((res) => { const stop = c.on((m) => { if (m.method === 'Page.loadEventFired') { stop(); res(true); } }); setTimeout(() => { stop(); res(false); }, 30000); });
  await c.send('Page.navigate', { url });
  const ok = await loaded; await sleep(2500);
  const t = await evalIn(c, TIMING).catch(() => ({}));
  off();
  return { ok, requests, mb: bytes / 1048576, ...t };
}
async function pageLoads(c) {
  const runs = {};
  for (let round_ = 0; round_ < (QUICK ? 1 : 3); round_++) for (const url of PAGES) (runs[url] ||= []).push(await loadPage(c, url));
  const sites = Object.values(runs).map((r) => ({ lcp: median(r.map((x) => x.lcp || null)), load: median(r.map((x) => (x.ok ? x.load : null))), requests: median(r.map((x) => x.requests)), mb: median(r.map((x) => x.mb)) }));
  return {
    lcpMs: round(median(sites.map((s) => s.lcp))), loadMs: round(median(sites.map((s) => s.load))),
    requests: round(sites.reduce((s, x) => s + x.requests, 0)), megabytes: round(sites.reduce((s, x) => s + x.mb, 0), 1),
    timedOut: Object.values(runs).flat().filter((x) => !x.ok).length,
  };
}
async function speedometer(c) {
  await c.send('Page.navigate', { url: 'https://browserbench.org/Speedometer3.1/?startAutomatically=true' });
  return Number(await waitFor(c, "location.hash === '#summary' && parseFloat(document.querySelector('#result-number')?.textContent)", 600000));
}
async function motionmark(c) {
  await loadPage(c, 'https://browserbench.org/MotionMark1.3.1/');
  await evalIn(c, 'benchmarkController.startBenchmark(); 0');
  return Number(await waitFor(c, "parseFloat(document.querySelector('#results.selected .score')?.textContent)", 900000));
}
async function video(c, inst) {
  await c.send('Page.navigate', { url: VIDEO }); await sleep(3000);
  const quality = "(() => { const q = document.querySelector('video').getVideoPlaybackQuality(); return { total: q.totalVideoFrames, dropped: q.droppedVideoFrames }; })()";
  await evalIn(c, "(async () => { const v = document.querySelector('video'); v.muted = true; v.loop = true; await v.play(); })()");
  await sleep(4000);
  const a = await evalIn(c, quality); const use = sample(inst, QUICK ? 5 : 20); const b = await evalIn(c, quality);
  return { frames: b.total - a.total, droppedFrames: b.dropped - a.dropped, cpuPct: use.cpuPct, gpuPct: use.gpuPct };
}
async function scroll(c) {
  await loadPage(c, LONG_PAGE);
  await evalIn(c, 'window.__f = []; (function tick(last) { requestAnimationFrame((now) => { __f.push(now - last); tick(now); }); })(performance.now()); 0');
  await c.send('Input.synthesizeScrollGesture', { x: 600, y: 400, yDistance: -15000, speed: 3000 });
  const f = (await evalIn(c, '__f')).slice(2); const usual = median(f);
  return { fps: round(1000 / (f.reduce((s, x) => s + x, 0) / f.length), 1), lateFrames: f.filter((x) => x > usual * 1.5).length, frames: f.length };
}

/** The same page at the same size: Kona at its real tab size (a webview can't be resized by emulation: it tiles),
 *  then Chrome and Edge emulating that size. Run Kona first (KONA_BENCH_BROWSERS=Kona), then Chrome,Edge. */
const SHOT_SIZE = path.join(os.tmpdir(), 'kona-shot-size.json');
async function shots(c, b) {
  if (b.kona) fs.writeFileSync(SHOT_SIZE, JSON.stringify(await evalIn(c, '({ width: innerWidth, height: innerHeight, deviceScaleFactor: devicePixelRatio })')));
  else await c.send('Emulation.setDeviceMetricsOverride', { ...JSON.parse(fs.readFileSync(SHOT_SIZE, 'utf8')), mobile: false });
  await loadPage(c, SHOT_URL); await sleep(12000);
  const out = {};
  for (const y of [0, 1400]) {
    await evalIn(c, `scrollTo(0, ${y}); 0`); await sleep(6000);
    const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(os.tmpdir(), `kona-shot-${b.name.replace(/\W+/g, '')}-${y}.png`);
    fs.writeFileSync(file, Buffer.from(data, 'base64')); out[y] = file;
  }
  return out;
}

async function run(b) {
  const r = { browser: b.name }; const does = (s) => want(s) && (!b.only || b.only.includes(s));
  const dir = path.join(os.tmpdir(), `kona-bench-${b.name.replace(/\W+/g, '')}-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  const part = async (name, f) => { if (!does(name)) return; try { r[name] = await f(); } catch (e) { r[name] = { error: e.message }; } log(b.name, name, JSON.stringify(r[name])); };
  let inst = await launch(b, dir); // the first opening creates the profile (and, in Kona, the blocker's engine)
  r.version = await inst.version(); r.firstRunMs = round(inst.readyMs);
  try {
    await part('startup', async () => {
      const times = [];
      for (let i = 0; i < (QUICK ? 1 : 3); i++) { await inst.close(); inst = await launch(b, dir); times.push(inst); }
      return { processUpMs: round(median(times.map((t) => t.upMs))), readyMs: round(median(times.map((t) => t.readyMs))) };
    });
    await part('idle', async () => { await sleep(QUICK ? 3000 : 20000); return sample(inst, QUICK ? 5 : 30); }); // the start page alone
    await part('shots', async () => shots(await inst.tab(), b));
    if (['load', 'speedometer', 'motionmark', 'video', 'scroll'].some(does)) {
      const c = await inst.tab();
      await part('load', () => pageLoads(c));
      await part('speedometer', () => speedometer(c));
      await part('motionmark', () => motionmark(c));
      await part('video', () => video(c, inst));
      await part('scroll', () => scroll(c));
    }
    await part('memory', async () => {
      const out = {};
      for (const n of [1, PAGES.length]) {
        await inst.close(); inst = await launch(b, dir);
        await inst.openAll(PAGES.slice(0, n)); await inst.visitAll(); await sleep(QUICK ? 8000 : 40000);
        out[`tabs${n}`] = sample(inst, QUICK ? 5 : 30);
      }
      return out;
    });
  } finally { await inst.close(); }
  await part('disk', async () => ({ installedMB: b.install ? folderMB(b.install) : null, profileMB: folderMB(dir) }));
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* a file still in use */ }
  return r;
}

app.whenReady().then(async () => {
  const results = [];
  try {
    for (const b of BROWSERS) {
      if (!fs.existsSync(b.exe)) { log(b.name, 'not found at', b.exe); continue; }
      try { results.push(await run(b)); } catch (e) { log(b.name, 'FAILED:', e.message); results.push({ browser: b.name, error: e.message }); }
    }
    const file = path.join(os.tmpdir(), 'kona-benchmark.json');
    fs.writeFileSync(file, JSON.stringify(results, null, 2));
    log('results in', file);
    console.log('RESULT', JSON.stringify(results));
  } finally {
    for (const pid of open) try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ }
    app.exit(0);
  }
});
