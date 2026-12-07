// The new tab's Privacy Report card: what it shows after visiting a couple of sites. Needs internet.
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-pv-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
app.whenReady().then(async () => { try {
  let w; while (!(w = wins()[0])) await sleep(50);
  await sleep(3000);
  const js = (c) => w.webContents.executeJavaScript(c);
  await js(`settings.sounds = false; 0`);
  await js(`newTab('https://www.bbc.com/'); 0`); await sleep(8000);
  await js(`newTab(); 0`); await sleep(2000);
  await js(`document.querySelector('#toggles .toggle[data-sec="privacy"]').click(); 0`); await sleep(1500);
  console.log('R', JSON.stringify(await js(`(() => { const s = document.querySelector('#sec-privacy'); return { shown: s && getComputedStyle(s).display, text: s?.innerText, h: s?.offsetHeight }; })()`)));
  fs.writeFileSync(path.join(os.tmpdir(), 'kona-privacy-report.png'), (await w.webContents.capturePage()).toPNG());
  app.exit(0);
} catch (e) { console.error(e); app.exit(1); } });
