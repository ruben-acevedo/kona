// Frames for the website's first shot (the hero): the new tab on each chosen curation photo, nothing else.
// Clean profile, no personal data.  Run: node scripts/windows.js --run=tests/debug/site-hero.js
// Then copy tests/output-windows/scenes/nt-*.webp (in the Windows app-test folder) to site/img/scenes/.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-hero-${process.pid}`);
require('../../main/main.js');
// entries of site/wallpapers/curation.json, in the hero's order (site/ is not copied to Windows)
const HERO_PHOTOS = [
  {"file":"040.webp","tone":"dark","author":"Ahmad Odeh","link":"https://unsplash.com/photos/dancing-woman-on-concrete-pavement-JhqhGfX_Wd8"},
  {"file":"035.webp","tone":"dark","author":"Damon Lam","link":"https://unsplash.com/photos/white-3-storey-building-kD_soSjFSsU"},
  {"file":"055.webp","tone":"dark","author":"Sumit Kr Sau","link":"https://unsplash.com/photos/a-person-riding-a-camel-in-the-desert-at-sunset-DmK8oBcHLck"},
  {"file":"047.webp","tone":"dark","author":"Ozan Safak","link":"https://unsplash.com/photos/silhouette-of-boy-running-near-brown-concrete-building-during-daytime-2HaV3cQ3-LI"},
  {"file":"080.webp","tone":"dark","author":"Diana Parkhouse","link":"https://unsplash.com/photos/red-panda-bear-ERB4MTXEkbo"},
  {"file":"065.webp","tone":"dark","author":"Europeana","link":"https://unsplash.com/photos/festive-garland-of-fruit-and-flowers-8xd8LoQJyFk"},
  {"file":"066.webp","tone":"dark","author":"Zetong Li","link":"https://unsplash.com/photos/a-group-of-sand-dunes-in-the-desert-HEf0fKgJA1Q"},
];
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'scenes'); fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => { try {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3000);
  w.unmaximize(); w.setSize(1600, 1000); w.center();
  await sleep(1200);
  const js = (c) => wc.executeJavaScript(c);
  const enc = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await enc.loadURL('data:text/html,<body></body>');
  const frame = async (name) => {
    wc.invalidate(); // an idle window hands back its last frame otherwise
    await sleep(1000);
    const png = (await wc.capturePage()).toPNG().toString('base64');
    const webp = await enc.webContents.executeJavaScript(`new Promise((ok) => { const i = new Image(); i.onload = () => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = Math.round(i.height * 1600 / i.width);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height);
      ok(c.toDataURL('image/webp', 0.82).split(',')[1]); }; i.src = 'data:image/png;base64,${png}'; })`);
    fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(webp, 'base64'));
    console.log('R', name);
  };
  await js(`settings.sounds = false; settings.theme = 'dark'; applyTheme(); 0`);
  for (const p of HERO_PHOTOS) {
    await js(`settings.curation = [${JSON.stringify(p)}]; settings.curationSkip = 0; settings.wallpaper = 'curation'; applyWallpaper(); 0`);
    await js(`new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = CURATION_URL + ${JSON.stringify(p.file)}; })`);
    await sleep(1500);
    await js(`document.activeElement?.blur(); 0`); // no focus ring from the address bar
    await frame(`nt-${p.file.replace('.webp', '')}`);
  }
  app.exit(0);
} catch (e) { console.error(e); app.exit(1); } });
