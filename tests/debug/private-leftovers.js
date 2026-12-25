// What a private window leaves in the profile. A site is visited only there, with everything that used to be saved or
// to go through the profile's session: the tab and padlock icons, a track's artwork, zoom, automatic reader, "Never
// translate", "Always keep active", a failed download tried again, finished ones (a risky file too), one still running
// when the window closes, a sign-up and a saved password and address filled in.
// Every address of the private visit has "konaleak-" in it, so afterwards nothing in the data folder may contain that.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
const DATA = process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-private-leftovers-${process.pid}`);
const FILES = `${DATA}-files`;
fs.mkdirSync(FILES, { recursive: true });
require('../../main/main.js');
const { app, BrowserWindow, safeStorage, session, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const png = fs.readFileSync(path.join(__dirname, '../../assets/icon-256.png'));
const wav = (() => { const n = 8000 * 30, b = Buffer.alloc(44 + n, 128); // 30 s of silence
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
const late = {}; const slow = { open: 0, cookies: [] };
const server = http.createServer((req, res) => {
  const p = req.url;
  if (/konaleak-(favicon|art)|favicon\.ico/.test(p)) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400' }); res.end(png); return; }
  if (p === '/sound.wav') { res.writeHead(200, { 'Content-Type': 'audio/wav' }); res.end(wav); return; }
  if (p.startsWith('/konaleak-late.bin')) { late.asked = true; res.on('close', () => { late.closed = true; }); setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 1e9 }); late.timer = setInterval(() => res.write(Buffer.alloc(20000)), 50); }, 1500); return; }
  if (p.startsWith('/konaleak-slow.bin')) {
    slow.open += 1; slow.cookies.push(req.headers.cookie || ''); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 1e9 });
    const timer = setInterval(() => res.write(Buffer.alloc(20000)), 50); res.on('close', () => { clearInterval(timer); slow.open -= 1; }); return;
  }
  if (/^\/konaleak-(done\.bin|setup\.exe)/.test(p)) { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); res.end('x'); return; }
  if (/^\/(konaleak-signup|login)/.test(p) && req.method === 'GET') {
    const kind = p.startsWith('/login') ? 'current' : 'new';
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<title>${p}</title><form method="post" action="${p}"><input id="u" name="email"><input id="p" type="password" autocomplete="${kind}-password"><button>Go</button></form>`); return;
  }
  if (p === '/address') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<title>/address</title><form><input id="p" autocomplete="address-line1"><input id="city" autocomplete="address-level2"></form>'); return; }
  if (req.method === 'POST') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<title>welcome</title>Welcome'); return; }
  const who = /^\/who-(\w+)/.exec(p)?.[1];
  if (/^\/(who|konaleak)-/.test(p)) {
    res.writeHead(200, { 'Content-Type': 'text/html', ...(who ? { 'Set-Cookie': `who=${who}` } : {}) });
    res.end(`<html lang="fr"><title>${p}</title>${who ? '' : '<link rel="icon" href="/konaleak-favicon.png">'}<p>Bonjour</p><audio src="/sound.wav" loop></audio>`); return;
  }
  res.writeHead(404); res.end();
});
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
const js = (w, c) => w.webContents.executeJavaScript(c).catch((e) => { throw new Error(`${e.message}\n  in: ${c.slice(0, 160)}`); });
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log('R', ok ? 'PASS' : 'FAIL', name, '·', JSON.stringify(detail)); };
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; let ok; while (!(ok = await Promise.resolve().then(fn).catch(() => false)) && Date.now() < end) await sleep(50); return !!ok; };
const waitWins = (n) => until(async () => wins().length === n && (await Promise.all(wins().map((w) => js(w, 'document.readyState === "complete" && !!active()')))).every(Boolean));
const visit = async (w, url) => { await js(w, `navigate(active(), '${url}'); 0`); await until(() => js(w, `active().title === '${new URL(url).pathname}' && !active().loading`)); };
/** The files in the data folder that mention the private visit. */
function traces(dir = DATA) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) return traces(f);
    try { const b = fs.readFileSync(f); return b.includes('konaleak-') || b.includes(Buffer.from('konaleak-', 'utf16le')) ? [path.relative(DATA, f)] : []; } catch { return []; }
  });
}
setTimeout(() => { console.log('R FAIL took too long'); app.exit(1); }, 60000);

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`, site = `http://konaleak-site.localhost:${port}`;
  await waitWins(1);
  const w1 = wins()[0];
  await js(w1, `Object.assign(settings, { sounds: false, downloadDir: ${JSON.stringify(FILES)} }); saveSettings(); 0`);
  await visit(w1, `${base}/who-profile`);
  await js(w1, 'api.newPrivateWindow()'); await waitWins(2);
  const w2 = wins().find((w) => w !== w1);
  await visit(w2, `${base}/who-private`);

  // a stopped download, tried again from the list
  // (the page taking the focus closes the sidebar, so each press opens it again if needed)
  const press = (act) => until(() => js(w2, `(() => { if (!sidebarOpen()) openSidebarView('downloads'); const b = document.querySelector('#sb-list [data-dl-act="${act}"]'); b?.click(); return !!b; })()`));
  await js(w2, `active().wv.downloadURL('${base}/konaleak-slow.bin'); 0`);
  await press('cancel'); await press('retry');
  await until(() => slow.cookies.length > 1);
  check('trying a private download again uses the private session', slow.cookies.join() === 'who=private,who=private', slow.cookies);
  await until(() => js(w2, 'downloadsList.active().length === 1'), 2000);
  check('and it stays off the profile’s list', (await js(w1, 'downloadsList.items.length')) === 0 && await js(w2, 'downloadsList.items.length === 1 && downloadsList.items[0].priv'), await js(w1, 'downloadsList.items.map((x) => x.name)'));
  await press('cancel'); await until(() => slow.open === 0);

  // finished downloads: they still open from the list, but the profile doesn't learn their path
  for (const f of ['done.bin', 'setup.exe']) {
    await js(w2, `active().wv.downloadURL('${base}/konaleak-${f}'); 0`);
    if (f.endsWith('exe')) await press('keep');
    await until(() => js(w2, `downloadsList.items.some((x) => x.name === 'konaleak-${f}' && x.state === 'completed')`));
  }
  const opens = await js(w2, `api.downloadExists(downloadsList.items.filter((x) => x.state === 'completed').map((x) => x.path))`);
  check('finished private downloads can be opened', opens.join() === 'true,true', opens);
  for (const f of fs.readdirSync(FILES)) fs.rmSync(path.join(FILES, f));

  // passwords: one saved in the profile is filled in private, with nothing offered or written there
  const vault = path.join(DATA, 'passwords', 'persist_kona.json');
  const inPage = (w, c) => js(w, `active().wv.executeJavaScript(${JSON.stringify(c)}, true)`);
  const signIn = (w) => inPage(w, `document.querySelector('#u').value = 'alex'; document.querySelector('#p').value = 'S3cret-pass!'; document.querySelector('form').requestSubmit(); 0`);
  const focusField = async (w) => { // the page counts as focused even with the window behind others
    const d = webContents.fromId(await js(w, 'active().wv.getWebContentsId()')).debugger;
    if (!d.isAttached()) d.attach();
    await d.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    await inPage(w, `document.querySelector('#p').blur(); document.querySelector('#p').focus(); 0`);
  };
  const showing = (sel) => js(w2, `!!document.querySelector('${sel}')`);
  if (!safeStorage.isEncryptionAvailable()) console.log('R SKIP filling a saved password: no encryption here to save one');
  else {
    await visit(w1, `${base}/login`); await signIn(w1);
    await until(() => js(w1, `!!document.querySelector('#pw-bubble.show')`));
    await js(w1, `document.querySelector('#pw-bubble [data-pwb="save"]')?.click(); 0`);
    check('a password is saved in the normal window', await until(() => fs.existsSync(vault), 2000), null);
    const saved = fs.readFileSync(vault, 'utf8');
    await visit(w2, `${base}/login`); await focusField(w2);
    await until(() => showing('#pw-suggest.show [data-acc]'));
    await js(w2, `document.querySelector('#pw-suggest [data-acc]')?.click(); 0`);
    check('a saved password is filled in the private window', await until(() => inPage(w2, `document.querySelector('#p').value === 'S3cret-pass!'`), 3000), null);
    check('without writing when it was used', fs.readFileSync(vault, 'utf8') === saved, null);
  }
  // an address too: filled, without writing when it was used
  await js(w1, `api.af.saveAddress({ street: 'Lane 1', city: 'Town' })`);
  const addresses = path.join(DATA, 'autofill', 'persist_kona.json'), kept = fs.readFileSync(addresses, 'utf8');
  await visit(w2, `${base}/address`); await focusField(w2);
  await until(() => showing('#af-suggest.show [data-af]'));
  await js(w2, `document.querySelector('#af-suggest [data-af]')?.click(); 0`);
  check('a saved address is filled in the private window', await until(() => inPage(w2, `document.querySelector('#city').value === 'Town'`), 3000), null);
  check('without writing when it was used either', fs.readFileSync(addresses, 'utf8') === kept, null);
  await visit(w2, `${site}/konaleak-signup`); await focusField(w2); await sleep(500);
  check('a sign-up in private gets no suggested password', !await showing('#pw-suggest.show [data-gen]'), null);
  await signIn(w2); await sleep(2600);
  check('and no offer to save', !await showing('#pw-bubble.show'), await js(w2, `document.querySelector('#toast').textContent`));

  // the site only seen in private: icons, artwork and the choices made for it
  await visit(w2, `${site}/konaleak-page`);
  const shown = (sel) => until(() => js(w2, `document.querySelector('${sel}')?.naturalWidth > 0`), 4000);
  check('the tab shows the site icon', await shown('#tabs .tab.active .tfav img'), await js(w2, 'active().favicon'));
  await js(w2, `active().wv.executeJavaScript("navigator.mediaSession.metadata = new MediaMetadata({ title: 'x', artwork: [{ src: '/konaleak-art.png' }] }); document.querySelector('audio').play()", true).then(() => 0)`);
  await until(() => js(w2, 'media.list.some((s) => s.artwork)'));
  await js(w2, 'toggleMediaPop(true); 0');
  check('the media panel shows the artwork', await shown('#media-pop img.md-art'), await js(w2, 'media.list.map((s) => s.artwork)'));
  await js(w2, 'toggleMediaPop(false); toggleSitePop(active(), document.querySelector("#tabs .tab.active .lock"), true); 0');
  check('the padlock panel shows the site icon', await shown('#site-pop .si-fav img'), await js(w2, 'document.querySelector("#site-pop .si-fav").innerHTML'));
  await js(w2, `document.querySelector('#site-pop [data-si="keep"]').click(); setSiteZoom(active(), 1.5); 0`);
  await js(w2, `renderReaderPop().then(() => { document.querySelector('#reader-pop [data-auto]').click(); })`);
  await js(w2, `document.querySelector('#translate-pop').classList.add('show'); renderTranslatePop(); document.querySelector('#translate-pop [data-act="never"]').click(); 0`);
  await sleep(300);
  const state = (w) => js(w, `(async () => { const t = { url: '${site}/konaleak-page' }; const on = (s) => document.querySelector(s)?.getAttribute('aria-checked');
    return [zoomFor(t.url), on('#site-pop [data-si="keep"]'), on('#reader-pop [data-auto]'), on('#translate-pop [data-act="never"]')]; })()`);
  const chosen = await state(w2);
  check('zoom, keep active, reader and translation choices work in the private window', chosen.join() === '1.5,true,true,true', chosen);

  // closing the window with a download running (from a page of the same address: the ad blocker refuses another site reaching 127.0.0.1)
  await visit(w2, `${base}/who-private`);
  await js(w2, `active().wv.downloadURL('${base}/konaleak-slow.bin?last'); 0`);
  const running = await until(() => slow.open === 1 && fs.readdirSync(FILES).length > 0);
  check('a private download is running', running && slow.cookies.length === 3, [slow, fs.readdirSync(FILES)]);
  await js(w2, `active().wv.downloadURL('${base}/konaleak-late.bin'); 0`); await until(() => late.asked); // not answered yet
  w2.close(); await until(() => wins().length === 1);
  check('closing the window cancels it', running && await until(() => slow.open === 0, 3000), slow);
  await until(() => late.timer, 3000);
  check('and one the server only answered afterwards', late.asked && await until(() => late.closed, 3000), !!late.closed);
  check('and no unfinished file is left', running && await until(() => fs.readdirSync(FILES).length === 0, 3000), fs.readdirSync(FILES));

  check('the profile’s settings don’t mention the site', !(await js(w1, 'JSON.stringify({ ...localStorage })')).includes('konaleak-'), await js(w1, `Object.keys(settings).filter((k) => JSON.stringify(settings[k])?.includes('konaleak-'))`));
  await js(w1, 'api.newPrivateWindow()'); await waitWins(2);
  check('another private window starts without those choices', (await js(wins().find((w) => w !== w1), `zoomFor('${site}/')`)) === 1, null);
  const icons = path.join(DATA, 'site-icons'), hash = require('crypto').createHash('sha1').update(site).digest('hex');
  check('no icon of the site is kept', !fs.existsSync(path.join(icons, `${hash}.json`)), fs.existsSync(icons) ? fs.readdirSync(icons).length : 0);
  session.defaultSession.flushStorageData(); await sleep(2500);
  const left = traces();
  check('nothing in the data folder mentions the private visit', left.length === 0, left);
}).catch((e) => { failed += 1; console.log('R FAIL', e); }).finally(() => { console.log('R', failed ? `${failed} FAILED` : 'ALL PASSED'); server.close(); app.exit(failed ? 1 : 0); });
