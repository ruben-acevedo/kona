// Screenshots of the address bar list (selection, answer card, footer, preview), for looking at the design.
// Needs internet (Wikipedia). Pictures go to the temp folder (kona-om-*.png). Optional: KONA_OM_Q="a|b".
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-om-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));

app.whenReady().then(async () => {
  let w; while (!(w = wins()[0])) await sleep(50);
  await sleep(3000); w.focus(); w.webContents.focus();
  const js = (c) => w.webContents.executeJavaScript(c);
  const shot = async (name) => { const img = await w.webContents.capturePage(); require('fs').writeFileSync(path.join(os.tmpdir(), `kona-om-${name}.png`), img.toPNG()); console.log('R shot', name); };
  const type = async (text) => {
    await js("(() => { const i = document.querySelector('#tabs .active input'); i.focus(); i.select(); return 0; })()");
    for (const ch of text) { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(30); }
  };
  const key = (k) => { w.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode: k }); };
  try {
    await js("settings.sounds = false; window.__errors = ''; addEventListener('error', (e) => { window.__errors += e.message + ' | '; }); 0");
    const qs = (process.env.KONA_OM_Q || 'albert einstein|fabio akita').split('|');
    for (const [n, q] of qs.entries()) {
      await type(q); await sleep(2500); console.log('R value', await js("document.querySelector('#tabs .active input').value + ' rows=' + document.querySelectorAll('#omnibox .om-row').length")); await shot(`${n}a`);
      key('Down'); key('Down'); await sleep(400); await shot(`${n}b`);
    }
    // a narrow window: no preview, the card keeps its text and its buttons
    w.setSize(1000, 800); await sleep(800);
    await type('albert einstein'); await sleep(1500); key('Down'); await sleep(400); await shot('narrow');
    const err = await js("window.__errors || ''");
    console.log('R errors', err);
  } catch (e) { console.log('R FAIL', e.stack); }
  app.exit(0);
});
