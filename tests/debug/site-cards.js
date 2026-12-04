// Images for the website's feature cards (like Safari's): tab groups, profiles, a site installed as an app and
// an extension with its popup. Clean profile, made-up sites and a made-up extension (tests/demo-sites).
//   node scripts/windows.js --run=tests/debug/site-cards.js
// Then copy tests/output-windows/cards/* (in the Windows app-test folder) to site/img/cards/.
const os = require('os'); const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-cards-${process.pid}`);
process.env.KONA_SHORTCUT_DIR = path.join(os.tmpdir(), `kona-cards-lnk-${process.pid}`); // not the real Start menu

// The made-up extension goes in as if installed from the store: the loader wants a public key in the manifest,
// and the extension id comes from it (the first 32 hex digits of its SHA-256, written with the letters a–p).
const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const der = publicKey.export({ type: 'spki', format: 'der' });
const EXT = [...crypto.createHash('sha256').update(der).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
const extDir = path.join(process.env.KONA_USER_DATA, 'Extensions', EXT, '1.0.0_0');
fs.cpSync(path.join(__dirname, '..', 'demo-sites', 'extension'), extDir, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify({ ...manifest, key: der.toString('base64') }));

require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'cards'); fs.mkdirSync(OUT, { recursive: true });
const SITE = { studio: 'https://noastudio.design/', photo: 'https://lumenfield.photo/', aloha: 'https://alohaalmanac.travel/big-island-in-seven-days', food: 'https://saltandember.kitchen/' };
const uiWins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));

app.whenReady().then(async () => {
  let w; while (!(w = uiWins()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3000);
  w.unmaximize(); w.setSize(1600, 1000); w.center();
  const js = (c, win = w) => win.webContents.executeJavaScript(c);
  // first launch of the clean profile: its welcome and import offer
  await sleep(1200);
  await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } 0`);
  await sleep(1500);
  await js(`document.querySelector('#imp-cancel')?.offsetParent && document.querySelector('#imp-cancel').click(); settings.sounds = false; 0`);

  // WebP of one or more captures laid over each other ([png, x, y] in the first one's pixels)
  const enc = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await enc.loadURL('data:text/html,<body></body>');
  const save = async (name, layers, width = 1600) => {
    const list = layers.map(([img, x = 0, y = 0]) => [img.toPNG().toString('base64'), x, y]);
    const webp = await enc.webContents.executeJavaScript(`(async () => {
      const imgs = await Promise.all(${JSON.stringify(list)}.map(([b]) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = 'data:image/png;base64,' + b; })));
      const base = imgs[0], full = document.createElement('canvas'); full.width = base.width; full.height = base.height;
      const f = full.getContext('2d');
      ${JSON.stringify(list)}.forEach(([, x, y], k) => {
        if (k) { f.save(); f.shadowColor = 'rgba(0,0,0,.35)'; f.shadowBlur = 40; f.shadowOffsetY = 12; }
        f.drawImage(imgs[k], x, y);
        if (k) f.restore();
      });
      const h = Math.round(base.height * ${width} / base.width), c = document.createElement('canvas'); c.width = ${width}; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(full, 0, 0, ${width}, h);
      return c.toDataURL('image/webp', 0.84).split(',')[1];
    })()`);
    fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(webp, 'base64'));
    console.log('R', name);
  };
  const shot = async (win = w) => { await sleep(900); return win.webContents.capturePage(); };

  // ── Tab groups: three named groups, the sidebar open on one of them ──
  const groups = [['Trip to Hawaiʻi', [SITE.aloha, SITE.photo]], ['Dinner ideas', [SITE.food, `${SITE.food}es`]], ['Studio clients', [SITE.studio]]];
  for (const [name, urls] of groups) {
    await js(`(async () => { const g = tabSets.createGroup(${JSON.stringify(name)}); await library.switchTo(g.id); })(); 0`);
    await sleep(1500);
    await js(`navigate(active(), ${JSON.stringify(urls[0])}); ${urls.slice(1).map((u) => `newTab(${JSON.stringify(u)}, false);`).join(' ')} 0`);
    await sleep(2500);
  }
  await js(`library.switchTo(tabSets.data.groups[0].id); 0`);
  await sleep(2500);
  await js(`activate(tabs[0].id); toggleSidebar(true); 0`);
  await save('groups', [[await shot()]]);
  await js(`toggleSidebar(false); 0`);

  // ── Extension: pinned on the bar, its popup open over a recipe ──
  await js(`library.switchTo(tabSets.data.groups[1].id); 0`);
  await sleep(2500);
  await js(`activate(tabs[0].id); 0`);
  await sleep(1200);
  console.log('extension on the bar:', await js(`!!document.querySelector('#ext-pinned [data-ext="${EXT}"]')`));
  await js(`document.querySelector('#ext-pinned [data-ext="${EXT}"]')?.click(); 0`);
  let popup = null;
  for (let i = 0; i < 40 && !popup; i++) { popup = webContents.getAllWebContents().find((x) => x.getURL().startsWith(`chrome-extension://${EXT}/popup`)); await sleep(250); }
  console.log('popup opened:', !!popup);
  if (popup) {
    await sleep(1500);
    const pw = BrowserWindow.fromWebContents(popup);
    const main = await shot();
    const sf = main.getSize().width / w.getContentBounds().width; // capture pixels per window point
    const pb = pw.getContentBounds(), mb = w.getContentBounds();
    await save('extension', [[main], [await pw.webContents.capturePage(), Math.round((pb.x - mb.x) * sf), Math.round((pb.y - mb.y) * sf)]]);
    pw.close();
    await sleep(500);
  }

  // ── A site as an app: its own window, without the address bar ──
  await js(`newTab(${JSON.stringify(SITE.photo)}); 0`);
  await sleep(3500);
  await js(`document.querySelector('#tabs .tab.active .appbtn').click(); 0`);
  await sleep(2000);
  await js(`document.querySelector('#app-desktop').checked = false; document.querySelector('#app-install').click(); 0`);
  let aw = null;
  for (let i = 0; i < 80 && !aw; i++) { aw = uiWins().find((x) => x.webContents.getURL().includes('app=')); await sleep(100); }
  console.log('app window:', !!aw);
  if (aw) {
    aw.setSize(1300, 860); aw.center();
    await sleep(3000);
    await save('app', [[await shot(aw)]]);
    aw.close();
    await sleep(800);
  }

  // ── Profiles: Personal and Work, each in its own window ──
  await js(`library.switchTo(tabSets.data.groups[0].id); 0`);
  await sleep(2000);
  await js(`window.__work = PROFILES.create({ name: 'Work', avatar: { type: 'preset', id: AVATARS[5].id } }).id; renderProfileUI(); switchProfile(window.__work); 0`);
  let w2 = null;
  for (let i = 0; i < 80 && !w2; i++) { w2 = uiWins().find((x) => x !== w && !x.webContents.getURL().includes('app=')); await sleep(100); }
  console.log('work window:', !!w2);
  if (w2) {
    await sleep(3000);
    w2.unmaximize(); w2.setSize(1600, 1000);
    await js(`settings.sounds = false; navigate(active(), ${JSON.stringify(SITE.studio)}); 0`, w2);
    await sleep(3000);
    // the sidebar shows whose window it is (name and avatar at the bottom)
    for (const win of [w, w2]) await js(`document.activeElement?.blur(); toggleSidebar(true); 0`, win);
    await sleep(800);
    // each window in front for its shot: a covered window stops painting its page, and the glass shows flat grey
    for (const [win, name] of [[w, 'profile-personal'], [w2, 'profile-work']]) {
      win.moveTop(); win.focus();
      await sleep(1500);
      await save(name, [[await shot(win)]]);
    }
  }
  app.quit();
});
