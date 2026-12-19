// The toolbar's color on real sites: at the top, scrolled down, and scrolled back up a little (where pinned headers
// come back). Seam = the largest difference between the bar's last row and the page's first row, across the width.
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-bar-real-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'bar-real'); fs.mkdirSync(OUT, { recursive: true });
const SITES = process.env.KONA_SITES ? process.env.KONA_SITES.split(',') : [
  'https://www.reddit.com/', 'https://www.amazon.com/', 'https://github.com/electron/electron', 'https://news.ycombinator.com/',
  'https://en.wikipedia.org/wiki/Pineapple', 'https://www.youtube.com/', 'https://www.nytimes.com/', 'https://www.bbc.com/',
  'https://www.theverge.com/', 'https://www.apple.com/', 'https://stripe.com/', 'https://vercel.com/', 'https://www.figma.com/',
  'https://www.notion.com/', 'https://www.twitch.tv/', 'https://www.netflix.com/', 'https://open.spotify.com/',
  'https://stackoverflow.com/questions', 'https://www.mercadolivre.com.br/', 'https://ge.globo.com/', 'https://www.uol.com.br/',
  'https://x.com/', 'https://www.instagram.com/', 'https://www.linkedin.com/', 'https://www.airbnb.com/', 'https://www.booking.com/',
];
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents; await sleep(3000);
  w.unmaximize(); w.setSize(1400, 900); w.center(); await sleep(600);
  const js = (c) => wc.executeJavaScript(c, true);
  await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } settings.sounds = false; window.__seq = [];
    { const f = setBarColor; window.setBarColor = (t, c) => { const was = t.bar?.color; f(t, c); if (t.bar?.color !== was) __seq.push(t.bar.color); }; } 0`);
  // at the window's side margins, where there's rarely content: the bar's last row against the page's first
  const seam = async () => {
    let worst = 0;
    for (const x of [6, 1350]) {
      const px = (await wc.capturePage({ x, y: 51, width: 1, height: 2 })).toBitmap();
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(px[c] - px[4 + c]));
    }
    return worst;
  };
  for (const url of SITES) {
    await js(`navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(7000);
    const page = require('electron').webContents.getAllWebContents().find((x) => x.getType() === 'webview' && !x.isDestroyed() && x.getURL().startsWith('http')) || null;
    const host = new URL(url).hostname.replace('www.', '');
    if (!page) { console.log('R', url, 'no page'); continue; }
    const wheel = async (dy, n) => { for (let i = 0; i < n; i++) { page.sendInputEvent({ type: 'mouseWheel', x: 700, y: 400, deltaX: 0, deltaY: dy }); await sleep(30); } await sleep(900); };
    const out = [];
    const seq = async () => `[${await js(`__seq.splice(0).join(' ')`)}]`; // every color the bar went through: a short list, or it flickers
    for (const [label, dy, n] of [['top', 0, 0], ['down', -120, 25], ['up', 120, 4]]) {
      if (n) await wheel(dy, n);
      out.push(`${label} ${await seam()} ${await js(`JSON.stringify({ k: active().tint?.kind, bar: active().bar?.color, tone: active().bar?.tone })`)} ${await seq()}`);
      fs.writeFileSync(path.join(OUT, `${host}-${label}.png`), (await wc.capturePage({ x: 0, y: 0, width: 1400, height: 160 })).toPNG());
    }
    console.log('R', host, out.join(' · '));
  }
  app.exit(0);
});
