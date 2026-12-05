// Adds a photo to "From the Curation" (site/wallpapers/), with no new Kona build: Kona reads
// site/wallpapers/curation.json from GitHub Pages and rotates through its photos every few minutes.
//
//   npx electron scripts/add-wallpaper.js <photo> --author "Name" --link <photo page>
//
// Writes site/wallpapers/<NNN>.webp (2560 px wide at most) and the entry, with the tone (light/dark text)
// worked out from the image. The full process is in docs/WALLPAPERS.md.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'site', 'wallpapers');
const LIST = path.join(DIR, 'curation.json');
const MAX = 2560;
const QUALITY = 0.82;
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif' };

const args = process.argv.slice(2).filter((a) => !a.startsWith('--no-sandbox'));
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const author = opt('author');
const link = opt('link');
const photo = args.find((a) => !a.startsWith('-') && fs.existsSync(a));
const fail = (msg) => { console.error(msg); app.exit(1); process.exit(1); };
if (!photo || !author || !link) fail('Usage: npx electron scripts/add-wallpaper.js <photo> --author "Name" --link <url>');
if (!/^https:\/\//.test(link)) fail('--link must start with https://');
const mime = MIME[path.extname(photo).toLowerCase()];
if (!mime) fail(`Unsupported format: ${path.extname(photo)}`);

const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
if (list.photos.some((p) => p.link === link)) fail(`That photo is already in the curation: ${link}`);
const next = Math.max(0, ...list.photos.map((p) => parseInt(p.file, 10) || 0)) + 1;
const file = `${String(next).padStart(3, '0')}.webp`;

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,<body></body>');
  const data = fs.readFileSync(photo).toString('base64');
  const { webp, tone, width, height } = await w.webContents.executeJavaScript(`new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, ${MAX} / img.width), w = Math.round(img.width * s), h = Math.round(img.height * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
      // same rule as an image of your own in Kona: the average tone decides light or dark text
      const t = document.createElement('canvas'); t.width = t.height = 8;
      const tx = t.getContext('2d'); tx.drawImage(c, 0, 0, 8, 8);
      const px = tx.getImageData(0, 0, 8, 8).data;
      let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      ok({ webp: c.toDataURL('image/webp', ${QUALITY}).split(',')[1], tone: sum / 64 > 0.55 ? 'light' : 'dark', width: w, height: h });
    };
    img.onerror = () => fail(new Error('Could not decode the image'));
    img.src = 'data:${mime};base64,${data}';
  })`);
  fs.writeFileSync(path.join(DIR, file), Buffer.from(webp, 'base64'));
  list.photos.push({ file, tone, author, link });
  fs.writeFileSync(LIST, `${JSON.stringify(list, null, 2)}\n`);
  console.log(`site/wallpapers/${file}  ${width}×${height}  ${Math.round(fs.statSync(path.join(DIR, file)).size / 1024)} KB  tone: ${tone}  (${list.photos.length} photos)`);
  app.quit();
}).catch((e) => fail(e.message || String(e)));
