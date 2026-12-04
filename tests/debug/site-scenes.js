// Frames for the website's animated scenes: real screenshots of each step (WebP) and where each button is
// Clean profile, no personal data.  Run: node scripts/windows.js --run=tests/debug/site-scenes.js
// Then copy tests/output-windows/scenes/* (in the Windows app-test folder) to site/img/scenes/.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-scenes-${process.pid}`);
require('../demo-sites/serve.js')(); // made-up sites, so the shots show no one else's site
require('../../main/main.js');
const DEMO = ['https://noastudio.design/', 'https://lumenfield.photo/', 'https://alohaalmanac.travel/big-island-in-seven-days', 'https://saltandember.kitchen/'];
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

  const enc = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await enc.loadURL('data:text/html,<body></body>');
  const frame = async (name, width = 1200) => {
    await sleep(1000);
    const png = (await wc.capturePage()).toPNG().toString('base64');
    const webp = await enc.webContents.executeJavaScript(`new Promise((ok) => { const i = new Image(); i.onload = () => {
      const h = Math.round(i.height * ${width} / i.width), c = document.createElement('canvas'); c.width = ${width}; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, ${width}, h);
      ok(c.toDataURL('image/webp', 0.82).split(',')[1]); }; i.src = 'data:image/png;base64,${png}'; })`);
    fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(webp, 'base64'));
    console.log('R', name);
  };

  // Hero: the new tab, its Customize panel, wallpapers and themes
  // an empty tab focuses the address bar: blurred first, so no focus ring shows on the new tab
  const unfocus = () => js(`document.activeElement?.blur(); 0`);
  await js(`settings.sounds = false; settings.theme = 'dark'; settings.wallpaper = 'aurora'; applyTheme(); 0`);
  await unfocus();
  await frame('nt-closed', 1600);
  await js(`toggleCustomize(true); 0`);
  await unfocus();
  await frame('nt-aurora', 1600);
  for (const id of ['noite', 'oceano', 'brasa']) {
    await js(`document.querySelector('.wp-swatch[data-wp="${id}"]').click(); 0`);
    await sleep(800);
    await unfocus();
    await frame(`nt-${id}`, 1600);
  }
  await js(`document.querySelector('.wp-swatch[data-wp="aurora"]').click(); 0`);
  await sleep(800);
  await js(`document.querySelector('#seg-theme [data-theme="light"]').click(); 0`);
  await sleep(800);
  await unfocus();
  await frame('nt-light', 1600);
  await js(`document.querySelector('#seg-theme [data-theme="dark"]').click(); toggleCustomize(false); 0`);
  await sleep(800);

  // Tabs: a few sites, then the overview opening and the selection moving between tabs
  for (const u of DEMO) {
    await js(`newTab(${JSON.stringify(u)}); 0`);
    await sleep(2500);
  }
  await js(`activate(tabs[1].id); 0`);
  await sleep(2500);
  await frame('tab-1');
  await js(`openOverview(); 0`);
  await sleep(1200);
  for (const i of [1, 2, 3]) { await js(`ovSelect(${i}, false); 0`); await frame(`ov-a${i}`); }
  await js(`closeOverview(); activate(tabs[3].id); 0`);
  await sleep(2500);
  await frame('tab-3');
  await js(`openOverview(); 0`);
  await sleep(1200);
  for (const i of [3, 4, 1]) { await js(`ovSelect(${i}, false); 0`); await frame(`ov-b${i}`); }
  await js(`closeOverview(); activate(tabs[1].id); 0`);
  await sleep(2000);

  // Sidebar, by keyboard and quick: Alt+Z, the cursor going down, Favorites, Reading List, the profile menu.
  // Real key presses (sendInputEvent), so the cursor pill shows as it does for a person. Over the photo
  // portfolio, so the panel's transparency shows; only made-up sites in Favorites (not the real defaults).
  await js(`if (!tabs[0].url || /newtab|start/.test(tabs[0].url)) closeTab(tabs[0].id); 0`);
  await sleep(500);
  await js(`bookmarks.list = []; bookmarks.save(); tabs.forEach((t) => toggleBookmark(t)); addToReadingList(tabs[2]); addToReadingList(tabs[0]);
    tabSets.createGroup('Trip to Hawaiʻi'); tabSets.createGroup('Dinner ideas'); activate(tabs.find((t) => t.url.includes('lumenfield')).id); 0`);
  await sleep(2500);
  w.focus(); wc.focus();
  const key = async (keyCode, modifiers = []) => {
    wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    await sleep(250);
  };
  const focused = (sel) => js(`!!document.activeElement?.closest(${JSON.stringify(sel)})`);
  let n = 0;
  const step = async () => { await frame(`side-${String(++n).padStart(2, '0')}`); console.log('   on', await js(`(document.activeElement?.textContent || document.activeElement?.id || '').trim().slice(0, 30)`)); };
  // down to an item, a frame per press
  const downTo = async (sel) => { for (let i = 0; i < 20 && !(await focused(sel)); i++) { await key('Down'); await step(); } };
  await step(); // closed
  await key('Z', ['alt']);
  await sleep(500);
  if (!(await js(`document.body.classList.contains('sidebar-open')`))) { await js(`toggleSidebar(true); sidebarFocusFirst(); 0`); await sleep(500); }
  await step();
  await downTo('[data-view="bookmarks"]');
  await key('Return'); await step();
  for (let i = 0; i < 5; i++) { await key('Down'); if (i > 1) await step(); } // past Back, Add and New folder
  await key('Escape'); await step();
  for (let i = 0; i < 3; i++) { await key('Down', ['control']); await step(); } // Ctrl+↓ jumps 3
  await downTo('[data-view="reading"]');
  await key('Return'); await step();
  await key('Escape');
  await key('End'); await step();
  for (let i = 0; i < 4 && !(await focused('#sb-profile')); i++) await key('Up');
  await step();
  await key('Return'); await step();
  await key('Escape'); await key('Escape');
  console.log('sidebar frames:', n);
  await js(`toggleSidebar(false); 0`);
  await sleep(1000);

  // Site panel, from the lock
  await js(`window.lockEl = document.querySelector('.tab.active .lock') || tabEl(tabs[1]).querySelector('.lock'); 0`);
  await js(`toggleSitePop(tabs[1], lockEl, true); 0`);
  await sleep(1500);
  await frame('site-open');
  await js(`toggleSitePop(tabs[1], null, false); 0`);

  app.exit(0);
});
