// The dictionary card (like Kindle's) on a right click on selected words, against the real Wiktionary and Wikipedia.
// Needs internet. Screenshots: tests/output-windows/dict-card/.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-dict-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'dict-card'); fs.mkdirSync(OUT, { recursive: true });
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Dictionary test</title>
<style>body{font:18px sans-serif;margin:260px 40px 40px}</style></head><body>
<p>The <span id="w1">serendipity</span> of finding <span id="w2">Mauna Kea</span> on a <span id="w3">qwzxkv</span> map.
This is <span id="long">a whole sentence that is too long</span> to look up. <a id="lk" href="/x">link</a></p>
<p>Uma <span id="pt">cadeira</span> e uma <span id="es">ventana</span>.</p></body></html>`;
const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(PAGE); });
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${JSON.stringify(detail)}`); };

app.whenReady().then(async () => {
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}/`;
    let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
    await sleep(3500);
    const js = (c) => wc.executeJavaScript(c);
    await js(`settings.sounds = false; window.__errors = ''; addEventListener('error', (e) => { window.__errors += e.message + ' | '; }); navigate(active(), ${JSON.stringify(base)}); 0`);
    let guest; for (let i = 0; i < 50 && !guest; i++) { guest = webContents.getAllWebContents().find((w) => w.getType() === 'webview' && w.getURL().startsWith(base)); await sleep(100); }
    await sleep(1500);
    const card = () => js(`document.querySelector('#ctx-dict').classList.contains('show') ? document.querySelector('#ctx-dict').textContent.replace(/\\s+/g, ' ').trim() : ''`);
    const menuTop = () => js(`Math.round(document.querySelector('#ctx-menu').getBoundingClientRect().top)`);
    const esc = async () => { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await sleep(300); };
    /** Selects the element's text and right clicks on it; returns the menu's top right away and the card after a wait. */
    const lookUp = async (sel, wait = 2500) => {
      const p = await guest.executeJavaScript(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); const b = el.getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
      guest.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'right', clickCount: 1 });
      guest.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'right', clickCount: 1 });
      await sleep(400); const top = await menuTop();
      await sleep(wait);
      return { top, after: await menuTop(), text: await card() };
    };
    const a = await lookUp('#w1');
    check('a word shows its meaning', /serendipity/i.test(a.text) && /Wiktionary/.test(a.text), a.text.slice(0, 120));
    check('the menu does not move when the card arrives', a.top === a.after, [a.top, a.after]);
    fs.writeFileSync(path.join(OUT, 'word.png'), (await wc.capturePage()).toPNG());
    await esc(); check('Esc closes the card with the menu', !(await card()));
    const b = await lookUp('#w2');
    check('a name shows the Wikipedia summary', /Mauna Kea/.test(b.text) && /Wikipedia/.test(b.text), b.text.slice(0, 120));
    fs.writeFileSync(path.join(OUT, 'name.png'), (await wc.capturePage()).toPNG());
    await esc();
    const pt = await lookUp('#pt');
    check('a Portuguese word, with Kona in English, is explained in Portuguese', /Substantivo/.test(pt.text) && /assenta/.test(pt.text), pt.text.slice(0, 120));
    fs.writeFileSync(path.join(OUT, 'pt.png'), (await wc.capturePage()).toPNG());
    await esc();
    const es = await lookUp('#es');
    check('a Spanish word without a page language still gets a meaning', !!es.text, es.text.slice(0, 120));
    await esc();
    const c = await lookUp('#w3');
    check('nonsense shows no card', !c.text, c.text);
    await esc();
    const d = await lookUp('#long', 1500);
    check('a long selection shows no card', !d.text, d.text);
    await esc();
    // the "More definitions" button opens Wiktionary in a background tab and closes the menu
    await lookUp('#w1', 300);
    const n = await js('tabs.length');
    await js(`document.querySelector('#ctx-dict .cd-more').click(); 0`); await sleep(600);
    check('the card link opens a background tab', (await js('tabs.length')) === n + 1 && /wiktionary/.test(await js('tabs[tabs.length - 1].url')) && (await js('active().url')).startsWith(base));
    check('and closes the menu', !(await js(`document.querySelector('#ctx-menu').classList.contains('show')`)));
    // off with the address bar's answers
    await js('settings.smartAnswers = false; 0');
    const e = await lookUp('#w1', 1500);
    check('no card with the answers turned off', !e.text, e.text);
    await esc();
    const err = await js("window.__errors || ''");
    check('no page errors', !err, err);
  } catch (e) { check('script', false, e.stack); }
  console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  app.exit(0);
});
