// Do Kona's background tabs know they are in the background? Chrome marks them hidden: the page sees
// visibilityState "hidden", requestAnimationFrame stops, and nothing is painted. Kona keeps up to 3 recent
// tabs and the neighbours painted (KEEP_RENDERED in app.js) and the rest "parked" (visibility: hidden).
// For each tab: its class, what the page sees, and how many animation frames it ran in 2 s.
//   node scripts/windows.js --run=tests/debug/bg-tabs.js
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-bgtabs-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    const js = (c) => w.webContents.executeJavaScript(c);
    await js("settings.sounds = false; settings.memorySaver = false; 0");
    // KONA_BG_REAL=1: heavy real pages instead of example.com (switching to a parked heavy page re-rasters it)
    const REAL = ['https://www.theverge.com/', 'https://www.bbc.com/news', 'https://github.com/electron/electron', 'https://www.nytimes.com/',
      'https://www.amazon.com/', 'https://en.wikipedia.org/wiki/History_of_the_Internet', 'https://stackoverflow.com/questions', 'https://www.youtube.com/'];
    const url = (i) => (process.env.KONA_BG_REAL ? REAL[i] : `https://example.com/?t=${i}`);
    await js(`navigate(active(), '${url(0)}'); 0`);
    for (let i = 1; i < 8; i++) { await js(`newTab('${url(i)}', false); 0`); await sleep(400); }
    await sleep(process.env.KONA_BG_REAL ? 20000 : 6000);
    const report = await js(`Promise.all(tabs.map(async (t, i) => ({ tab: i, active: t.id === activeId, cls: t.wv.className,
      seen: await t.wv.executeJavaScript("new Promise((r) => { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(() => r({ visibility: document.visibilityState, hidden: document.hidden, frames: n }), 2000); })") })))`);
    for (const r of report) console.log('R', JSON.stringify(r));
    // switching: time from activate() until the page paints a frame, for a painted tab and a parked one;
    // then the same with parked tabs as display: none (does the page see "hidden" then?)
    const PAINT = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now()))))";
    const switchTo = (i) => js(`(async () => { const t = tabs[${i}]; const t0 = performance.now(); activate(t.id);
      await new Promise((r) => setTimeout(r, 0)); await t.wv.executeJavaScript(${JSON.stringify(PAINT)}); return Math.round(performance.now() - t0); })()`);
    for (const mode of ['visibility', 'display']) {
      if (mode === 'display') await js("document.head.insertAdjacentHTML('beforeend', '<style>#views webview.parked { display: none !important; }</style>'); 0");
      const times = { painted: [], parked: [] };
      for (let k = 0; k < 6; k++) {
        await js('activate(tabs[7].id); 0'); await sleep(600);
        const hot = await js('tabs.findIndex((t) => t !== active() && t.wv && !t.wv.classList.contains("parked"))');
        if (hot >= 0) { times.painted.push(await switchTo(hot)); await sleep(600); } // none since only the active tab is painted
        await js('activate(tabs[7].id); 0'); await sleep(600);
        const cold = await js(`tabs.findIndex((t, i) => i < 5 && t.wv.classList.contains("parked"))`);
        times.parked.push(await switchTo(cold)); await sleep(600);
      }
      const seen = await js(`Promise.all(tabs.filter((t) => t.wv.classList.contains('parked')).map((t) => t.wv.executeJavaScript('document.visibilityState')))`);
      console.log('R', mode, 'switch ms', JSON.stringify(times), '· parked tabs see', JSON.stringify(seen));
    }
  } catch (e) { console.log('R FAILED', e.message); }
  app.exit(0);
});
