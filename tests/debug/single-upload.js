// C4: one uploaded image at a time (new tab background and profile photo); defaults always available.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-upl-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  await sleep(3500);
  wc.on('console-message', (e) => { if (e.level === 'error' || /Uncaught/.test(e.message)) console.log('C error:', e.message); });
  const js = (c) => wc.executeJavaScript(c);
  const log = (...a) => console.log('R', ...a);
  // generates a solid-color image and "uploads" it via the file input
  await js(`window.upload = async (sel, color) => {
    const c = new OffscreenCanvas(400, 300); const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 400, 300);
    const f = new File([await c.convertToBlob({ type: 'image/png' })], color.slice(1) + '.png', { type: 'image/png' });
    const dt = new DataTransfer(); dt.items.add(f);
    const input = document.querySelector(sel); input.files = dt.files; input.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 600));
  }; 0`);

  // Background
  await js(`toggleCustomize(true); 0`);
  await js(`upload('#wp-file', '#ff0000')`);
  const a = await js(`settings.customImage.slice(-40)`);
  await js(`upload('#wp-file', '#00ff00')`);
  const b = await js(`settings.customImage.slice(-40)`);
  log('background: uploaded images in grid:', await js(`document.querySelectorAll('#wp-grid [data-wp=image]').length`), '· the second replaced the first:', a !== b);
  await js(`document.querySelector('#wp-grid [data-wp=aurora]').click(); 0`); await sleep(300);
  log('background: choosing a preset keeps the uploaded one available:', await js(`document.querySelectorAll('#wp-grid [data-wp=image]').length === 1 && settings.wallpaper === 'aurora'`),
    '· defaults:', await js(`document.querySelectorAll('#wp-grid .wp-swatch[data-wp]:not([data-wp=image]):not([data-wp=color])').length`));
  await js(`toggleCustomize(false); 0`);

  // Profile photo
  const photoTiles = () => js(`document.querySelectorAll('#pf-grid [data-photo]').length`);
  await js(`openProfileSheet('edit', PROFILES.current); 0`); await sleep(400);
  await js(`upload('#avatar-file', '#0000ff')`);
  const p1 = await js(`draft.photo.slice(-40)`);
  await js(`upload('#avatar-file', '#ffff00')`);
  log('profile: photos in grid:', await photoTiles(), '· the second replaced the first:', p1 !== await js(`draft.photo.slice(-40)`));
  await js(`document.querySelector('#pf-grid [data-group]').click(); 0`); await sleep(200);
  await js(`saveProfile(); 0`); await sleep(500);
  await js(`openProfileSheet('edit', PROFILES.current); 0`); await sleep(400);
  log('profile: after saving with a preset avatar, the photo remains available:', await photoTiles(), '· current avatar:', await js(`PROFILES.currentProfile().avatar.type`),
    '· avatar groups:', await js(`document.querySelectorAll('#pf-grid [data-group]').length`));
  await js(`document.querySelector('#pf-grid [data-photo]').click(); saveProfile(); 0`); await sleep(500);
  log('profile: switch back to photo:', await js(`PROFILES.currentProfile().avatar.type`));
  app.exit(0);
});
