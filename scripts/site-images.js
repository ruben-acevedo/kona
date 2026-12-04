// Builds the website images in site/img from assets/:
//   assets/screenshots/{new-tab,reader,reader-scroll}.png → site/img/*.webp (smaller, for the page; the PNGs stay for the README)
//   (the animated scenes come from tests/debug/site-scenes.js, straight into site/img/scenes)
//   assets/icon.svg          → site/img/icon.svg
//   Inter (from node_modules) → site/img/inter.woff2
//   some avatars from renderer/avatars.js → site/img/avatars/*.svg
// Usage: npx electron scripts/site-images.js   (run again whenever a screenshot or the icon changes)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'assets');
const OUT = path.join(__dirname, '..', 'site', 'img');
const QUALITY = 0.82;
const WIDTH = { 'reader-scroll.png': 1000 }; // shown small on the page, so no need for full size
const AVATARS = ['pine-glasses', 'dog-collie', 'cat-orange', 'soccer-brazil', 'flower-sunflower', 'woman-medium',
  'man-dark', 'halloween-ghost', 'music-guitar', 'games-controller', 'pine-headphones', 'cat-black'];

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,<body></body>');
  const dir = path.join(ASSETS, 'screenshots');
  for (const f of ['new-tab.png', 'reader.png', 'reader-scroll.png']) { // the rest of the page uses img/scenes
    const png = fs.readFileSync(path.join(dir, f)).toString('base64');
    const webp = await w.webContents.executeJavaScript(`new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => {
        const w = ${WIDTH[f] || 0} || img.width, h = Math.round(img.height * w / img.width);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
        ok(c.toDataURL('image/webp', ${QUALITY}).split(',')[1]);
      };
      img.onerror = fail;
      img.src = 'data:image/png;base64,${png}';
    })`);
    const out = path.join(OUT, f.replace(/\.png$/, '.webp'));
    fs.writeFileSync(out, Buffer.from(webp, 'base64'));
    console.log(`${path.relative(process.cwd(), out)}  ${Math.round(fs.statSync(out).size / 1024)} KB`);
  }
  fs.copyFileSync(path.join(ASSETS, 'icon.svg'), path.join(OUT, 'icon.svg'));
  fs.copyFileSync(require.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'), path.join(OUT, 'inter.woff2'));
  // a few of the app's illustrated avatars, for the "Make it yours" section
  const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'avatars.js'), 'utf8');
  const groups = require('vm').runInNewContext(`${src}; AVATAR_GROUPS`, {});
  const avatars = Object.fromEntries(groups.flatMap((g) => g.items).map((a) => [a.id, a.svg]));
  fs.mkdirSync(path.join(OUT, 'avatars'), { recursive: true });
  for (const id of AVATARS) fs.writeFileSync(path.join(OUT, 'avatars', `${id}.svg`), avatars[id]);
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
