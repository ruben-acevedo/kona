// Screenshots of the see-through surfaces, to look at: the new tab with its floating bar, and the sidebar, a menu,
// a sheet and the highlight bar over a colorful page.  node scripts/windows.js --run=tests/debug/glass-shots.js
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-glass-${process.pid}`);
require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'glass'); fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3000);
  w.unmaximize(); w.setSize(1400, 950); w.center();
  const js = (c) => wc.executeJavaScript(c);
  const shot = async (name) => { await sleep(900); fs.writeFileSync(path.join(OUT, `${name}.png`), (await wc.capturePage()).toPNG()); console.log('R', name); };
  await sleep(1200);
  await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } 0`);
  await sleep(1500);
  await js(`document.querySelector('#imp-cancel')?.offsetParent && document.querySelector('#imp-cancel').click(); settings.sounds = false; 0`);
  for (const theme of ['dark', 'light']) {
    await js(`settings.theme = '${theme}'; applyTheme(); 0`);
    await shot(`newtab-${theme}`);
  }
  await js(`settings.theme = 'dark'; applyTheme(); newTab('https://lumenfield.photo/'); 0`);
  await sleep(3500);
  for (const theme of ['dark', 'light']) {
    await js(`settings.theme = '${theme}'; applyTheme(); toggleSidebar(true); 0`);
    await shot(`sidebar-${theme}`);
    await js(`toggleSidebar(false); 0`); await sleep(500);
    await js(`showMenu([{ label: 'Back' }, { label: 'Forward' }, '-', { label: 'Save page as…', key: 'Ctrl+S' }, { label: 'Print…', key: 'Ctrl+P' }], 520, 330); showNoteBar(active(), { x: 700, y: 520, w: 200, h: 24 }); toast('Copied'); 0`);
    await shot(`menu-${theme}`);
    await js(`closeMenu(); closeNoteBar(); browseHistory.addVisit('https://www.amazon.com/', 'Amazon.com'); browseHistory.addSearch('amazon prime'); focusAddress(); 0`); await sleep(300);
    wc.insertText('am');
    await shot(`omnibox-${theme}`);
    await js(`document.activeElement.blur(); openClearSheet(); 0`);
    await shot(`sheet-${theme}`);
    await js(`closeSheet('#clear-sheet'); 0`); await sleep(500);
  }
  app.exit(0);
});
