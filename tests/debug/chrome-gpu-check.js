// Does the benchmark count all of Chrome's video memory? Opens Chrome like tests/debug/benchmark.js (own profile,
// 10 tabs through /json/new), then lists every process holding dedicated GPU memory, and which the benchmark counts
// (the tree under the browser process, plus processes carrying the profile folder).
//   node scripts/windows.js --run=tests/debug/chrome-gpu-check.js   (KONA_CHROME_FLAGS='--enable-benchmarking': without Google's remote field trials)
const { app } = require('electron');
const { spawn, execFileSync } = require('child_process');
const os = require('os'); const path = require('path'); const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const EXE = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9351;
const PAGES = [
  'https://en.wikipedia.org/wiki/Web_browser', 'https://www.youtube.com/', 'https://github.com/electron/electron',
  'https://www.reddit.com/r/technology/', 'https://www.bbc.com/news', 'https://www.amazon.com/',
  'https://stackoverflow.com/questions', 'https://www.theverge.com/', 'https://docs.python.org/3/library/index.html',
  'https://www.nytimes.com/',
];
const powershell = (ps) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference='SilentlyContinue'; ${ps}`], { encoding: 'utf8', maxBuffer: 64e6 });
app.whenReady().then(async () => {
  const dir = path.join(os.tmpdir(), `kona-chrome-gpu-${process.pid}`);
  let child;
  try {
    child = spawn(EXE, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--start-maximized', '--new-window', ...(process.env.KONA_CHROME_FLAGS ? process.env.KONA_CHROME_FLAGS.split(' ') : []), 'about:blank'], { stdio: 'ignore' });
    let list; for (let i = 0; i < 200 && !list; i++) { await sleep(100); list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).catch(() => null); }
    const first = list.find((t) => t.type === 'page');
    for (const u of PAGES) await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(u)}`, { method: 'PUT' });
    await fetch(`http://127.0.0.1:${PORT}/json/close/${first.id}`);
    if (process.env.KONA_CHROME_VISIT) { // like a person (and wcv-proto.js): each tab in front for 1.5 s once loaded, the last one stays
      await sleep(8000);
      for (const t of (await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json())).filter((x) => x.type === 'page').reverse()) { await fetch(`http://127.0.0.1:${PORT}/json/activate/${t.id}`); await sleep(1500); }
    }
    await sleep(40000);
    const procs = JSON.parse(powershell('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress'));
    // the benchmark's set
    const set = new Set([child.pid]);
    for (const p of procs) if (p.CommandLine && p.CommandLine.toLowerCase().includes(dir.toLowerCase())) set.add(p.ProcessId);
    for (let grew = true; grew;) { grew = false; for (const p of procs) if (!set.has(p.ProcessId) && set.has(p.ParentProcessId)) { set.add(p.ProcessId); grew = true; } }
    const byPid = new Map(procs.map((p) => [p.ProcessId, p]));
    const rows = [].concat(JSON.parse(powershell(`(Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage').CounterSamples | Where-Object { $_.CookedValue -gt 1048576 } | ForEach-Object { @{ i = $_.InstanceName; v = $_.CookedValue } } | ConvertTo-Json -Compress`) || '[]'));
    let counted = 0; let chromeOutside = 0;
    for (const r of rows) {
      const pid = Number(/pid_(\d+)_/.exec(r.i)?.[1]); const p = byPid.get(pid); const mb = Math.round(r.v / 1048576);
      const type = /--type=([\w-]+)/.exec(p?.CommandLine || '')?.[1] || (p ? 'browser/other' : 'gone');
      const inSet = set.has(pid);
      if (inSet) counted += mb; else if (p?.Name?.toLowerCase() === 'chrome.exe') chromeOutside += mb;
      if (inSet || p?.Name?.toLowerCase() === 'chrome.exe') log(`${inSet ? 'COUNTED ' : 'outside '} pid ${pid} ${p?.Name} ${type} ${mb} MB${p?.CommandLine?.toLowerCase().includes(dir.toLowerCase()) ? ' (profile in cmdline)' : ''}`);
    }
    log('benchmark counts', counted, 'MB · chrome.exe outside the set', chromeOutside, 'MB');
    const tabs = (await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json())).filter((t) => t.type === 'page');
    log('tabs open:', tabs.length);
  } catch (e) { log('error', e.stack); }
  try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ }
  await sleep(1500);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* in use */ }
  app.exit(0);
});
