// Where does Kona lose MotionMark (half of Chrome's score)? Runs MotionMark in bare Electron, without Kona,
// in one of these modes (KONA_GPU_MODE):
//   window   the page straight in a BrowserWindow (Electron itself, no <webview>)
//   webview  the page in a <webview> filling a plain window (how Kona shows pages)
//   webviews the same, with 9 more <webview>s loaded underneath (like Kona with 10 tabs)
//   node scripts/windows.js --run=tests/debug/gpu-bisect.js   (KONA_GPU_MODE=window by default; ~5 min each)
//   KONA_GPU_FEATURES=SkiaGraphite also turns Chromium features on
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MODE = process.env.KONA_GPU_MODE || 'window';
// KONA_GPU_FEATURES=SkiaGraphite → the same, with Chromium features turned on (chrome://gpu showed Graphite on in Chrome, off in Electron)
if (process.env.KONA_GPU_FEATURES) app.commandLine.appendSwitch('enable-features', process.env.KONA_GPU_FEATURES);
const URL = 'https://browserbench.org/MotionMark1.3.1/';
const OTHERS = ['https://en.wikipedia.org/wiki/Web_browser', 'https://github.com/electron/electron', 'https://www.bbc.com/news',
  'https://stackoverflow.com/questions', 'https://www.theverge.com/', 'https://docs.python.org/3/library/index.html',
  'https://www.youtube.com/', 'https://www.amazon.com/', 'https://www.nytimes.com/'];

async function score(wc) {
  await new Promise((r) => (wc.isLoading() ? wc.once('did-stop-loading', r) : r()));
  await sleep(3000);
  await wc.executeJavaScript('benchmarkController.startBenchmark(); 0');
  for (const end = Date.now() + 900000; Date.now() < end; await sleep(2000)) {
    const s = await wc.executeJavaScript("parseFloat(document.querySelector('#results.selected .score')?.textContent) || 0").catch(() => 0);
    if (s) return s;
  }
  return null;
}

app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({ show: false, webPreferences: { webviewTag: MODE !== 'window' } });
    win.maximize(); win.show();
    let wc = win.webContents;
    if (MODE === 'window') await win.loadURL(URL);
    else {
      const guests = [];
      win.webContents.on('did-attach-webview', (_e, g) => guests.push(g));
      const under = MODE === 'webviews' ? OTHERS.map((u) => `<webview src="${u}" style="position:absolute;inset:0;z-index:0"></webview>`).join('') : '';
      await win.loadURL(`data:text/html,${encodeURIComponent(`<body style="margin:0">${under}<webview id="top" src="${URL}" style="position:absolute;inset:0;z-index:2"></webview></body>`)}`);
      while (guests.length < (MODE === 'webviews' ? 10 : 1)) await sleep(100);
      wc = guests.find((g) => g.getURL().startsWith(URL)) || guests.at(-1);
      if (MODE === 'webviews') await sleep(15000); // let the pages underneath finish loading
    }
    console.log('R', MODE, process.env.KONA_GPU_FEATURES || '', 'MotionMark', await score(wc), '·', (await app.getGPUFeatureStatus()).skia_graphite);
  } catch (e) { console.log('R', MODE, 'FAILED', e.message); }
  app.exit(0);
});
