// The toolbar's loose icons (ROADMAP D4) over the new tab, a dark site and a light site, and the pineapple button
// at rest and through its hover animation, up close.  node scripts/windows.js --run=tests/debug/bar-styles.js
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-barstyles-${process.pid}`);
require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'bar-styles'); fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3000);
  w.unmaximize(); w.setSize(1600, 1000); w.center();
  await sleep(1200);
  const js = (c) => wc.executeJavaScript(c);
  await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } 0`);
  await sleep(1200);
  await js(`document.querySelector('#imp-cancel')?.offsetParent && document.querySelector('#imp-cancel').click(); settings.sounds = false; settings.theme = 'dark'; applyTheme(); 0`);
  for (const u of ['https://lumenfield.photo/', 'https://saltandember.kitchen/']) { await js(`newTab(${JSON.stringify(u)}); 0`); await sleep(2500); }
  // over the new tab, a dark site and a light site; then the pineapple at rest and mid-hover, up close
  for (const [label, i] of [['new tab', 0], ['dark site', 1], ['light site', 2]]) {
    await js(`activate(tabs[${i}].id); 0`); await sleep(1400);
    await js(`document.activeElement?.blur(); 0`); await sleep(400);
    fs.writeFileSync(path.join(OUT, `bar-${i}.png`), (await wc.capturePage({ x: 0, y: 0, width: 1600, height: 76 })).toPNG());
    const r = JSON.parse(await js(`JSON.stringify($('#btn-sidebar').getBoundingClientRect())`));
    const near = { x: Math.max(0, Math.round(r.x - 14)), y: 0, width: 90, height: 52 };
    wc.sendInputEvent({ type: 'mouseMove', x: 800, y: 500 }); await sleep(700);
    fs.writeFileSync(path.join(OUT, `pine-${i}-rest.png`), (await wc.capturePage(near)).resize({ width: 270 }).toPNG());
    wc.sendInputEvent({ type: 'mouseMove', x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
    let t = 0; // frames through the sway and the glint
    for (const ms of [90, 200, 330, 470, 800]) { await sleep(ms - t); t = ms; fs.writeFileSync(path.join(OUT, `pine-${i}-hover-${ms}.png`), (await wc.capturePage(near)).resize({ width: 270 }).toPNG()); }
    wc.sendInputEvent({ type: 'mouseMove', x: 800, y: 500 }); await sleep(500);
    console.log('R', label);
  }
  app.exit(0);
});
