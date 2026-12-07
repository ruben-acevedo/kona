// The curation's "next photo" wheel: on the left of the credit, one photo per second however fast it's clicked. Needs internet.
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-wheel-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => { try {
  let w; while (!(w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html')))) await sleep(50);
  await sleep(3000);
  const js = (c) => w.webContents.executeJavaScript(c);
  await js(`settings.sounds = false; settings.wallpaper = 'curation'; saveSettings(); refreshCuration(); 0`); await sleep(4000);
  await js(`applyWallpaper(); 0`); await sleep(800);
  const r = await js(`(() => { const n = document.querySelector('#wp-next'), c = document.querySelector('#wp-credit');
    const before = settings.curationSkip || 0; for (let i = 0; i < 5; i++) n.click();
    return { left: n.getBoundingClientRect().right <= c.getBoundingClientRect().left + 1, skipped: (settings.curationSkip || 0) - before, text: c.textContent }; })()`);
  await sleep(1200);
  const again = await js(`(() => { const b = settings.curationSkip; document.querySelector('#wp-next').click(); return settings.curationSkip - b; })()`);
  console.log('R', r.left ? 'PASS' : 'FAIL', 'wheel on the left of the credit', r.text);
  console.log('R', r.skipped === 1 ? 'PASS' : 'FAIL', '5 quick clicks skip one photo', r.skipped);
  console.log('R', again === 1 ? 'PASS' : 'FAIL', 'after 1 s it turns again');
  fs.writeFileSync(path.join(os.tmpdir(), 'kona-wheel.png'), (await w.webContents.capturePage({ x: 0, y: 900, width: 400, height: 100 })).toPNG());
  app.exit(0);
} catch (e) { console.error(e); app.exit(1); } });
