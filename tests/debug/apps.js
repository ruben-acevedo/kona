// N11: installing sites as apps — "Install app" icon on the bar (site with a manifest), the install
// window (name and icon from the manifest), the Windows shortcut (in a test folder, without touching the real
// Start menu), the app window (one tab, no address bar), links leaving the app going
// to the browser, opening again from the shortcut (second-instance), "Open in app", the Settings Apps
// section, a site without a manifest (icon with the initial) and uninstalling. Local server only.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-apps-${process.pid}`);
process.env.KONA_SHORTCUT_DIR = path.join(os.tmpdir(), `kona-apps-lnk-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, shell } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const OUT = path.join(os.tmpdir(), 'kona-apps-shots');
fs.mkdirSync(OUT, { recursive: true });

const ICON = fs.readFileSync(path.join(__dirname, '../../assets/icon-256.png'));
const server = http.createServer((req, res) => {
  const u = req.url;
  if (u === '/icon.png') { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(ICON); return; }
  if (u === '/manifest.json') {
    res.writeHead(200, { 'Content-Type': 'application/manifest+json' });
    res.end(JSON.stringify({ name: 'Caderno Teste', short_name: 'Caderno', start_url: '/app/?fonte=pwa', scope: '/app/', display: 'standalone', theme_color: '#2b6cb0', icons: [{ src: '/icon.png', sizes: '256x256', type: 'image/png' }] }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  if (u.startsWith('/app/')) res.end(`<title>Caderno — ${u}</title><link rel="manifest" href="/manifest.json"><h1>App ${u}</h1><a id="fora" href="/fora" target="_blank">fora</a>`);
  else res.end(`<title>Page ${u}</title><h1>${u}</h1>`);
});
const uiWins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
const appWins = () => uiWins().filter((w) => w.webContents.getURL().includes('app='));
const browserWins = () => uiWins().filter((w) => !w.webContents.getURL().includes('app='));
const lnks = (sub) => { try { return fs.readdirSync(path.join(process.env.KONA_SHORTCUT_DIR, sub)); } catch { return []; } };

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let w; while (!(w = browserWins()[0])) await sleep(50);
  await sleep(3000);
  const js = (c, win = w) => win.webContents.executeJavaScript(c).catch((e) => { throw new Error(`${e.message} ← ${c}`); });
  await js("settings.sounds = false; setLanguage('pt-BR'); 0");

  // ── site with a manifest: "Install app" icon ──
  await js(`navigate(active(), '${base}/app/notas'); newTab('${base}/outra', false); 0`); await sleep(1500);
  await js("activate(tabs[0].id); 0"); await sleep(1200);
  log('Site with a manifest → button:', await js("(() => { const b = document.querySelector('#tabs .tab.active .appbtn'); return b.hidden ? '(hidden)' : b.title; })()"));
  await js("activate(tabs[1].id); 0"); await sleep(400);
  log('Site without a manifest → button hidden:', await js("document.querySelector('#tabs .tab.active .appbtn').hidden"), '· page menu has:', JSON.stringify(await js('appMenuItems(active()).map((i) => i.label)')));
  await js("activate(tabs[0].id); 0"); await sleep(300);
  await w.webContents.capturePage({ x: 0, y: 0, width: 1400, height: 60 }).then((i) => fs.writeFileSync(path.join(OUT, 'bar.png'), i.toPNG()));

  // ── instalar ──
  await js("document.querySelector('#tabs .tab.active .appbtn').click(); 0"); await sleep(2000);
  log('Install window → name:', await js("document.querySelector('#app-name').value"), '· origin:', await js("document.querySelector('#app-origin').textContent"), '· icon:', await js("!!document.querySelector('#app-icon img')"), '· button enabled:', await js("!document.querySelector('#app-install').disabled"));
  await w.webContents.capturePage().then((i) => fs.writeFileSync(path.join(OUT, 'sheet.png'), i.toPNG()));
  await js("document.querySelector('#app-desktop').checked = true; document.querySelector('#app-install').click(); 0");
  for (let i = 0; i < 60 && !appWins().length; i++) await sleep(100);
  await sleep(2500);
  const aw = appWins()[0];
  const list = JSON.parse(fs.readFileSync(path.join(process.env.KONA_USER_DATA, 'apps.json'), 'utf8'));
  const rec = list[0];
  log('Instalado →', JSON.stringify({ nome: rec?.name, inicio: rec?.startUrl.replace(base, ''), escopo: rec?.scope.replace(base, ''), cor: rec?.themeColor }));
  log('   site tab closed in the browser:', await js('tabs.map((t) => t.url.replace(location.origin, "")).join(", ")').then((s) => s.replace(new RegExp(base.replace(/[.:/]/g, '\\$&'), 'g'), '')));
  log('   shortcuts → Start menu:', lnks('Start Menu').join(', '), '· desktop:', lnks('Desktop').join(', '));
  if (process.platform === 'win32' && lnks('Start Menu').length) {
    const l = shell.readShortcutLink(path.join(process.env.KONA_SHORTCUT_DIR, 'Start Menu', lnks('Start Menu')[0]));
    log('   shortcut points to:', path.basename(l.target), l.args.replace(/"[^"]*"\s*/, '"<app>" '), '· taskbar id:', l.appUserModelId, '· .ico icon:', fs.existsSync(l.icon));
  }
  await sleep(2000); // the window's opening animation
  log('App window → open:', !!aw, '· tabs:', await js('tabs.length', aw), '· page:', (await js('active().url', aw)).replace(base, ''), '· app mode:', await js("document.body.classList.contains('app-mode')", aw));
  log('   address bar hidden:', await js("getComputedStyle(document.querySelector('#tabs .tab.active .addr')).display", aw), '· title on the strip:', await js("document.querySelector('#tabs .tab.active .title').textContent", aw), '· window title:', aw.getTitle());
  await aw.webContents.capturePage().then((i) => fs.writeFileSync(path.join(OUT, 'app-window.png'), i.toPNG()));

  // ── the pinned tabs, which the app window doesn't show, stay saved ──
  await js(`newTab('${base}/pinned', false); 0`); await sleep(1500);
  await js('library.pin(active()); render(); library.onTabsChanged(); 0'); await sleep(500);
  const pins = () => js("JSON.parse(localStorage.getItem(profileKey('pinned'))).map((p) => new URL(p.url).pathname).join(' ')");
  const pinsBefore = await pins();
  aw.focus();
  await js("(() => { const el = document.querySelector('#tabs .tab.active'), r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + 40, clientY: r.y + 10 })); })()", aw); await sleep(500);
  log('App tab menu →', await js("[...document.querySelectorAll('#ctx-menu.show .ctx-label')].map((x) => x.textContent).join(', ')", aw));
  await js('closeMenu(); library.pin(active()); 0', aw); await sleep(800);
  log('   pinned tabs saved:', pinsBefore, '→', await pins(), '· app tab pinned:', await js('!!active().pinned', aw));
  await js('closeTab(active().id, { force: true }); 0'); await sleep(300);

  // ── links leaving the app ──
  const before = await js('tabs.length');
  await js(`newTab('${base}/fora', false); 0`, aw); await sleep(1500);
  log('Link in a new window (target=_blank) → app tabs:', await js('tabs.length', aw), '· browser tabs:', before, '→', await js('tabs.length'), '· last:', (await js('tabs[tabs.length - 1].url')).replace(base, ''));
  aw.focus();
  await js(`navigate(active(), '${base}/outro-lugar'); 0`, aw); await sleep(1500);
  log('Outside the scope inside the app → address before the title:', await js("document.querySelector('#tabs .tab.active').classList.contains('outscope') && document.querySelector('#tabs .tab.active .title').dataset.host", aw));
  await aw.webContents.capturePage({ x: 0, y: 0, width: 1180, height: 60 }).then((i) => fs.writeFileSync(path.join(OUT, 'app-outscope.png'), i.toPNG()));
  await js("shortcut('t'); 0", aw); await sleep(800);
  log('Ctrl+T in the app → app tabs:', await js('tabs.length', aw), '· browser windows:', browserWins().length);

  // ── opening again from the shortcut (Windows calls Kona with --kona-app=<id>) ──
  aw.close(); await sleep(800);
  app.emit('second-instance', {}, ['Kona.exe', `--kona-app=${rec.id}`], process.cwd());
  for (let i = 0; i < 60 && !appWins().length; i++) await sleep(100);
  await sleep(1500);
  const aw2 = appWins()[0];
  log('Shortcut with Kona open → app window:', !!aw2, '· page:', aw2 && (await js('active().url', aw2)).replace(base, ''));
  app.emit('second-instance', {}, ['Kona.exe', `--kona-app=${rec.id}`], process.cwd()); await sleep(800);
  log('   again → still a single window:', appWins().length);

  // ── "Open in app" in the browser ──
  w.focus();
  await js(`navigate(active(), '${base}/app/outra-nota'); 0`); await sleep(1800);
  log('App page in the browser → button:', await js("(() => { const b = document.querySelector('#tabs .tab.active .appbtn'); return b.hidden ? '(hidden)' : b.title; })()"), '· menu:', JSON.stringify(await js('appMenuItems(active()).map((i) => i.label)')));
  await js("document.querySelector('#tabs .tab.active .appbtn').click(); 0"); await sleep(1500);
  log('   open in app → page in the app:', (await js('active().url', aw2)).replace(base, ''), '· app windows:', appWins().length);

  // ── Settings › Apps ──
  w.focus();
  await js("openSettings('apps'); 0"); await sleep(1200);
  await js("settingsPage.scrollTo('apps'); 0"); await sleep(900);
  log('Settings › Apps →', await js("[...document.querySelectorAll('.st-app b')].map((b) => b.textContent).join(', ')"));
  await w.webContents.capturePage().then((i) => fs.writeFileSync(path.join(OUT, 'settings.png'), i.toPNG()));

  // ── site without a manifest: icon with the initial ──
  await js(`newTab('${base}/blog', false); 0`); await sleep(1500);
  await js('openInstallSheet(active()); 0'); await sleep(2000);
  log('No manifest → name:', await js("document.querySelector('#app-name').value"), '· generated icon:', await js("document.querySelector('#app-icon img')?.src.startsWith('data:image/png')"));
  await js("document.querySelector('#app-install').click(); 0"); await sleep(2500);
  log('   installed:', await js('installedApps.map((a) => a.name + " (" + a.scope.replace(location.origin, "") + ")").join(", ")').then((s) => s.replace(new RegExp(base.replace(/[.:/]/g, '\\$&'), 'g'), '')), '· app windows:', appWins().length);

  // ── desinstalar ──
  for (const a of await js('installedApps.map((a) => a.id)')) await js(`api.apps.uninstall('${a}')`);
  await sleep(1200);
  log('Uninstall everything → apps:', JSON.parse(fs.readFileSync(path.join(process.env.KONA_USER_DATA, 'apps.json'), 'utf8')).length, '· shortcuts:', lnks('Start Menu').length + lnks('Desktop').length, '· app windows:', appWins().length, '· Settings:', await js("document.querySelectorAll('.st-app').length"));
  log('capturas em:', OUT);
  server.close(); app.exit(0);
}).catch((e) => { log('FAILED', e.stack || e); app.exit(1); });
