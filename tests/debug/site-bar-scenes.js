// Frames for two website scenes: the toolbar taking on each site's colors (made-up demo sites) and the new tab
// with From the Curation changing photo.  Run: node scripts/windows.js --run=tests/debug/site-bar-scenes.js
// Then copy tests/output-windows/scenes/{bar,cur}-*.webp (in the Windows app-test folder) to site/img/scenes/.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-bar-scenes-${process.pid}`);
require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'scenes'); fs.mkdirSync(OUT, { recursive: true });
const SITES = ['https://noastudio.design/', 'https://saltandember.kitchen/', 'https://lumenfield.photo/', 'https://alohaalmanac.travel/big-island-in-seven-days'];

app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const wc = w.webContents;
    await sleep(3000);
    w.unmaximize(); w.setSize(1600, 1000); w.center();
    await sleep(1200);
    const js = (c) => wc.executeJavaScript(c, true);
    await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } settings.sounds = false; settings.theme = 'dark'; applyTheme(); 0`);
    const enc = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
    await enc.loadURL('data:text/html,<body></body>');
    const frame = async (name, width = 1600) => {
      await sleep(800);
      const png = (await wc.capturePage()).toPNG().toString('base64');
      const webp = await enc.webContents.executeJavaScript(`new Promise((ok) => { const i = new Image(); i.onload = () => {
        const h = Math.round(i.height * ${width} / i.width), c = document.createElement('canvas'); c.width = ${width}; c.height = h;
        const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, ${width}, h);
        ok(c.toDataURL('image/webp', 0.84).split(',')[1]); }; i.src = 'data:image/png;base64,${png}'; })`);
      fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(webp, 'base64'));
      console.log('R', name);
    };
    const unfocus = () => js(`document.activeElement?.blur(); 0`);

    // the bar on each site: one tab per site, shown one after the other
    for (const u of SITES) { await js(`newTab(${JSON.stringify(u)}); 0`); await sleep(2500); }
    await js(`if (!tabs[0].url || /newtab|start/.test(tabs[0].url)) closeTab(tabs[0].id); 0`);
    await sleep(800);
    for (let i = 0; i < SITES.length; i++) {
      await js(`activate(tabs[${i}].id); 0`); await sleep(2200); await unfocus();
      await frame(`bar-${i + 1}`);
    }

    // From the Curation: the list comes from the website; each frame skips to the next photo
    await js(`newTab(); 0`); await sleep(800);
    await js(`curationCheckedAt = 0; refreshCuration(); 0`);
    for (let i = 0; i < 40 && !(await js(`(settings.curation || []).length`)); i++) await sleep(250);
    console.log('R curation photos', await js(`(settings.curation || []).length`));
    await js(`settings.wallpaper = 'curation'; saveSettings(); applyWallpaper(); 0`);
    for (let i = 1; i <= 5; i++) {
      // the photo is downloaded and decoded first, so the frame never catches the Aurora under a half-loaded photo
      await js(`settings.curationSkip = ${i * 7}; (async () => { const i = new Image(); i.src = CURATION_URL + curationPhoto().file; await i.decode(); curationShown = null; showCuration(); })()`);
      await sleep(4000); await unfocus();
      await frame(`cur-${i}`);
    }
  } catch (e) { console.log('R FAIL', e.stack); }
  app.exit(0);
});
