// How long the toolbar takes to get the page's color: from the moment the page changes to the moment the bar is told
// its new color (its fade comes after). Median of a few rounds; run it before and after touching page-tint/sampleBar.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-bar-speed-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROUNDS = 7;
const lines = Array.from({ length: 200 }, (_, i) => `<p style="margin:0;font:16px sans-serif">${i}. Lorem ipsum dolor sit amet</p>`).join('');
const header = (bg) => `<header id="h" style="position:sticky;top:0;height:60px;background:${bg}"></header>`;
const page = (body) => `data:text/html,${encodeURIComponent(`<body style="margin:0;background:#ffffff">${body}`)}`;
app.whenReady().then(async () => {
  try {
    let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
    await sleep(3000);
    const js = (c) => wc.executeJavaScript(c, true);
    const site = () => webContents.getAllWebContents().find((x) => x.getType() === 'webview' && !x.isDestroyed() && x.getURL().startsWith('data:'));
    await js(`settings.sounds = false; window.__log = []; window.__caps = 0;
      { const f = setBarColor; window.setBarColor = (t, c) => { const was = t.bar?.color; f(t, c); if (t.bar?.color !== was) __log.push([Date.now(), t.bar.color]); }; } 0`);
    const open = async (body) => { await js(`navigate(active(), ${JSON.stringify(page(body))}); 0`); await sleep(4500); };
    const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    // runs `code` in the page and waits for the bar to be told `want`
    const time = async (code, want) => {
      await js('__log.length = 0; 0');
      const t0 = await site().executeJavaScript(`{ const t = Date.now(); ${code}; t }`);
      for (let i = 0; i < 300; i++) { const hit = (await js('__log')).find((l) => l[1] === want); if (hit) return hit[0] - t0; await sleep(10); }
      return 9999;
    };
    const run = async (name, a, b) => {
      const out = [];
      for (let i = 0; i < ROUNDS; i++) { for (const [code, want] of [a, b]) { await sleep(700 + i * 137); out.push(await time(code, want)); } }
      console.log('R', name, 'median', median(out), 'ms · worst', out.at(-1), 'ms');
    };
    await open(header('#c0392b') + lines);
    await run('theme switch, no scroll', [`document.body.className='x'; h.style.background='#101418'`, '#101418'], [`document.body.className=''; h.style.background='#c0392b'`, '#c0392b']);
    await run('header change on scroll', [`h.style.background='#101418'; scrollTo(0,900)`, '#101418'], [`h.style.background='#c0392b'; scrollTo(0,400)`, '#c0392b']);
    await open(header('linear-gradient(#146b4f,#146b4f)') + lines);
    await run('image header on scroll', [`h.style.background='linear-gradient(#222266,#222266,#222266)'; scrollTo(0,900)`, '#222266'], [`h.style.background='linear-gradient(#146b4f,#146b4f)'; scrollTo(0,400)`, '#146b4f']);
    // the capture itself, by stage
    console.log('R capture stages', await js(`(async () => {
      const t = active(), med = (a) => a.sort((x, y) => x - y)[a.length >> 1].toFixed(1), cap = [], dec = [], px = [];
      for (let i = 0; i < 15; i++) {
        const a = performance.now(); const shot = await t.wv.capturePage({ x: 0, y: 0, width: t.wv.clientWidth, height: 4 });
        const b = performance.now(); const pic = new Image(); pic.src = shot.toDataURL(); await pic.decode();
        const c = performance.now(); const cv = document.createElement('canvas'); cv.width = pic.naturalWidth; cv.height = pic.naturalHeight;
        const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(pic, 0, 0); dominantColor(cx.getImageData(0, 0, cv.width, cv.height).data);
        const d = performance.now(); cap.push(b - a); dec.push(c - b); px.push(d - c); await new Promise((r) => setTimeout(r, 50));
      }
      return 'capture ' + med(cap) + ' · png ' + med(dec) + ' · pixels ' + med(px) + ' ms';
    })()`));
    // a page opening over another: from its first paint to the bar's color
    const first = [];
    for (let i = 0; i < ROUNDS; i++) {
      const c = i % 2 ? '#123a5a' : '#5a3a12';
      await js(`__log.length = 0; navigate(active(), ${JSON.stringify(page(header(c) + lines))}); 0`); await sleep(2500);
      const fp = await site().executeJavaScript(`performance.timeOrigin + performance.getEntriesByType('paint')[0].startTime`);
      const hit = (await js('__log')).find((l) => l[1] === c);
      first.push(hit ? Math.round(hit[0] - fp) : 9999);
    }
    console.log('R page opening, from first paint: median', median(first), 'ms · worst', first.at(-1), 'ms');
    app.exit(0);
  } catch (e) { console.log('R ERROR', e?.stack || e); app.exit(1); }
});
