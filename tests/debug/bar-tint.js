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
  for (const [name, bg, tone] of [['dark', '%23003d32', 'tone-dark'], ['light', '%23ffe08a', 'tone-light']]) {
    await js(`settings.sounds = false; navigate(active(), 'data:text/html,<body style="margin:0;height:100vh;background:${bg}">'); 0`);
    await sleep(3500);
    const r = await js(`({ cls: $('#toolbar').className, img: $('#bar-skin').classList.contains('in') ? 1 : 0, pending: !!active().pending })`);
    const tinted = r.cls.includes('site-tint') && r.cls.includes(tone) && r.img === 1 && !r.pending;
    // no seam: the bar's last row has the page's first row's color
    let seam = 0; // at several columns
    for (const x of [20, 300, 700, 1000, 1340]) {
      const px = (await wc.capturePage({ x, y: 51, width: 1, height: 2 })).toBitmap();
      seam = Math.max(seam, ...[0, 1, 2].map((i) => Math.abs(px[i] - px[i + 4])));
    }
    const pass = tinted && seam < 3;
    ok &&= pass;
    console.log('R', name, pass ? 'OK' : 'FAILED', JSON.stringify(r), 'seam', seam);
    fs.writeFileSync(path.join(OUT, `bar-tint-${name}.png`), (await wc.capturePage({ x: 0, y: 0, width: 1360, height: 140 })).toPNG());
  }
  // the bar's color at a few columns, just above the page
  const barPx = async () => { const out = []; for (const x of [20, 300, 1340]) { const b = (await wc.capturePage({ x, y: 51, width: 1, height: 1 })).toBitmap(); out.push([b[2], b[1], b[0]]); } return out; };
  const near = (px, rgb) => px.every((p) => p.every((v, i) => Math.abs(v - rgb[i]) <= 3));
  const page = () => require('electron').webContents.getAllWebContents().find((x) => x.getType() === 'webview' && !x.isDestroyed() && x.getURL().startsWith('data:'));
  const lines = Array.from({ length: 300 }, (_, i) => `<p style="margin:0;font:16px sans-serif">${i}. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor</p>`).join('');
  const cases = [
    // text right at the top edge: plain page color, not stripes
    ['text at top', `<body style="margin:0;background:%23f6f6ef">${lines}`, 0, [246, 246, 239]],
    // scrolled into text: the page color, from the DOM
    ['scrolled', `<body style="margin:0;background:%23f6f6ef">${lines}`, 2000, [246, 246, 239]],
    // a sticky header over the top: its color
    ['sticky header', `<body style="margin:0;background:%23fff"><header style="position:sticky;top:0;height:60px;background:%23c0392b"></header>${lines}`, 1500, [192, 57, 43]],
    // a pinned header painted with an image over a dark color (Amazon): the image's color, not the dark one
    ['image header', `<body style="margin:0;background:%23fff"><header style="position:fixed;top:0;left:0;right:0;height:60px;background:%23131921 linear-gradient(%23146b4f,%23146b4f)"></header>${lines}`, 1500, [20, 107, 79]],
    // a translucent header (blurred glass, like Reddit's): what it looks like over the page, not its CSS color
    ['glass header', `<body style="margin:0;background:%23fff"><header style="position:sticky;top:0;height:60px;background:rgba(14,17,19,.85);backdrop-filter:blur(8px)"></header>${lines}`, 1500, [50, 53, 54]],
    // a fixed bar that paints nothing (a clear menu over the content): not a header
    ['clear overlay', `<body style="margin:0;background:%23f6f6ef"><nav style="position:fixed;top:0;left:0;right:0;height:60px"></nav>${lines}`, 1500, [246, 246, 239]],
    // the site's theme-color is ignored: what's on screen counts (Reddit's and GitHub's don't match their pages)
    ['theme-color', `<meta name="theme-color" content="%23123456"><body style="margin:0;background:%23fff">${lines}`, 800, [255, 255, 255]],
    // the body is white but a full-width gray wrapper is what shows (Mercado Livre)
    ['gray wrapper', `<body style="margin:0;background:%23fff"><main style="background:%23ebebeb;padding:0 40px">${lines}</main>`, 1500, [235, 235, 235]],
  ];
  for (const [name, html, y, rgb] of cases) {
    await js(`navigate(active(), 'data:text/html,${html.replace(/'/g, "\\'")}'); 0`); await sleep(3000);
    await page().executeJavaScript(`scrollTo(0, ${y}); 0`); await sleep(700);
    const px = await barPx();
    const pass = near(px, rgb);
    ok &&= pass;
    console.log('R', name, pass ? 'OK' : 'FAILED', JSON.stringify(px), 'want', rgb.join(','));
    fs.writeFileSync(path.join(OUT, `bar-tint-${name.replace(/ /g, '-')}.png`), (await wc.capturePage({ x: 0, y: 0, width: 1360, height: 140 })).toPNG());
  }
  // a fast scroll through text: no captures, only DOM reports
  await js(`navigate(active(), 'data:text/html,<body style="margin:0;background:%23f6f6ef">${lines}'); 0`); await sleep(3000);
  await js(`window.__caps = 0; { const o = active().wv.capturePage.bind(active().wv); active().wv.capturePage = (...a) => (window.__caps++, o(...a)); } 0`);
  for (let i = 1; i <= 40; i++) { await page().executeJavaScript(`scrollTo(0, ${i * 150}); 0`); await sleep(16); }
  await sleep(600);
  const caps = await js(`window.__caps`);
  ok &&= caps === 0;
  console.log('R fast scroll', caps === 0 ? 'OK' : 'FAILED', 'captures during scroll:', caps);
  await js(`newTab(); 0`).catch(() => {}); await sleep(800);
  const s = await js(`$('#toolbar').className`);
  console.log('R new tab', s.includes('site-tint') ? 'FAILED' : 'OK', s);
  app.exit(ok && !s.includes('site-tint') ? 0 : 1);
});
