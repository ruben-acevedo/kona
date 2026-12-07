// A favorite whose site keeps its icon on another address (framer.com: not at /apple-touch-icon.png nor
// /favicon.ico): once the page is visited, the new tab shows the site's icon, not the letter. Needs internet.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-icons-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
app.whenReady().then(async () => { try {
  let w; while (!(w = wins()[0])) await sleep(50);
  await sleep(3000);
  const js = (c) => w.webContents.executeJavaScript(c);
  await js(`settings.sounds = false; bookmarks.add('https://www.framer.com/', 'Framer'); newTab('https://www.framer.com/'); 0`);
  await sleep(9000);
  await js(`newTab(); 0`); await sleep(4000);
  const r = await js(`(() => { const i = document.querySelector('.fav-item[data-url="https://www.framer.com/"] img');
    return i ? { src: i.currentSrc, ok: i.complete && i.naturalWidth > 0 } : 'letter'; })()`);
  console.log('R', r && r.ok && r.src.includes('framerusercontent') ? 'PASS' : 'FAIL', JSON.stringify(r));
  app.exit(0);
} catch (e) { console.error(e); app.exit(1); } });
