// Hidden sites, on Windows: a page with the structure of Google's results, served here under Google's address, a piece at a time.
// The real Google: hidden-sites-real.js. With KONA_BROKEN=1, the catalogue is not one: everything has to show.
// Run: node scripts/windows.js --run=tests/debug/hidden-sites.js
const os = require('os'); const path = require('path'); const fs = require('fs'); const https = require('https');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-hidden-sites-${process.pid}`);
const BROKEN = !!process.env.KONA_BROKEN;
if (BROKEN) require('../../main/features/search-engines.json').engines[0].pages[0].results[0].item = 7;
const PORT = 20000 + (process.pid % 20000);
const { app, BrowserWindow, webContents } = require('electron');
app.commandLine.appendSwitch('host-resolver-rules', `MAP *:443 127.0.0.1:${PORT}`);
app.commandLine.appendSwitch('ignore-certificate-errors');
require('../../main/main.js');
const openPrivate = require('../fixtures/private-window');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'kona-hidden-sites'); fs.mkdirSync(OUT, { recursive: true });

const result = (id, url, item = 'Ww4FFb vt6azd') => `<div class="${item}" id="${id}"><div class="yuRUbf"><a href="${url}"><h3>${id}</h3><cite>${url}</cite></a></div><p class="text">About ${id}</p><img class="photo" width="60" height="30" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='30'%3E%3Crect width='60' height='30' fill='%23888'/%3E%3C/svg%3E"><a class="tr" href="https://translate.google.com/translate?u=${url}">Translate this page</a></div>`;
const FIRST = [['pin', 'https://www.pinterest.com/ideas'], ['wiki', 'https://en.wikipedia.org/wiki/Room'], ['pinbr', 'https://br.pinterest.com/sala'], ['pinuk', 'https://www.pinterest.co.uk/a'], ['notpin', 'https://notpinterest.com/'], ['quora', 'https://www.quora.com/x']];
const HEAD = `<!doctype html><meta charset="utf-8"><title>room - Google Search</title><style>body{font:15px Arial;margin:20px 160px;max-width:650px}.Ww4FFb,.changed{margin:0 0 28px}h3{margin:0;font-weight:400;font-size:20px}cite{font-size:12px;color:#555}p{margin:4px 0}</style>
<script>window.flashed = []; (function look() { for (const e of document.querySelectorAll('[id^="pin"]')) if (!/uk/.test(e.id) && e.checkVisibility()) flashed.push(e.id); requestAnimationFrame(look); })();
window.more = (n) => document.querySelector('#rso').insertAdjacentHTML('beforeend', document.querySelector('template').innerHTML.replaceAll('NN', n));</script>
<a id="own" href="https://www.google.com/preferences">Settings</a><template>${result('pinNN', 'https://www.pinterest.com/more')}${result('lateNN', 'https://late.example.com/')}</template><div id="rso">`;
const tls = { key: fs.readFileSync(path.join(__dirname, '../fixtures/tls/key.pem')), cert: fs.readFileSync(path.join(__dirname, '../fixtures/tls/cert.pem')) };
const server = https.createServer(tls, async (req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  if (!/^www\.google\./.test(req.headers.host)) { res.end(`<!doctype html><title>${req.headers.host}</title><h1>${req.headers.host}</h1>`); return; }
  res.write(HEAD);
  for (const [id, url] of FIRST) { res.write(result(id, url, req.url.includes('changed') ? 'changed' : undefined)); await sleep(60); }
  if (req.url.includes('slow')) await sleep(6000);
  res.end('</div>');
});

app.whenReady().then(async () => {
  let failed = 0;
  const check = (name, ok, detail = '') => { if (!ok) failed++; console.log('R', ok ? 'ok  ' : 'FAIL', name, detail === '' ? '' : JSON.stringify(detail)); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  try {
    await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
    let w1; while (!(w1 = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    const js = (w, c) => w.webContents.executeJavaScript(c, true).catch((e) => { throw new Error(`${e.message}\n${c}`); });
    const shot = async (w, name) => fs.writeFileSync(path.join(OUT, `${name}.png`), (await w.webContents.capturePage()).toPNG());
    const guest = async (w) => webContents.fromId(await js(w, 'active().wv.getWebContentsId()'));
    const go = async (w, url) => { await js(w, `navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(1500); return guest(w); };
    const SEARCH = 'https://www.google.com/search?q=room';
    const seen = (page) => page.executeJavaScript("[...document.querySelectorAll('#rso > div')].filter((e) => e.checkVisibility()).map((e) => e.id)");
    const menu = async (w, sel) => {
      const page = await guest(w);
      const p = await page.executeJavaScript(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + 10), y: Math.round(r.y + r.height / 2) }; })()`);
      await sleep(80);
      for (const type of ['mouseDown', 'mouseUp']) page.sendInputEvent({ type, ...p, button: 'right', clickCount: 1 });
      await sleep(450);
      return js(w, "[...document.querySelectorAll('#ctx-menu.show .ctx-label')].map((e) => e.textContent)");
    };
    const offered = async (w, sel) => { const l = await menu(w, sel); await js(w, 'closeMenu(); 0'); return l.length ? l.find((t) => /Hide .* from|^Ocultar .* d/.test(t)) || '' : 'no menu'; };
    const hide = async (w, sel) => { await menu(w, sel); await js(w, "[...document.querySelectorAll('#ctx-menu .ctx-label')].find((e) => / from results$/.test(e.textContent)).click(); 0"); await sleep(250); };
    const ALL = FIRST.map(([id]) => id), WITHOUT = ['wiki', 'pinuk', 'notpin', 'quora'];
    await js(w1, "if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } settings.sounds = true; window.__sfxLog = []; 0");

    let page = await go(w1, SEARCH);
    if (BROKEN) {
      await js(w1, "settings.hiddenSites = ['pinterest.com']; saveSettings(); 0"); page = await go(w1, SEARCH);
      check('with a broken catalogue every result shows, and nothing is offered', same(await seen(page), ALL) && await offered(w1, '#pin h3') === '', await seen(page));
      app.exit(failed ? 1 : 0); return;
    }
    check('(the look-out for a flash sees what is drawn)', (await page.executeJavaScript('flashed.length')) > 0);
    const where = { pin: await offered(w1, '#pin h3'), uk: await offered(w1, '#pinuk h3'), photo: await offered(w1, '#pin .photo'), text: await offered(w1, '#pin .text'), translate: await offered(w1, '#pin .tr'), own: await offered(w1, '#own') };
    check('offered on the link and the picture of a result, with its site; not on text nor on Google’s own links', same(where, { pin: 'Hide pinterest.com from results', uk: 'Hide pinterest.co.uk from results', photo: 'Hide pinterest.com from results', text: '', translate: '', own: '' }), where);
    page = await go(w1, 'https://www.google.com/search?q=slow');
    for (const type of ['mouseDown', 'mouseUp']) page.sendInputEvent({ type, x: 170, y: 50, button: 'right', clickCount: 1 }); // the first result; asking the page where it is would wait for it to load
    await sleep(450);
    const early = await js(w1, "[...document.querySelectorAll('#ctx-menu.show .ctx-label')].map((e) => e.textContent)");
    check('the menu opens while the page is still loading', page.isLoadingMainFrame() && early.includes('Hide pinterest.com from results'), early.length);
    await js(w1, 'closeMenu(); 0'); await sleep(5000);
    page = await go(w1, SEARCH);
    await menu(w1, '#pin h3'); await shot(w1, 'menu'); await js(w1, 'closeMenu(); 0');
    const top = (id) => page.executeJavaScript(`Math.round(document.querySelector('#${id}').getBoundingClientRect().top + scrollY)`);
    const firstPlace = await top('pin');
    await js(w1, '__sfxLog.length = 0; 0'); await hide(w1, '#pin h3'); await shot(w1, 'hidden');
    check('choosing it hides the site and its subdomains, not the look-alikes', same(await seen(page), WITHOUT), await seen(page));
    check('with no empty space: the next one takes its place', await top('wiki') === firstPlace, [firstPlace, await top('wiki')]);
    check('it is told (to screen readers too) and has its sounds', await js(w1, "$('#toast').firstChild.textContent === 'pinterest.com is hidden from your search results' && $('#toast').getAttribute('role') === 'status' && ['select', 'close'].every((s) => __sfxLog.includes(s))"), await js(w1, '__sfxLog'));
    await js(w1, "$('#toast .toast-act').click(); 0"); await sleep(200);
    check('Undo brings them back at once', same(await seen(page), ALL), await seen(page));
    await hide(w1, '#pinbr h3');

    page = await go(w1, SEARCH);
    await page.executeJavaScript('more(1); 0'); await sleep(200); await page.executeJavaScript('more(2); 0'); await sleep(200);
    check('loaded again, and with more results arriving: still hidden', same(await seen(page), [...WITHOUT, 'late1', 'late2']), await seen(page));
    check('and never drawn, not in a single frame', same(await page.executeJavaScript('flashed'), []), await page.executeJavaScript('flashed.length'));
    page = await go(w1, 'https://www.google.com.br/search?q=room');
    check('the same in Google of another country', same(await seen(page), WITHOUT));
    page = await go(w1, 'https://www.google.com/search?q=changed');
    check('the engine changed its page: everything shows', same(await seen(page), ALL), await seen(page));
    page = await go(w1, 'https://www.google.com/maps?q=room');
    check('not a page of results: everything shows and nothing is offered', same(await seen(page), ALL) && await offered(w1, '#pin h3') === '');
    page = await go(w1, 'https://www.pinterest.com/ideas');
    check('a hidden site still opens', await page.executeJavaScript('document.title') === 'www.pinterest.com');
    page = await go(w1, SEARCH); await page.executeJavaScript("document.querySelector('#wiki a').click(); 0"); await sleep(900);
    await js(w1, 'goBack(); 0'); await sleep(1200); page = await guest(w1);
    check('back to the results: hidden, and the menu still offers', same(await seen(page), WITHOUT) && await offered(w1, '#quora h3') === 'Hide quora.com from results');

    await js(w1, 'settings.adblock = false; saveSettings(); 0'); page = await go(w1, SEARCH);
    check('with the ad blocker off', same(await seen(page), WITHOUT) && same(await page.executeJavaScript('flashed'), []));
    await js(w1, 'settings.adblock = true; saveSettings(); 0');

    let p = await openPrivate(w1); await sleep(500);
    let inPrivate = await go(p, SEARCH);
    check('a private window follows the profile’s list', same(await seen(inPrivate), WITHOUT));
    await hide(p, '#quora h3');
    page = await go(w1, SEARCH);
    check('what it hides stays in it', same(await seen(inPrivate), ['wiki', 'pinuk', 'notpin']) && same(await seen(page), WITHOUT) && same(await js(w1, 'JSON.parse(localStorage.getItem(profileKey("settings"))).hiddenSites'), ['pinterest.com']), await seen(inPrivate));
    p.close(); await sleep(800); p = await openPrivate(w1); await sleep(500);
    inPrivate = await go(p, SEARCH);
    check('and is forgotten when it closes', same(await seen(inPrivate), WITHOUT), await seen(inPrivate));
    p.close(); await sleep(500);

    const others = new Set(BrowserWindow.getAllWindows());
    await js(w1, "switchProfile(PROFILES.create({ name: 'Work', avatar: { type: 'preset', id: AVATARS[5].id } }).id); 0");
    let w2; for (let i = 0; i < 80 && !w2; i++) { await sleep(100); w2 = BrowserWindow.getAllWindows().find((x) => !others.has(x)); }
    await sleep(2500);
    check('another profile has its own list', same(await seen(await go(w2, SEARCH)), ALL));
    w2.close(); await sleep(500);

    /* Settings, with a page of results open in another tab */
    await js(w1, "window.__results = active().id; openSettings('geral'); 0"); await sleep(900);
    const list = () => js(w1, "$$('#hidden-list .st-keep-host').map((e) => e.textContent)");
    const add = async (text) => { await js(w1, `$('#hidden-site').focus(); $('#hidden-site').value = ${JSON.stringify(text)}; 0`); w1.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); w1.webContents.sendInputEvent({ type: 'char', keyCode: '\r' }); w1.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); await sleep(400); return js(w1, "$('#toast').textContent"); };
    check('Settings shows the list', same(await list(), ['pinterest.com']));
    const refused = await add('not a site');
    check('text that is not an address is refused, with the reason', refused === 'Type a site’s address, like pinterest.com' && same(await list(), ['pinterest.com']), refused);
    await add('https://en.wikipedia.org/wiki/Room?x=1');
    check('an address is kept as its site, and the open results follow', same(await list(), ['pinterest.com', 'wikipedia.org']) && same(await seen(page), ['pinuk', 'notpin', 'quora']), await list());
    check('the keyboard stays in the field, and the remove buttons say their site', await js(w1, "document.activeElement.id === 'hidden-site' && $$('#hidden-list button').map((b) => b.getAttribute('aria-label')).join() === 'Remove pinterest.com,Remove wikipedia.org'"));
    await js(w1, "$('#hidden-list').scrollIntoView({ block: 'center' }); 0"); await sleep(5200); await shot(w1, 'settings');
    await js(w1, "$$('#hidden-list button').forEach((b) => $(`#hidden-list [data-site=\"${b.dataset.site}\"]`).click()); 0"); await sleep(300);
    check('removing brings the results back', same(await list(), []) && same(await seen(page), ALL), await seen(page));
    for (const [lang, label] of [['pt-BR', 'Ocultar pinterest.com dos resultados'], ['es', 'Ocultar pinterest.com de los resultados']]) {
      await js(w1, `setLanguage('${lang}'); 0`); await sleep(500); await shot(w1, `settings-${lang}`);
      await js(w1, 'activate(__results); 0'); await sleep(400);
      const got = await offered(w1, '#pin h3'); check(`in ${lang}`, got === label, got);
      await js(w1, "openSettings('geral'); 0"); await sleep(300);
    }
  } catch (e) { failed++; console.log('R FAIL', e.stack); }
  app.exit(failed ? 1 : 0);
});
