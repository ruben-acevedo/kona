// First launch: "Create your profile" (name + avatar), no cancel or Esc; then the import
// offer. Without the "inicial" option. Clean temporary profile (KONA_WELCOME turns on first-run prompts).
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-first-${process.pid}`);
process.env.KONA_WELCOME = '1';
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const OUT = path.join(os.tmpdir(), 'kona-first-shots');
fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  await sleep(4500);
  const wc = w.webContents; wc.setAudioMuted(true);
  const js = (c) => wc.executeJavaScript(c);
  const st = () => js(`({ open: document.querySelector('#profile-sheet').classList.contains('show'), title: document.querySelector('#pf-title').textContent,
    button: document.querySelector('#pf-save').textContent, cancel: !document.querySelector('#pf-cancel').hidden, close: !document.querySelector('#pf-close').hidden,
    name: document.querySelector('#pf-name').value, hint: document.querySelector('#pf-name').placeholder, import: document.querySelector('#import-sheet').classList.contains('show') })`);
  log('opened automatically →', JSON.stringify(await st()));
  log('   without "inicial":', await js("!document.querySelector('#pf-grid [data-av=\"inicial\"]') && !AVATARS.some((a) => a.id === 'inicial')"), '· groups:', await js("document.querySelectorAll('#pf-grid [data-group]').length"));
  await fs.promises.writeFile(path.join(OUT, 'welcome.png'), (await wc.capturePage()).toPNG());
  // P3: camera + "Photo" centered in the circle (offset from content center in px)
  const off = await js(`(() => { const b = document.querySelector('#pf-upload').getBoundingClientRect();
    const r = [...document.querySelectorAll('#pf-upload > *')].map((e) => e.getBoundingClientRect());
    const x0 = Math.min(...r.map((q) => q.left)), x1 = Math.max(...r.map((q) => q.right)), y0 = Math.min(...r.map((q) => q.top)), y1 = Math.max(...r.map((q) => q.bottom));
    return { dx: +((x0 + x1) / 2 - (b.left + b.width / 2)).toFixed(1), dy: +((y0 + y1) / 2 - (b.top + b.height / 2)).toFixed(1), box: b.toJSON() }; })()`);
  log('Photo button centered:', Math.abs(off.dx) <= 1 && Math.abs(off.dy) <= 1, JSON.stringify({ dx: off.dx, dy: off.dy }));
  const z = await wc.capturePage({ x: Math.round(off.box.left) - 20, y: Math.round(off.box.top) - 20, width: Math.round(off.box.width) + 40, height: Math.round(off.box.height) + 40 });
  await fs.promises.writeFile(path.join(OUT, 'photo-button.png'), z.resize({ width: z.getSize().width * 4 }).toPNG());
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await sleep(400);
  log('Esc does not close:', (await st()).open);
  await js("document.querySelector('#pf-grid [data-group=\"halloween\"]').click(); 0"); await sleep(300);
  await js("document.querySelector('#pf-variants [data-av=\"halloween-ghost\"]').click(); 0"); await sleep(200);
  await js("document.getElementById('pf-name').focus(); 0");
  wc.insertText('Ruben'); await sleep(200);
  await js("document.querySelector('#pf-save').click(); 0"); await sleep(600);
  log('Get started →', JSON.stringify(await js("({ name: PROFILES.currentProfile().name, avatar: PROFILES.currentProfile().avatar.id, profiles: PROFILES.list.length, pending: PROFILES.needsSetup, menu: document.querySelector('#sb-profile .pf-name').textContent })")));
  await sleep(2200);
  log('then comes import (if a browser is available to import):', JSON.stringify(await st()), '· browsers:', (await js('api.importSources()')).length);
  app.exit(0);
});
