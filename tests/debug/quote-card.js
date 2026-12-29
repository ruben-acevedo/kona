// "Create quote card" with real clicks and keys, against local pages only: the image left in the clipboard and the file saved, against the preview.
// The text in the clipboard is put back at the end. The cards: tests/output-windows/quote-card/ of the copied app (%LOCALAPPDATA%\Kona-dev\app-test).
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-quote-card-${process.pid}`);
const { app, BrowserWindow, clipboard, ClipboardItem, nativeImage, webContents } = require('electron');
require('../../main/main.js');
const openPrivate = require('../fixtures/private-window');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'quote-card'); fs.mkdirSync(OUT, { recursive: true });

const WORDS = 'Havia um tempo em que a gente guardava recortes de jornal dentro dos livros. Anos depois, ao abrir uma página qualquer, caía no colo a frase esquecida, amarelada, e com ela voltava a tarde inteira em que fora lida. ';
const FULL = (WORDS.repeat(3)).slice(0, 399) + '.';
const TEXTS = {
  short: ['Ler é viajar sem pressa.'],
  full: [FULL],
  over: [FULL + '!'],
  parts: ['O   primeiro\n parágrafo.', 'O segundo, com <b>marcas</b> &amp; "aspas".', 'O terceiro.'],
  emoji: ['Família 👩‍👩‍👧 e bandeira 🇧🇷 juntas, sem quebrar 👍🏽.'],
  japanese: ['これは「長い」文章です。読むことは、急がずに旅をすることだ。'],
  arabic: ['القراءة سفر بلا عجلة، (كما قال) أحدهم في 2026.'],
  mixed: ['He said القراءة سفر، بلا عجلة، كما قال أحدهم، في كتاب قديم، عن السفر، والقراءة، والحياة and left.'],
  verses: Array(13).fill('Um verso curto.'),
  thai: ['การอ่านคือการเดินทางโดยไม่ต้องรีบร้อนและไม่มีที่สิ้นสุด'],
  address: ['Veja https://example.com/' + 'um-caminho-bem-comprido/'.repeat(8) + ' hoje.'],
};
const TITLE = 'Por que ainda recortamos frases dos jornais: uma história breve das margens, dos cadernos de citações e de tudo aquilo que os leitores salvam para reler &lt;img src=x onerror=alert(1)&gt;';
const PAGE = `<!doctype html><meta charset="utf-8"><title>${TITLE}</title><style>body{font:18px/1.5 Georgia;margin:20px}p{margin:0 0 12px}pre{margin:0}</style>
${Object.entries(TEXTS).map(([id, parts]) => `<div id="${id}">${parts.map((t) => `<p>${t}</p>`).join('')}</div>`).join('')}
<pre id="code">if (a) {\n${' '.repeat(2400)}b();\n}</pre><textarea id="field">Ler é viajar</textarea>`;
let failed = 0;
const check = (name, ok, got = '') => { if (!ok) failed++; console.log(`R ${ok ? 'ok  ' : 'FAIL'} ${name}${got === '' ? '' : ` → ${typeof got === 'string' ? got : JSON.stringify(got)}`}`); };

app.whenReady().then(async () => {
  setTimeout(() => { console.log('R FAIL the script stopped halfway'); app.exit(1); }, 110000);
  let before = null;
  try {
    const asked = [], server = http.createServer((q, s) => { asked.push(q.url); s.setHeader('content-type', 'text/html'); s.end(q.url === '/untitled' ? PAGE.replace(/<title>.*<\/title>/, '') : PAGE); });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}/`;
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    before = await clipboard.readText().catch(() => null);

    const driver = (win) => {
      const wc = win.webContents, js = (c) => wc.executeJavaScript(c), d = { wc, js };
      const until = async (c, ms = 4000) => { for (let t = 0; t < ms; t += 40) { if (await js(c)) return true; await sleep(40); } return false; };
      d.until = until;
      d.go = async (url) => { await js(`navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(200); await until('!!active().wv && !active().loading && !active().pending'); await sleep(400); d.g = webContents.fromId(await js('active().wv.getWebContentsId()')); };
      d.page = (c) => d.g.executeJavaScript(c);
      d.key = (target, keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) target.sendInputEvent({ type, keyCode, modifiers }); };
      /** Selects an element's text and right clicks on it; the labels of the menu. */
      d.menu = async (id) => {
        const [x, y] = await d.page(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.scrollIntoView({ block: 'center' }); if (e.select) e.select(); else getSelection().selectAllChildren(e); const range = e.select ? e : getSelection().getRangeAt(0), r = (e.select ? e.getBoundingClientRect() : range.getClientRects()[0]); return [r.left + 12, r.top + 10]; })()`);
        await sleep(120);
        for (const type of ['mouseDown', 'mouseUp']) d.g.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'right', clickCount: 1 });
        await until('ctx.open'); await sleep(60);
        return js("ctx.items.map((i) => i.label || '-')");
      };
      d.press = async (sel) => { const [x, y] = await js(`(() => { const r = ${sel}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2].map(Math.round); })()`); wc.sendInputEvent({ type: 'mouseMove', x, y }); for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 }); };
      d.shown = () => js("$('#quote-sheet').classList.contains('show')");
      d.create = async (id) => { const items = await d.menu(id); await d.press(`menuEl.querySelectorAll('.ctx-item')[ctx.items.filter((i) => i !== '-').findIndex((i) => i.label === 'Create quote card')]`); await until("$('#quote-sheet').classList.contains('show')"); await sleep(520); return items; };
      d.preview = async () => Buffer.from(await js("new Promise((ok) => quoteCanvas.toBlob(async (b) => ok(new Uint8Array(await b.arrayBuffer()))))"));
      d.closed = () => until("!$('#quote-sheet').classList.contains('show')");
      return d;
    };
    const copied = async () => { for (const i of await clipboard.read()) if (i.types.includes('image/png')) return Buffer.from(await (await i.getType('image/png')).arrayBuffer()); return null; };
    const bits = (png) => nativeImage.createFromBuffer(png).toBitmap(), same = (a, b) => !!a && !!b && bits(a).equals(bits(b));
    /** The background, the box of what is drawn on it, and the contrast of its strongest letters. */
    const look = (png) => {
      const img = nativeImage.createFromBuffer(png), { width, height } = img.getSize(), data = img.toBitmap(), lum = (i) => { const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.0722 * f(data[i]) + 0.7152 * f(data[i + 1]) + 0.2126 * f(data[i + 2]); };
      const back = lum(0), box = [width, height, 0, 0]; let far = back;
      for (let i = 0; i < data.length; i += 4) { if (data[i] === data[0] && data[i + 1] === data[1] && data[i + 2] === data[2]) continue; const x = (i / 4) % width, y = Math.floor(i / 4 / width); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); const l = lum(i); if (Math.abs(l - back) > Math.abs(far - back)) far = l; }
      return { size: [width, height], back: [data[2], data[1], data[0], data[3]], box, contrast: +((Math.max(back, far) + 0.05) / (Math.min(back, far) + 0.05)).toFixed(1) };
    };
    const inside = ({ box }) => box[0] >= 80 && box[1] >= 88 && box[2] <= 1000 && box[3] <= 1000;

    const d = driver(w), { js, wc } = d;
    await js(`if ($('#profile-sheet')?.classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } window.__errors = ''; addEventListener('error', (e) => { window.__errors += e.message; }); addEventListener('unhandledrejection', (e) => { window.__errors += e.reason; }); window.__sfxLog = []; 0`);
    await js("settings.theme = 'light'; applyTheme(); 0");
    await d.go(base);

    const field = await d.menu('field'); check('not offered in a text field', !field.includes('Create quote card') && field.includes('Paste')); d.key(wc, 'Escape'); await sleep(150);
    const items = await d.create('short'); check('offered right after “Highlight”', items.indexOf('Create quote card') === items.indexOf('Highlight') + 2, items);
    check('the window opens with the keyboard on “Copy”', await js("document.activeElement?.id === 'quote-copy'"));
    fs.writeFileSync(path.join(OUT, '00-window-light.png'), (await wc.capturePage()).toPNG());

    await clipboard.write([new ClipboardItem({ 'text/plain': 'nothing yet' })]);
    const light = await d.preview(), a = look(light);
    check('neutral in the light theme: white, 1080 × 1080, inside the margins', a.back.join() === '255,255,255,255' && a.size.join() === '1080,1080' && inside(a) && a.contrast >= 4.5, a);
    await d.press("$('#quote-tone [data-tone=dark]')"); await sleep(120); const dark = await d.preview(), b = look(dark);
    check('turned around: dark, with light letters', b.back.join() === '22,22,24,255' && b.contrast >= 4.5 && inside(b), b);
    /* the keyboard */
    const at = () => js("document.activeElement.id || document.activeElement.dataset.tone"), stops = [];
    for (let i = 0; i < 6; i++) { d.key(wc, 'Tab'); await sleep(60); stops.push(await at()); }
    check('Tab stays in the window', new Set(stops).size === 5 && !stops.includes(undefined) && stops[0] === stops[5], stops);
    await js("$('#quote-tone [data-tone=light]').focus(); 0"); d.key(wc, 'Space'); await sleep(120); check('   and Space turns it back', same(await d.preview(), light));
    await d.page("window.heard = 0; for (const t of ['keydown', 'keyup']) addEventListener(t, () => heard++); 0");
    await js("$('#quote-copy').focus(); 0"); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); wc.sendInputEvent({ type: 'char', keyCode: '\r' }); await sleep(500); const waits = await d.shown(); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' }); await d.closed(); await sleep(200);
    check('Enter copies what the preview shows, closes and gives the page the keyboard, that hears none of it', waits && !(await d.shown()) && same(await copied(), light) && await js('document.activeElement === active().wv') && await d.page('heard') === 0, [waits, await js("$('#toast').textContent"), await d.page('heard')]);
    await d.create('short'); d.key(wc, 'Escape'); await d.closed(); check('Esc closes it', !(await d.shown()) && await js('document.activeElement === active().wv && quoteCanvas.width === 0'));

    await d.create('short'); await js("$('#quote-close').focus(); 0"); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); wc.sendInputEvent({ type: 'char', keyCode: '\r' }); await sleep(300); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' }); await d.closed(); await sleep(200);
    check('and so does Enter on the “×”, that stays out of the page', !(await d.shown()) && await d.page('heard') === 1, await d.page('heard')); // 1: the Esc let go above

    /* the texts */
    await js("settings.theme = 'dark'; applyTheme(); 0");
    const sizes = {};
    for (const id of Object.keys(TEXTS)) {
      if (id === 'over') continue;
      await d.create(id); const png = await d.preview(), l = look(png); fs.writeFileSync(path.join(OUT, `${id}.png`), png);
      const { text, size, drawn } = await js("({ text: quoteCanvas.ariaLabel.replace('Quote card: ', ''), size: quote.card.size, drawn: quote.card.lines.filter((l) => l.quote).map((l) => l.text).join('') })"); sizes[id] = size;
      check(`${id}: whole and inside, dark as the theme`, l.back.join() === '22,22,24,255' && inside(l) && drawn.replace(/\s/g, '') === text.replace(/\s/g, ''), [size, l.box]);
      if (id === 'mixed') { await js("document.body.append(Object.assign(document.createElement('div'), { id: 'proof', innerHTML: `<p style=\"margin:0;width:904px;font:400 ${quote.card.size}px/1.28 'Inter Variable',system-ui;letter-spacing:-.012em;text-wrap:pretty;color:#fff\"></p>` })); Object.assign($('#proof').style, { position: 'fixed', inset: 0, zIndex: 999, background: '#161618', padding: '88px' }); $('#proof p').textContent = quoteCanvas.ariaLabel.replace('Quote card: ', ''); 0"); await sleep(200); fs.writeFileSync(path.join(OUT, '00-mixed-by-chromium.png'), (await wc.capturePage({ x: 0, y: 0, width: 1080, height: 900 })).toPNG()); await js("$('#proof').remove(); 0"); }
      if (id === 'parts') check('   paragraphs stay, repeated spaces don’t', text === 'O primeiro parágrafo.\n\nO segundo, com marcas & "aspas".\n\nO terceiro.', text);
      if (id === 'full') { check('   400 characters', text.length === 400); fs.writeFileSync(path.join(OUT, '00-window-dark.png'), (await wc.capturePage()).toPNG()); }
      d.key(wc, 'Escape'); await d.closed(); await sleep(60);
    }
    check('a short passage is large, a long one small', sizes.short === 124 && sizes.full < 60, sizes);
    await d.create('over'); check('401 characters: asks for less, with nothing to copy', await js("quoteCanvas.hidden && $('#quote-foot').hidden && $('#quote-long').checkVisibility() && document.activeElement.id === 'quote-close'"));
    fs.writeFileSync(path.join(OUT, '00-window-long.png'), (await wc.capturePage()).toPNG()); d.key(wc, 'Escape'); await d.closed();
    await d.create('code'); check('code indented by thousands of spaces isn’t cut', await js('quoteCanvas.ariaLabel') === 'Quote card: if (a) {\nb();\n}'); d.key(wc, 'Escape'); await d.closed();

    /* saving */
    const dir = path.join(process.env.KONA_USER_DATA, 'saved'); fs.mkdirSync(dir);
    await js(`settings.downloadDir = ${JSON.stringify(dir)}; settings.downloadAsk = false; afterSetting('downloadDir'); 0`); await sleep(200);
    await d.create('short'); const shown = await d.preview(); await d.press("$('#quote-save')"); await d.closed(); await sleep(200); const list = fs.readdirSync(dir);
    check('“Save” puts the preview in the Downloads folder', list.length === 1 && /^127\.0\.0\.1 [\d-]+ [\d.]+\.png$/.test(list[0]) && same(fs.readFileSync(path.join(dir, list[0])), shown), [list, await js("$('#toast').textContent")]);

    /* a small window, and a page without a title */
    w.unmaximize(); w.setSize(900, 560); await sleep(700); await d.go(base + 'untitled'); await d.create('full');
    check('a page without a title: its address only', await js("quote.card.lines.filter((l) => !l.quote).map((l) => l.text).join('|')") === '127.0.0.1', await js('active().title'));
    check('a small window still shows the whole card and its buttons', await js("[quoteCanvas, $('#quote-foot'), $('#quote-title')].every((e) => { const r = e.getBoundingClientRect(), s = $('#quote-sheet').getBoundingClientRect(); return r.width > 0 && r.top >= s.top && r.bottom <= s.bottom && s.top >= 0 && s.bottom <= innerHeight; }) && Math.abs(quoteCanvas.offsetWidth - quoteCanvas.offsetHeight) < 2"));
    fs.writeFileSync(path.join(OUT, '00-window-small.png'), (await wc.capturePage()).toPNG()); d.key(wc, 'Escape'); await d.closed();
    check('no errors, sounds played', await js("window.__errors === '' && window.__sfxLog.includes('open') && window.__sfxLog.includes('close')"), await js('window.__errors'));
    check('nothing in the page’s text was asked for or run', !asked.some((u) => /x$/.test(u)), asked);

    /* a private window */
    const p = driver(await openPrivate(w)); await sleep(1200); await p.go(base); const own = await p.create('short');
    check('a private window: offered without “Highlight”', own.includes('Create quote card') && !own.includes('Highlight') && await p.shown());
    const priv = await p.preview(); await p.press("$('#quote-copy')"); await p.closed(); await sleep(200); check('   and it copies', same(await copied(), priv));
  } catch (e) { failed++; console.log('R FAIL', e?.stack || e); }
  if (before !== null) await clipboard.writeText(before);
  console.log(failed ? `R ${failed} FAILED` : 'R ALL OK');
  app.exit(failed ? 1 : 0);
});
