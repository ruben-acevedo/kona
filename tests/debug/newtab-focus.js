// New tab: closes the open sidebar; Ctrl+T from a page in fullscreen (a video) puts the cursor in the address bar.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-ntf-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
app.whenReady().then(async () => { try {
  let w; while (!(w = wins()[0])) await sleep(50);
  await sleep(3000);
  const js = (c) => w.webContents.executeJavaScript(c);
  const ctrlT = async () => { for (const type of ['keyDown', 'keyUp']) w.webContents.sendInputEvent({ type, keyCode: 'T', modifiers: ['control'] }); };
  await js(`settings.sounds = false; newTab('https://example.com/'); 0`); await sleep(4000);
  // 1) sidebar open on a page, new tab: it closes
  await js(`toggleSidebar(true); 0`); await sleep(500);
  await ctrlT(); await sleep(800);
  console.log('R', (await js(`!document.body.classList.contains('sidebar-open')`)) ? 'PASS' : 'FAIL', 'sidebar closes on a new tab');
  await js(`closeTab(activeId); 0`); await sleep(800);
  // 2) page in fullscreen, Ctrl+T from inside the page
  const page = webContents.getAllWebContents().find((c) => c.getURL().startsWith('https://example.com'));
  await page.executeJavaScript('document.documentElement.requestFullscreen()', true); await sleep(1500);
  console.log('R', 'fullscreen', w.isFullScreen());
  page.focus();
  for (const type of ['keyDown', 'keyUp']) page.sendInputEvent({ type, keyCode: 'T', modifiers: ['control'] });
  await sleep(2500);
  const r = await js(`({ start: active().url === START, focus: document.activeElement === document.querySelector('#tabs .tab.active input'), fs: document.body.classList.contains('win-fullscreen') })`);
  console.log('R', r.start && r.focus && !r.fs ? 'PASS' : 'FAIL', 'Ctrl+T from fullscreen focuses the bar', JSON.stringify(r));
  app.exit(0);
} catch (e) { console.error(e); app.exit(1); } });
