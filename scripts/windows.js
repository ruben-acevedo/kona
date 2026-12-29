// Runs native Kona on Windows from WSL.
// Under WSLg, the window is streamed to Windows (like a remote desktop) and
// resizing stutters. Native on Windows, Windows itself handles the window:
// resizing is smooth and maximize/snap get the system animations.
//
// What it does: downloads (once) Electron for Windows, copies the app to
// %LOCALAPPDATA%\Kona-dev\app and opens electron.exe. No Node needed on Windows.
//
//   npm run windows                 → opens the app on Windows
//   npm run test:windows            → runs the native test suite on Windows
//                                     (report in tests/output-windows/report.md)
//   npm run test:windows -- --net   → includes real sites
//   npm run test:windows -- --only=configuracoes → only some suites (per-feature test; only the cold pass)
//   node scripts/windows.js --run=tests/debug/x.js → runs a standalone (diagnostic) script on Windows' Electron
//   Tests run muted (sounds still play and are logged, just not heard); add --sound to hear them
const { execFileSync, spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const electronWin = require('./electron-win'); // castLabs' Electron (with Widevine)
const version = electronWin.VERSION;

function winToWsl(p) {
  return execFileSync('wslpath', ['-u', p], { encoding: 'utf8' }).trim();
}
function wslToWin(p) {
  return execFileSync('wslpath', ['-w', p], { encoding: 'utf8' }).trim();
}

const localAppData = execFileSync('cmd.exe', ['/c', 'echo %LOCALAPPDATA%'], { cwd: '/mnt/c', encoding: 'utf8' }).trim();
const base = path.join(winToWsl(localAppData), 'Kona-dev');
const electronDir = path.join(base, `electron-${version}`);
const electronExe = path.join(electronDir, 'electron.exe');
// tests use a separate copy, so they don't touch a Kona that's open
const RUN = (process.argv.find((a) => a.startsWith('--run=')) || '').slice(6);
const MUTE = process.argv.includes('--sound') ? [] : ['--mute-audio'];
const appDir = path.join(base, process.argv.includes('--test') || RUN ? 'app-test' : 'app');

async function ensureElectron() {
  await electronWin.ensure(base);
}

const SKIP_MODULES = new Set(['electron', '@electron', '@electron-internal', '.bin', '.package-lock.json']);

function syncApp() {
  // node_modules takes over a minute to copy: it stays while npm has installed nothing new (the stamp is written last,
  // so a copy cut halfway is done again)
  const modules = path.join(appDir, 'node_modules'), stamp = path.join(appDir, 'node_modules.json');
  const installed = fs.readFileSync(path.join(ROOT, 'node_modules', '.package-lock.json'), 'utf8');
  const keep = fs.existsSync(modules) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === installed;
  fs.mkdirSync(appDir, { recursive: true });
  for (const f of fs.readdirSync(appDir)) if (!keep || !f.startsWith('node_modules')) fs.rmSync(path.join(appDir, f), { recursive: true, force: true });
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(appDir, 'package.json'));
  for (const d of ['main', 'preload', 'renderer', 'assets']) fs.cpSync(path.join(ROOT, d), path.join(appDir, d), { recursive: true });
  if (!keep) {
    for (const m of fs.readdirSync(path.join(ROOT, 'node_modules'))) {
      if (SKIP_MODULES.has(m)) continue;
      fs.cpSync(path.join(ROOT, 'node_modules', m), path.join(modules, m), { recursive: true, dereference: true });
    }
    fs.writeFileSync(stamp, installed);
  }
  // the test suite goes along (without old results or diagnostics)
  fs.cpSync(path.join(ROOT, 'tests'), path.join(appDir, 'tests'), {
    recursive: true,
    filter: (src) => !/[\\/]tests[\\/](output|output-windows)([\\/]|$)/.test(src),
  });
}

function runTests() {
  const args = process.argv.slice(2);
  const out = path.join(base, 'test-output');
  const local = path.join(ROOT, 'tests', 'output-windows');
  fs.rmSync(out, { recursive: true, force: true });
  fs.rmSync(local, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const passes = [];
  const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
  require('../tests/suites').checkOnly(only);
  for (const pass of only ? ['cold'] : ['cold', 'warm']) {
    console.log(`\n━━━ Windows · pass “${pass}” ━━━`);
    const env = {
      ...process.env,
      KONA_TEST_PASS: pass,
      KONA_TEST_OUT: out,
      KONA_TEST_PROFILE: path.join(out, 'profile'),
      KONA_TEST_NET: args.includes('--net') ? '1' : '0',
      KONA_TEST_UPDATE_BASELINE: args.includes('--update-baseline') ? '1' : '0',
      KONA_TEST_ONLY: only,
      // /p converts WSL paths to Windows paths
      WSLENV: 'KONA_TEST_PASS:KONA_TEST_OUT/p:KONA_TEST_PROFILE/p:KONA_TEST_NET:KONA_TEST_UPDATE_BASELINE:KONA_TEST_ONLY',
    };
    spawnSync(electronExe, [...MUTE, wslToWin(path.join(appDir, 'tests', 'harness.js'))], { cwd: electronDir, env, stdio: ['ignore', 'inherit', 'ignore'] });
    killLeftovers();
    const file = path.join(out, `results-${pass}.json`);
    passes.push(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))
      : { pass, results: [{ pass, suite: 'harness', name: 'the pass produced no results', status: 'FAIL', detail: '' }] });
  }
  fs.mkdirSync(local, { recursive: true });
  if (fs.existsSync(path.join(out, 'screens'))) fs.cpSync(path.join(out, 'screens'), path.join(local, 'screens'), { recursive: true });
  const winBaseline = path.join(appDir, 'tests', 'baseline', 'win32');
  if (fs.existsSync(winBaseline)) fs.cpSync(winBaseline, path.join(ROOT, 'tests', 'baseline', 'win32'), { recursive: true });
  const { buildReport } = require('./report');
  const { pass, warn, fail } = buildReport(passes, path.join(local, 'report.md'), 'Native Windows');
  console.log(`\n${pass} ok · ${warn} warnings · ${fail} failures — report in tests/output-windows/report.md`);
  process.exit(fail ? 1 : 0);
}

// ends leftover test processes (only those from the app-test folder; the Kona in use isn't touched)
function killLeftovers() {
  const dir = wslToWin(appDir).replace(/'/g, "''");
  spawnSync('powershell.exe', ['-NoProfile', '-Command',
    `Get-CimInstance Win32_Process -Filter "name='electron.exe'" | Where-Object { $_.CommandLine -like '*${dir}*' } | ForEach-Object { taskkill /F /T /PID $_.ProcessId | Out-Null }`],
  { cwd: '/mnt/c', stdio: 'ignore' });
}

// The profile each standalone script makes in Windows' temp folder (~120 MB) is named after its process or the time, so none is ever used
// again. Only folders: screenshots and results are files, or folders without a number, and stay.
const tempFolder = () => winToWsl(execFileSync('cmd.exe', ['/c', 'echo %TEMP%'], { cwd: '/mnt/c', encoding: 'utf8' }).trim());
const throwaways = (temp) => fs.readdirSync(temp, { withFileTypes: true }).filter((e) => e.isDirectory() && /^(kona|memcmp)-.+-\d+$/.test(e.name)).map((e) => e.name);
async function removeProfile(dir) {
  for (let tries = 15; ; tries--) { // Windows may hold its files for a moment, and rmSync's own retries leave out the EACCES that WSL gives then
    try { fs.rmSync(dir, { recursive: true, force: true }); return; }
    catch (err) {
      if (!tries) { console.error(`[windows.js] ${path.basename(dir)} is still in use and stays in the temp folder (${err.code}).`); return; }
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

(async () => {
  if (RUN && spawnSync(process.execPath, ['--check', path.join(ROOT, RUN)], { stdio: 'inherit' }).status) process.exit(1); // else Electron stops on an error dialog, waiting for a click
  await ensureElectron();
  if (RUN) {
    syncApp();
    // KONA_* variables from WSL go along to the script (e.g. KONA_PROBE_MODE)
    const pass = Object.keys(process.env).filter((k) => k.startsWith('KONA_'));
    const env = { ...process.env, WSLENV: [process.env.WSLENV, ...pass].filter(Boolean).join(':') };
    // time limit: a script that fails halfway doesn't reach app.exit and stays alive with hidden windows
    const temp = tempFolder(), before = new Set(throwaways(temp));
    process.on('SIGINT', () => {}); // Ctrl+C ends the script, and the cleanup below still runs
    const limit = Number(process.env.KONA_RUN_TIMEOUT) || 300000;
    const r = spawnSync(electronExe, [...MUTE, wslToWin(path.join(appDir, RUN))], { cwd: electronDir, env, stdio: ['ignore', 'inherit', 'inherit'], timeout: limit });
    if (r.error?.code === 'ETIMEDOUT') console.error(`\n[windows.js] ${RUN} took over ${limit / 1000}s; stopping.`);
    killLeftovers();
    for (const n of throwaways(temp)) if (!before.has(n)) await removeProfile(path.join(temp, n));
    process.exit(r.status ?? 1);
  }
  if (process.argv.includes('--test')) {
    console.log('Copying app and tests to', wslToWin(appDir));
    syncApp();
    runTests();
    return;
  }
  console.log('Copiando o app para', wslToWin(appDir));
  syncApp();
  // Development Kona's data in %APPDATA%\Kona-dev, separate from the installed Kona
  // (%APPDATA%\Kona), which encrypts its cookies. The 1st time, copies the data that already existed.
  const appData = winToWsl(execFileSync('cmd.exe', ['/c', 'echo %APPDATA%'], { cwd: '/mnt/c', encoding: 'utf8' }).trim());
  const devData = path.join(appData, 'Kona-dev');
  const oldData = path.join(appData, 'Kona');
  if (!fs.existsSync(devData) && fs.existsSync(oldData)) {
    console.log('Copying the current data to', wslToWin(devData), '(only this once)…');
    fs.cpSync(oldData, devData, { recursive: true, force: false, errorOnExist: false });
  }
  const child = spawn(electronExe, [wslToWin(appDir)], {
    cwd: electronDir, // Windows folder, avoids the UNC path warning
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, KONA_USER_DATA: wslToWin(devData), WSLENV: [process.env.WSLENV, 'KONA_USER_DATA'].filter(Boolean).join(':') },
  });
  child.unref();
  console.log('Kona aberto no Windows.');
})().catch((err) => {
  console.error('Failed to open on Windows:', err.message);
  process.exit(1);
});
