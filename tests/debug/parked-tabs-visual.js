// What parking background tabs changes on screen:
// 1. the screen share picker ("Kona tab"): how many tabs come with a thumbnail;
// 2. switching to a parked tab: frames captured right after the switch, looking for a blank (white) flash.
//    The pages are dark, so a white frame stands out.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-ptv-${process.pid}`);
const startServer = require('../fixtures/server');
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const OUT = path.join(__dirname, '..', 'output-windows'); fs.mkdirSync(OUT, { recursive: true });
app.whenReady().then(async () => {
  try {
    const { base } = await startServer();
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const wc = w.webContents; await sleep(3000);
    wc.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) log('console:', e.message); });
    const js = (c) => wc.executeJavaScript(c, true);
    // 6 dark pages (http, so the share picker lists them)
    const page = (n) => `${base}/text?dark=${n}`;
    await js(`navigate(active(), ${JSON.stringify(page(0))}); 0`); await sleep(1200);
    for (let n = 1; n < 6; n++) { await js(`newTab(${JSON.stringify(page(n))}); 0`); await sleep(1500); }
    // every tab dark and visited once (as a person would), so each had its turn as the active tab
    for (let i = 0; i < 6; i++) {
      await js(`activate(tabs[${i}].id); 0`); await sleep(900);
      await js(`active().wv.executeJavaScript("document.documentElement.style.background = '#111'; document.body.style.background = '#111'; document.body.style.color = '#ddd'"); 0`);
      await sleep(900); // captureThumb runs 700 ms after the switch
    }

    // 1. share picker, "Kona tab"
    wc.send('share:pick', { id: 'test', origin: 'https://meet.example.com' });
    await sleep(600);
    await js(`switchShareKind('tab'); 0`); await sleep(2500);
    const share = await js(`({ items: document.querySelectorAll('#share-grid .share-item').length, withThumb: document.querySelectorAll('#share-grid .share-item .share-thumb img').length, parked: tabs.filter((t) => t.wv?.classList.contains('parked')).length })`);
    log('share picker (Kona tab):', JSON.stringify(share));
    fs.writeFileSync(path.join(OUT, 'share-tabs.png'), (await wc.capturePage()).toPNG());
    await js(`share.req = null; closeSheet('#share-sheet'); 0`); await sleep(800);

    // 2. switch to parked tabs, sample the page area right after
    const area = await js(`(() => { const r = document.getElementById('views').getBoundingClientRect(); return { x: Math.round(r.x + r.width * 0.3), y: Math.round(r.y + r.height * 0.6), width: Math.round(r.width * 0.4), height: Math.round(r.height * 0.3) }; })()`);
    const brightness = (img) => { const b = img.toBitmap(); let s = 0; for (let i = 0; i < b.length; i += 4) s += (b[i] + b[i + 1] + b[i + 2]) / 3; return Math.round(s / (b.length / 4)); };
    let worst = 0;
    for (const target of [0, 3, 1, 4, 2, 5]) {
      await js(`activate(tabs[${target}].id); 0`);
      const t0 = Date.now(); const samples = [];
      while (Date.now() - t0 < 500) { const img = await wc.capturePage(area); samples.push(`${Date.now() - t0}ms:${brightness(img)}`); worst = Math.max(worst, brightness(img)); }
      log(`switch → tab ${target}:`, samples.join(' '));
      await sleep(700);
    }
    log('brightest sample (0 black … 255 white; dark page ≈ 17–40):', worst);
  } catch (e) { log('error', e.stack); }
  app.exit(0);
});
