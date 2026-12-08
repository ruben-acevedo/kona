// A2: favorites' icons through kona-icon:, with the real network. On the start page of a new profile the Amazon
// favorite (no bundled icon) must show its real icon, and the icon must now be on disk (site-icons/), so the next
// view is served from there.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-icons-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(8000);
    const amazon = await w.webContents.executeJavaScript(`(() => { const img = [...document.querySelectorAll('#start img')].find((i) => (i.currentSrc || '').includes('amazon')); return img ? { src: img.currentSrc.slice(0, 70), w: img.naturalWidth } : null; })()`);
    const kept = fs.readdirSync(path.join(app.getPath('userData'), 'site-icons')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'site-icons', f), 'utf8')));
    log(amazon && amazon.w > 0 && amazon.src.startsWith('kona-icon:') ? 'PASS' : 'FAIL', 'Amazon icon shows through kona-icon:', JSON.stringify(amazon));
    log(kept.some((k) => k.type) ? 'PASS' : 'FAIL', 'icon kept on disk', JSON.stringify(kept));
  } catch (e) { log('error', e.stack); }
  app.exit(0);
});
