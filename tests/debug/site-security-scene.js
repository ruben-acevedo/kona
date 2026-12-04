// Frames for the website's security scene: the site panel on a real page, with the choices changing one by one.
// Clean profile.  Run: node scripts/windows.js --run=tests/debug/site-security-scene.js
// Then copy tests/output-windows/scenes/lp-*.webp (in the Windows app-test folder) to site/img/scenes/.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-secscene-${process.pid}`);
require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'scenes'); fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3000);
  w.unmaximize(); w.setSize(1600, 1000); w.center();
  await sleep(1200);
  const js = (c) => wc.executeJavaScript(c);
  // WebP at 1200 px wide, as the site uses (the same encoding as site-scenes.js)
  const enc = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await enc.loadURL('data:text/html,<body></body>');
  const frame = async (name, width = 1200) => {
    await sleep(900);
    const png = (await wc.capturePage()).toPNG().toString('base64');
    const webp = await enc.webContents.executeJavaScript(`new Promise((ok) => { const i = new Image(); i.onload = () => {
      const h = Math.round(i.height * ${width} / i.width), c = document.createElement('canvas'); c.width = ${width}; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, ${width}, h);
      ok(c.toDataURL('image/webp', 0.82).split(',')[1]); }; i.src = 'data:image/png;base64,${png}'; })`);
    fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(webp, 'base64'));
    console.log('R', name);
  };
  await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } 0`);
  await sleep(1500);
  await js(`document.querySelector('#imp-cancel')?.offsetParent && document.querySelector('#imp-cancel').click(); settings.sounds = false; settings.theme = 'dark'; applyTheme(); 0`);
  for (const u of ['https://www.lonelyplanet.com/', 'https://alohaalmanac.travel/big-island-in-seven-days', 'https://saltandember.kitchen/']) { await js(`newTab(${JSON.stringify(u)}); 0`); await sleep(3000); }
  await js(`window.lp = tabs.find((t) => /lonelyplanet/.test(t.url)); activate(lp.id); 0`);
  await sleep(6000);
  await frame('lp-1');
  await js(`toggleSitePop(lp, document.querySelector('.tab.active .lock'), true); 0`);
  await sleep(1200);
  await frame('lp-site');
  const pick = (kind, value) => js(`(() => { const s = document.querySelector('#site-pop select[data-kind="${kind}"]'); s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); })(); 0`);
  await pick('popups', 'block'); await frame('lp-popups');
  await pick('cookies', 'block'); await frame('lp-cookies');
  await pick('js', 'block'); await frame('lp-js');
  await js(`document.querySelector('#site-pop [data-si="clear"]').click(); 0`);
  await sleep(900);
  await frame('lp-clear');
  console.log('sheet', await js(`document.querySelector('#confirm-sheet')?.classList.contains('show')`));
  app.exit(0);
});
