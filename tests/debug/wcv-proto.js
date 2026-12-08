// Throwaway prototype: does WebContentsView free the video memory of background tabs, where <webview> doesn't?
// Bare Electron (no Kona UI), 10 real pages, in one of two modes (KONA_PROTO):
//   webview  10 <webview>s in one window; the background ones visibility:hidden (how Kona parks tabs)
//   wcv      10 WebContentsViews; only the active one attached to the window (how Chrome hides background tabs)
// Each tab is shown once (as a person going through them), then the last one stays active.
//   KONA_PROTO=wcv node scripts/windows.js --run=tests/debug/wcv-proto.js
const { app, BrowserWindow, BaseWindow, WebContentsView } = require('electron');
const { execFileSync } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const MODE = process.env.KONA_PROTO || 'webview';
const PAGES = [
  'https://en.wikipedia.org/wiki/Web_browser', 'https://www.youtube.com/', 'https://github.com/electron/electron',
  'https://www.reddit.com/r/technology/', 'https://www.bbc.com/news', 'https://www.amazon.com/',
  'https://stackoverflow.com/questions', 'https://www.theverge.com/', 'https://docs.python.org/3/library/index.html',
  'https://www.nytimes.com/',
];
const powershell = (ps) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference='SilentlyContinue'; ${ps}`], { encoding: 'utf8' });
function gpuMB() {
  const rx = `pid_(${app.getAppMetrics().map((m) => m.pid).join('|')})_`;
  return Math.round(Number(powershell(`((Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage').CounterSamples | Where-Object { $_.InstanceName -match '${rx}' } | Measure-Object CookedValue -Sum).Sum`)) / 1048576);
}
const hiddenCount = async (wcs) => {
  const v = await Promise.all(wcs.map((g) => Promise.race([g.executeJavaScript('document.visibilityState'), sleep(2000).then(() => 'timeout')]).catch(() => '?')));
  return `${v.filter((x) => x === 'hidden').length}/${v.length} hidden`;
};

app.whenReady().then(async () => {
  try {
    let show; let guests;
    if (MODE === 'wcv') {
      const win = new BaseWindow({ width: 1600, height: 1000 }); win.maximize();
      const fit = (v) => { const b = win.getContentBounds(); v.setBounds({ x: 0, y: 0, width: b.width, height: b.height }); };
      const views = PAGES.map((u) => { const v = new WebContentsView(); v.webContents.loadURL(u); return v; });
      let cur = null;
      show = (i) => { if (cur) win.contentView.removeChildView(cur); cur = views[i]; fit(cur); win.contentView.addChildView(cur); };
      guests = views.map((v) => v.webContents);
    } else {
      const win = new BrowserWindow({ show: false, webPreferences: { webviewTag: true } }); win.maximize(); win.show();
      const list = [];
      win.webContents.on('did-attach-webview', (_e, g) => list.push(g));
      const tags = PAGES.map((u, i) => `<webview id="t${i}" src="${u}" style="position:absolute;inset:0;visibility:hidden"></webview>`).join('');
      await win.loadURL(`data:text/html,${encodeURIComponent(`<body style="margin:0;background:#111">${tags}</body>`)}`);
      while (list.length < PAGES.length) await sleep(100);
      show = (i) => win.webContents.executeJavaScript(`document.querySelectorAll('webview').forEach((w, k) => { w.style.visibility = k === ${i} ? 'visible' : 'hidden'; }); 0`);
      guests = list;
    }
    await sleep(8000); // pages load
    for (let i = 0; i < PAGES.length; i++) { await show(i); await sleep(1500); }
    const others = guests.filter((_g, i) => i !== PAGES.length - 1); // the last one is the active tab
    for (let k = 1; k <= 4; k++) { await sleep(15000); log(`${MODE.padEnd(8)} 10 tabs, ${k * 15}s after:`, `${gpuMB()} MB ·`, await hiddenCount(others)); }
    await show(0); await sleep(1500); log(`${MODE.padEnd(8)} switch back to tab 1:`, `${gpuMB()} MB`);
  } catch (e) { log('error', e.stack); }
  app.exit(0);
});
