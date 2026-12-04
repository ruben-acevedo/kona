// Site tabs: does the bar take the page's top color and the matching tone? (screenshots in tests/output/bar-tint-*.png)
const os = require('os'); const path = require('path'); const fs = require('fs');
const OUT = path.join(__dirname, '..', 'output'); fs.mkdirSync(OUT, { recursive: true });
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-bar-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  await sleep(3000);
  const js = (c) => wc.executeJavaScript(c, true);
  let ok = true;
  for (const [name, bg, tone] of [['dark', 'linear-gradient(90deg,%23003d32,%2304734b)', 'tone-dark'], ['light', '%23ffe08a', 'tone-light']]) {
    await js(`settings.sounds = false; navigate(active(), 'data:text/html,<body style="margin:0;height:100vh;background:${bg}">'); 0`);
    await sleep(3500);
    const r = await js(`({ cls: $('#toolbar').className, img: $$('#bar-skin .in').length, pending: !!active().pending })`);
    const tinted = r.cls.includes('site-tint') && r.cls.includes(tone) && r.img === 1 && !r.pending;
    // no seam: the bar's last row has the page's first row's color
    let seam = 0; // at several columns: a gradient has to continue column by column
    for (const x of [20, 300, 700, 1000, 1340]) {
      const px = (await wc.capturePage({ x, y: 51, width: 1, height: 2 })).toBitmap();
      seam = Math.max(seam, ...[0, 1, 2].map((i) => Math.abs(px[i] - px[i + 4])));
    }
    const pass = tinted && seam < 3;
    ok &&= pass;
    console.log('R', name, pass ? 'OK' : 'FAILED', JSON.stringify(r), 'seam', seam);
    fs.writeFileSync(path.join(OUT, `bar-tint-${name}.png`), (await wc.capturePage({ x: 0, y: 0, width: 1360, height: 140 })).toPNG());
  }
  await js(`newTab(); 0`).catch(() => {}); await sleep(800);
  const s = await js(`$('#toolbar').className`);
  console.log('R new tab', s.includes('site-tint') ? 'FAILED' : 'OK', s);
  app.exit(ok && !s.includes('site-tint') ? 0 : 1);
});
