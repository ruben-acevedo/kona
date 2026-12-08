// Video memory with 10 tabs (182 MB against 69–80 MB in Chrome/Edge): measures the GPU dedicated memory of
// Kona's processes while turning suspects off one at a time, to find what holds it.
const os = require('os'); const path = require('path'); const { execFileSync } = require('child_process');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-gmem-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const PAGES = [
  'https://en.wikipedia.org/wiki/Web_browser', 'https://www.youtube.com/', 'https://github.com/electron/electron',
  'https://www.reddit.com/r/technology/', 'https://www.bbc.com/news', 'https://www.amazon.com/',
  'https://stackoverflow.com/questions', 'https://www.theverge.com/', 'https://docs.python.org/3/library/index.html',
  'https://www.nytimes.com/',
];
const SETTLE = Number(process.env.KONA_GMEM_SETTLE || 15000);
const powershell = (ps) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference='SilentlyContinue'; ${ps}`], { encoding: 'utf8' });
/** Dedicated GPU memory (MB) per process of this Kona, with the Electron process type. */
function gpuMem() {
  const types = new Map(app.getAppMetrics().map((m) => [m.pid, m.type]));
  const rx = `pid_(${[...types.keys()].join('|')})_`;
  const rows = JSON.parse(powershell(`(Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage').CounterSamples | Where-Object { $_.InstanceName -match '${rx}' } | ForEach-Object { @{ i = $_.InstanceName; v = $_.CookedValue } } | ConvertTo-Json -Compress`) || '[]');
  const by = {};
  for (const r of [].concat(rows)) { const pid = Number(/pid_(\d+)_/.exec(r.i)[1]); const t = types.get(pid); by[t] = (by[t] || 0) + r.v / 1048576; }
  const total = Object.values(by).reduce((s, v) => s + v, 0);
  return `${Math.round(total)} MB (${Object.entries(by).filter(([, v]) => v >= 1).map(([t, v]) => `${t} ${Math.round(v)}`).join(', ')})`;
}
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const wc = w.webContents; await sleep(3000);
    const js = (c) => wc.executeJavaScript(c, true);
    const step = async (label, code) => { if (code) await js(`${code}; 0`); await sleep(SETTLE); log(label.padEnd(44), gpuMem()); };
    await step('start page, no tabs loaded');
    await js(`navigate(active(), ${JSON.stringify(PAGES[0])}); 0`);
    await step('1 tab');
    for (const u of PAGES.slice(1)) { await js(`newTab(${JSON.stringify(u)}, false); 0`); await sleep(1500); }
    await step('10 tabs (as is)');
    await step('10 tabs (as is, again)');
    // Chromium's memory pressure signal on the parked pages: do they drop their GPU tiles?
    const ids = await js(`tabs.filter((t) => t.wv?.classList.contains('parked')).map((t) => t.wv.getWebContentsId())`);
    for (const id of ids) {
      const g = webContents.fromId(id);
      try { g.debugger.attach('1.3'); await g.debugger.sendCommand('Memory.simulatePressureNotification', { level: 'critical' }); g.debugger.detach(); } catch (e) { log('pressure failed', e.message); }
    }
    await step(`critical memory pressure on ${ids.length} parked tabs`);
    await step('10 tabs, parked webviews display:none', `document.head.insertAdjacentHTML('beforeend', '<style id=x1>#views webview.parked{display:none!important}</style>')`);
    await step('…and back to the new tab page', `newTab(START); 0`);
    await step('…and no tab thumbnails', `tabs.forEach((t) => { t.thumb = null; }); document.querySelectorAll('img').forEach((i) => { if (i.src.startsWith('data:image')) i.removeAttribute('src'); })`);
    await step('…and no glass (backdrop-filter off)', `document.head.insertAdjacentHTML('beforeend', '<style id=x2>*{backdrop-filter:none!important}</style>')`);
    await step('back to as is (styles removed)', `document.getElementById('x1').remove(); document.getElementById('x2').remove()`);
    await step('only the active tab left (9 closed)', `tabs.filter((t) => t !== active()).forEach((t) => closeTab(t.id, { force: true }))`);
  } catch (e) { log('error', e.stack); }
  app.exit(0);
});
