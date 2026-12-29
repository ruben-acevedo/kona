// The three styles of a quote card in both formats, with real clicks and keys, on local pages, with real photos of the curation, and on real sites:
// the size, the contrast measured in the image, the font of the page, and what is remembered. The cards: tests/output-windows/quote-card-styles/ of the
// copied app (%LOCALAPPDATA%\Kona-dev\app-test). quote-card.js covers the texts, copying and saving. Needs the internet.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-quote-styles-${process.pid}`);
const { app, BrowserWindow, webContents } = require('electron');
require('../../main/main.js');
const openPrivate = require('../fixtures/private-window');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'quote-card-styles'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });

const TEXT = 'A melhor página é aquela que some: fica só a voz de quem escreveu, clara, no ritmo de quem lê. O resto é moldura, e a moldura não precisa falar.';
const LONG = 'Havia um tempo em que a gente guardava recortes de jornal dentro dos livros. Anos depois, ao abrir uma página qualquer, caía no colo a frase esquecida, amarelada, e com ela voltava a tarde inteira. '.repeat(2).slice(0, 399) + '.';
const SITES = ['https://en.wikipedia.org/wiki/Reading', 'https://www.theguardian.com/about', 'https://www.smashingmagazine.com/about/', 'https://web.dev/articles/vitals'];
let failed = 0;
const check = (name, ok, got = '') => { if (!ok) failed++; console.log(`R ${ok ? 'ok  ' : 'FAIL'} ${name}${got === '' ? '' : ` → ${typeof got === 'string' ? got : JSON.stringify(got)}`}`); };

app.whenReady().then(async () => {
  setTimeout(() => { console.log('R FAIL the script stopped halfway'); app.exit(1); }, 150000);
  try {
    const asked = [], [georgia, wide] = ['georgia', 'bahnschrift'].map((name) => fs.readFileSync(path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', `${name}.ttf`)));
    const server = http.createServer((q, s) => {
      asked.push(q.url);
      if (q.url.startsWith('/font')) { s.setHeader('content-type', 'font/ttf'); s.setHeader('access-control-allow-origin', q.headers.origin || '*'); s.setHeader('vary', 'Origin'); s.setHeader('cache-control', q.url.includes('gone') ? 'no-store' : 'max-age=600'); s.end(q.url.includes('wide') ? wide : georgia); return; }
      const { searchParams: p } = new URL(q.url, 'http://x'), other = `http://localhost:${server.address().port}`;
      s.setHeader('content-type', 'text/html'); s.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; font-src *"); // the page couldn't read its own font
      s.end(`<!doctype html><meta charset="utf-8"><title>Por que ainda recortamos frases dos jornais: uma história breve das margens e dos cadernos de citações</title><style>
@font-face { font-family: "Marca Web"; src: url(${other}/font.ttf); } @font-face { font-family: Gone; src: url(${other}/font-gone.ttf); } @font-face { font-family: Wide; src: url(${other}/font-wide.ttf); font-weight: 300 700; font-stretch: 75% 100%; }
body { margin: 0; padding: 90px 40px; background: ${p.get('back') || '#fff'}; color: ${p.get('ink') || '#111'}; font: 20px/1.5 sans-serif; } #web { font-family: "Marca Web", serif; } #gone { font-family: Gone; } #narrow { font-family: Wide; font-stretch: 75%; } #system { font: italic 700 20px "Courier New"; }</style>
<p id="web">${TEXT}</p><p id="gone">${TEXT}</p><p id="narrow">${TEXT}</p><p id="system">${TEXT}</p><p id="bold"><b>A melhor</b> página é <i>aquela</i> que some: fica só a voz de quem escreveu.</p><p id="long" style="font-family:'Marca Web'">${LONG}</p>`);
    });
    await new Promise((r) => server.listen(0, r));
    const base = `http://127.0.0.1:${server.address().port}/`;
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);

    const driver = (win) => {
      const wc = win.webContents, js = (c) => wc.executeJavaScript(c), d = { wc, js };
      const until = async (c, ms = 6000) => { for (let t = 0; t < ms; t += 40) { if (await js(c)) return true; await sleep(40); } return false; };
      d.go = async (url, ms = 6000) => { await js(`navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(200); await until('!!active().wv && !active().loading && !active().pending', ms); await sleep(700); d.g = webContents.fromId(await js('active().wv.getWebContentsId()')); };
      d.page = (c) => d.g.executeJavaScript(c);
      d.key = (keyCode) => { for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode }); };
      d.press = async (sel) => { const [x, y] = await js(`(() => { const r = ${sel}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2].map(Math.round); })()`); wc.sendInputEvent({ type: 'mouseMove', x, y }); for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 }); };
      /** Selects the text of an element and opens its card; how long the window took. */
      d.create = async (find) => {
        const [x, y] = await d.page(`(() => { const e = ${find}; e.scrollIntoView({ block: 'center' }); getSelection().selectAllChildren(e); const r = getSelection().getRangeAt(0).getClientRects()[0]; return [r.left + 12, r.top + r.height / 2]; })()`);
        await sleep(200); for (const type of ['mouseDown', 'mouseUp']) d.g.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'right', clickCount: 1 });
        await until('ctx.open'); await sleep(60); const from = Date.now();
        await d.press("menuEl.querySelectorAll('.ctx-item')[ctx.items.filter((i) => i !== '-').findIndex((i) => i.label === 'Create quote card')]"); await until("$('#quote-sheet').classList.contains('show')"); const took = Date.now() - from; await sleep(450); return took;
      };
      d.pick = async (key, value) => { await d.press(`$('#quote-${key} [data-${key}=${value}]')`); await until(`$('#quote-${key} [data-${key}=${value}]').ariaPressed === 'true'`); await sleep(60); };
      d.close = async () => { d.key('Escape'); await until("!$('#quote-sheet').classList.contains('show')"); await sleep(80); };
      d.save = async (name) => fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(await js("new Promise((ok) => quoteCanvas.toBlob(async (b) => ok(new Uint8Array(await b.arrayBuffer()))))")));
      /** The card against itself without letters: where they are drawn, the worst contrast between the color behind them and the strongest letters. */
      d.look = () => js(`(async () => {
        const { width, height } = quoteCanvas, pixels = () => quoteCanvas.getContext('2d').getImageData(0, 0, width, height).data, { sheet, size, lines } = quote.card, own = layQuote;
        pixels(); pixels(); // once read, a canvas is drawn without the GPU, that scales a photo a little differently: both from here on
        layQuote = (o) => ({ ...own(o), lines: [] }); await drawQuote(); const bare = pixels(); layQuote = own; await drawQuote(); const full = pixels();
        const back = [], box = [width, height, 0, 0], light = (d, i) => lightOf([d[i], d[i + 1], d[i + 2]]); let low = 1, high = 0;
        for (let i = 0; i < full.length; i += 4) { if (Math.abs(full[i] - bare[i]) + Math.abs(full[i + 1] - bare[i + 1]) + Math.abs(full[i + 2] - bare[i + 2]) < 60) continue; const x = i / 4 % width, y = Math.floor(i / 4 / width); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); back.push(light(bare, i)); const l = light(full, i); low = Math.min(low, l); high = Math.max(high, l); }
        const mean = back.reduce((a, b) => a + b, 0) / back.length, ink = high - mean > mean - low ? high : low;
        return { size: width + 'x' + height, letter: size, ratio: +back.reduce((least, b) => Math.min(least, ratioOf(b, ink)), 21).toFixed(2), inside: box[0] >= sheet.x + 55 && box[1] >= sheet.y + 55 && box[2] <= sheet.x + sheet.width - 55 && box[3] <= sheet.y + sheet.height - 50, font: lines[0].font.replace(/, "Inter.*/, ''), faces: quote.faces.length };
      })()`);
      return d;
    };
    const good = (l, format) => l.ratio >= 4.5 && l.inside && l.size === (format === 'tall' ? '1080x1920' : '1080x1080');

    const d = driver(w), { js, wc } = d;
    await js(`if ($('#profile-sheet')?.classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } window.__errors = ''; addEventListener('error', (e) => { window.__errors += e.message; }); addEventListener('unhandledrejection', (e) => { window.__errors += e.reason; }); window.__sfxLog = []; 0`);
    await js("settings.theme = 'light'; applyTheme(); 0");
    const both = async (name) => { for (const format of ['square', 'tall']) { await d.pick('format', format); const l = await d.look(); check(`${name}, ${format}`, good(l, format), l); await d.save(`${name}-${format}`); } };

    /* the color of the site */
    for (const [name, back, ink] of [['light', '#f6e7c1', '#111'], ['dark', '#12324a', '#eee'], ['middle', '#e4572e', '#fff']]) {
      await d.go(`${base}?back=${encodeURIComponent(back)}&ink=${encodeURIComponent(ink)}`); asked.length = 0; const took = await d.create("document.getElementById('web')");
      if (name === 'light') { const l = await d.look(); check('the web font of the page, from another address, with the page forbidden to read it; nothing asked again', l.faces === 1 && l.font.includes('Kona quote') && !asked.length, [l.font, asked, `${took} ms`]); }
      await d.pick('style', 'site'); check(`site ${name}: the color of the bar`, await js(`(() => { const [r, g, b] = quoteCanvas.getContext('2d').getImageData(4, 4, 1, 1).data, bar = active().bar.color; return bar === '${back}' && [1, 3, 5].map((i) => parseInt(bar.slice(i, i + 2), 16)).join() === [r, g, b].join(); })()`));
      await both(`site-${name}`); if (name === 'light') fs.writeFileSync(path.join(OUT, '00-window-tall.png'), (await wc.capturePage()).toPNG()); await d.close();
    }
    /* the new tab's background: photos of the curation, and a drawn one */
    await d.go(base);
    for (const [name, file, tone] of [['light', '052', 'light'], ['dark', '041', 'dark'], ['light-busy', '011', 'light'], ['aurora', null, 'light']]) {
      await js(file ? `settings.curation = [{ file: '${file}.webp', tone: '${tone}', author: '', link: '' }]; settings.wallpaper = 'curation'; applyWallpaper(); 0` : "settings.wallpaper = 'aurora'; applyWallpaper(); 0");
      await d.create(`document.getElementById('${name === 'dark' ? 'long' : 'web'}')`); await d.pick('style', 'wall'); check(`wall ${name}: its picture`, await js(`quote.wall.then((x) => x.image.src.includes('${file || 'aurora-light'}'))`)); await both(`wall-${name}`);
      if (name === 'light') { await d.pick('format', 'square'); fs.writeFileSync(path.join(OUT, '00-window-square.png'), (await wc.capturePage()).toPNG()); } await d.close();
    }
    /* neutral, the fonts of the computer and one that isn't in the cache */
    await d.create("document.getElementById('system')"); check('it opens as it was left', await js("$('#quote-style .on').dataset.style + $('#quote-format .on').dataset.format") === 'walltall');
    await d.pick('style', 'neutral'); await both('neutral-light'); const sys = await d.look(); check('a font of the computer, bold and italic as in the page', /italic 700 .*Courier New/.test(sys.font) && !sys.faces, sys.font);
    await d.pick('tone', 'dark'); await both('neutral-dark'); fs.writeFileSync(path.join(OUT, '00-window-neutral.png'), (await wc.capturePage()).toPNG());
    /* the keyboard, and what a screen reader is told */
    await js("$('#quote-style [data-style=site]').focus(); window.__sfxLog = []; 0"); d.key('Space'); await sleep(250);
    wc.debugger.attach('1.3'); const { nodes } = await wc.debugger.sendCommand('Accessibility.getFullAXTree'); wc.debugger.detach();
    const told = nodes.filter((n) => n.role?.value === 'button' && ['Site color', 'New tab background', 'Neutral', 'Square', 'Vertical'].includes(n.name?.value)).map((n) => `${n.name.value} ${n.properties.find((p) => p.name === 'pressed')?.value.value}`);
    check('Space on a style: chosen, told and heard, with the keyboard still on it', await js("$('#quote-style .on').dataset.style === 'site' && document.activeElement.dataset.style === 'site' && window.__sfxLog.length > 0") && told.join() === 'Site color true,New tab background false,Neutral false,Square false,Vertical true', told);
    await js("$('#quote-format [data-format=square]').focus(); 0"); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); wc.sendInputEvent({ type: 'char', keyCode: '\r' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' }); await sleep(250); check('Enter on a format', await js("quoteCanvas.height === 1080 && $('#quote-sheet').classList.contains('show')")); await d.close();
    asked.length = 0; await d.create("document.getElementById('gone')"); check('a font the cache doesn’t have isn’t asked for: the card opens without a word', await js("quote.faces.length === 0 && $('#toast').textContent === ''") && !asked.length, asked); await d.close();
    await d.create("document.getElementById('bold')"); const bold = await d.look(); check('a click on a word in bold: the font of most of the passage', /^normal 400/.test(bold.font), bold.font); await d.close();
    await d.create("document.getElementById('narrow')"); await d.pick('style', 'neutral'); const narrow = await d.look(), widths = await js("(() => { const cx = document.createElement('canvas').getContext('2d'), { font, text } = quote.card.lines[0]; return [font, font.replace(' condensed ', ' ')].map((f) => { cx.font = f; return Math.round(cx.measureText(text).width); }); })()"); await d.save('narrow');
    check('narrow letters stay narrow, inside the card', narrow.faces === 1 && / condensed /.test(narrow.font) && widths[0] < widths[1] * .92 && good(narrow, 'square'), [narrow, widths]); await d.pick('style', 'site'); await d.close();
    /* a private window */
    const p = driver(await openPrivate(w)); await sleep(1200); await p.go(base); await p.create("document.getElementById('web')"); const l = await p.look();
    check('a private window has the font of its page too', l.faces === 1, l.font); await p.pick('style', 'wall'); await p.pick('format', 'tall');
    check('   and doesn’t keep what is chosen there', await p.js("quoteCanvas.height === 1920 && JSON.parse(localStorage.getItem(profileKey('settings'))).quoteCard.style + settings.quoteCard.style") === 'sitesite'); await p.close();
    /* a small window */
    w.unmaximize(); w.setSize(900, 560); await sleep(700); await d.create("document.getElementById('long')"); await d.pick('style', 'neutral'); await d.pick('format', 'tall');
    check('a small window still shows the whole card and its buttons', await js("[quoteCanvas, $('#quote-style'), $('#quote-foot'), $('#quote-title')].every((e) => { const r = e.getBoundingClientRect(), s = $('#quote-sheet').getBoundingClientRect(); return r.width > 0 && r.top >= s.top && r.bottom <= s.bottom && r.left >= s.left && r.right <= s.right; }) && Math.abs(quoteCanvas.offsetWidth / quoteCanvas.offsetHeight - 1080 / 1920) < .02"));
    fs.writeFileSync(path.join(OUT, '00-window-small.png'), (await wc.capturePage()).toPNG()); await js("i18n.choice = 'pt-BR'; 0"); await d.close(); w.maximize(); await sleep(500);
    /* real sites */
    for (const site of SITES) {
      const name = new URL(site).hostname.replace(/^www\./, '');
      try {
        await d.go(site, 9000); const took = await d.create("[...document.querySelectorAll('main p, article p, #content p, p')].find((e) => e.checkVisibility() && e.offsetHeight > 20 && e.innerText.trim().length > 90 && e.innerText.trim().length < 400)"); await d.pick('style', 'site');
        for (const format of ['square', 'tall']) { await d.pick('format', format); const got = await d.look(); check(`${name}, ${format}`, good(got, format), [got, await js('quote.words.font?.family + " " + quote.color'), `${took} ms`]); } await d.pick('format', 'square'); await d.save(`real-${name}`); await d.close();
      } catch (e) { check(name, false, String(e)); await d.close().catch(() => {}); }
    }
    check('no errors', await js("window.__errors === ''"), await js('window.__errors'));
  } catch (e) { failed++; console.log('R FAIL', e?.stack || e); }
  console.log(failed ? `R ${failed} FAILED` : 'R ALL OK');
  app.exit(failed ? 1 : 0);
});
