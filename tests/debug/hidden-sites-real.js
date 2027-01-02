// Hidden sites on the real Google, on Windows: one search only (many in a row bring up the "I'm not a robot" check).
// The site is already hidden when the search opens; then it is shown again, and hidden from the menu of its results.
// Saves the page, to compare with the selectors of main/features/search-engines.json when Google changes.
//   KONA_WAIT=1: the window waits 4 minutes for a person to answer the robot check
//   KONA_PAGE=<Windows path of a saved page>: the same checks on it, with no search (its scripts are left out)
// Run: node scripts/windows.js --run=tests/debug/hidden-sites-real.js
const os = require('os'); const path = require('path'); const fs = require('fs'); const https = require('https');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-hidden-real-${process.pid}`);
const { app, BrowserWindow, webContents } = require('electron');
const PAGE = process.env.KONA_PAGE, PORT = 20000 + (process.pid % 20000);
if (PAGE) {
  app.commandLine.appendSwitch('host-resolver-rules', `MAP *:443 127.0.0.1:${PORT}`);
  app.commandLine.appendSwitch('ignore-certificate-errors');
  const html = fs.readFileSync(PAGE, 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const tls = { key: fs.readFileSync(path.join(__dirname, '../fixtures/tls/key.pem')), cert: fs.readFileSync(path.join(__dirname, '../fixtures/tls/cert.pem')) };
  https.createServer(tls, (req, res) => { res.writeHead(/^\/search/.test(req.url) ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); res.end(/^\/search/.test(req.url) ? html : ''); }).listen(PORT, '127.0.0.1');
}
require('../../main/main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'kona-hidden-real'); fs.mkdirSync(OUT, { recursive: true });
const HIDE = 'pinterest.com', NAME = 'Pinterest', QUERY = 'pinterest ideias de decoração de sala';

app.whenReady().then(async () => {
  let failed = 0;
  const check = (name, ok, detail = '') => { if (!ok) failed++; console.log('R', ok ? 'ok  ' : 'FAIL', name, detail === '' ? '' : JSON.stringify(detail)); };
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    const js = (c) => w.webContents.executeJavaScript(c, true);
    const shot = async (name) => fs.writeFileSync(path.join(OUT, `${name}.png`), (await w.webContents.capturePage()).toPNG());
    await js(`settings.sounds = false; settings.hiddenSites = ['${HIDE}']; saveSettings(); focusAddress(); 0`); await sleep(400);
    for (const ch of QUERY) { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(60); }
    await sleep(600);
    await js("document.querySelector('#tabs .tab.active form').requestSubmit(); 0");
    let page; for (let i = 0; i < 100 && !page; i++) { page = webContents.getAllWebContents().find((x) => x.getType() === 'webview' && /google\..*\/(search|sorry)/.test(x.getURL())); await sleep(100); }
    await sleep(5000);
    const robot = () => /\/sorry\//.test(page.getURL());
    if (robot() && process.env.KONA_WAIT) { console.log('R answer the robot check in the Kona window'); for (let i = 0; i < 240 && robot(); i++) await sleep(1000); await sleep(5000); }
    if (robot()) { console.log('R Google asked for the robot check: nothing could be measured'); app.exit(2); return; }
    const inPage = (c) => page.executeJavaScript(c, true);
    if (!PAGE) fs.writeFileSync(path.join(OUT, 'page.html'), await inPage('document.documentElement.outerHTML'));
    // the results that say the site's name, by kind: how many there are and how many show
    const KINDS = { text: '.Ww4FFb .VuuXrf', images: '.vCUuC .R8BTeb', videos: '.sHEJob .Sg4azc', short: '.XRVJtc .E51IV' };
    const count = () => inPage(`Object.fromEntries(Object.entries(${JSON.stringify(KINDS)}).map(([k, s]) => { const all = [...document.querySelectorAll(s)].filter((e) => e.textContent.startsWith('${NAME}')); return [k, [all.length, all.filter((e) => e.checkVisibility()).length]]; }))`);
    const headings = () => inPage("[...document.querySelectorAll('.ULSxyf [role=heading]')].filter((e) => e.checkVisibility() && /^(Imagens|Images|Vídeos|Videos)$/.test(e.textContent)).map((e) => e.textContent)");
    const loaded = await count();
    check(`${NAME} is among the results`, loaded.text[0] > 0 && loaded.images[0] > 0, loaded);
    check('and none of them shows', Object.values(loaded).every(([, seen]) => !seen));
    check('nor the title of a block left empty', !(await headings()).length, await headings());
    await shot('hidden-on-load');
    await js(`showSite('${HIDE}'); 0`); await sleep(500);
    const shown = await count();
    check('taken off the list, they show', shown.text[1] === shown.text[0] && shown.images[1] > 0, shown);
    await shot('shown');
    for (const [kind, sel] of [['image', '.vCUuC img[id^=dimg]'], ['text', '.Ww4FFb h3']]) {
      const at = await inPage(`(() => { const e = [...document.querySelectorAll('${sel}')].find((x) => x.checkVisibility() && /${NAME}/.test(x.closest('.vCUuC, .Ww4FFb').textContent)); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + 20), y: Math.round(r.y + Math.min(r.height / 2, 40)) }; })()`);
      await sleep(500);
      for (const type of ['mouseDown', 'mouseUp']) page.sendInputEvent({ type, ...at, button: 'right', clickCount: 1 });
      await sleep(800);
      const labels = await js("[...document.querySelectorAll('#ctx-menu.show .ctx-label')].map((e) => e.textContent)");
      check(`the menu of ${kind} result offers it`, labels.includes(`Hide ${HIDE} from results`), labels);
      await shot(`menu-${kind}`);
      if (kind === 'image') await js('closeMenu(); 0');
    }
    await js("[...document.querySelectorAll('#ctx-menu .ctx-label')].find((e) => / from results$/.test(e.textContent)).click(); 0"); await sleep(500);
    check('choosing it hides them all', Object.values(await count()).every(([, seen]) => !seen), await count());
    await shot('chosen');
    await js("$('#toast .toast-act').click(); 0"); await sleep(500);
    check('Undo brings them back', JSON.stringify(await count()) === JSON.stringify(shown) && await js("$('#toast').textContent.includes('again') && $('#toast').classList.contains('show')"));
  } catch (e) { failed++; console.log('R FAIL', e.stack); }
  app.exit(failed ? 1 : 0);
});
