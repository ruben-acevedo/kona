// The dictionary card (like Kindle's) on a right click on selected words, against the real Wiktionary and Wikipedia.
// Then its font page ("Identify font"), against local pages only.
// Needs internet. Screenshots: tests/output-windows/dict-card/ of the copied app (%LOCALAPPDATA%\Kona-dev\app-test).  KONA_ONLY=font skips the dictionary part.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http'); const { spawn } = require('child_process');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-dict-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, session, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'dict-card'); fs.mkdirSync(OUT, { recursive: true });
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Dictionary test</title>
<style>body{font:18px sans-serif;margin:260px 40px 40px}</style></head><body>
<p>The <span id="w1">serendipity</span> of finding <span id="w2">Mauna Kea</span> on a <span id="w3">qwzxkv</span> map.
This is <span id="long">a whole sentence that is too long</span> to look up. <a id="lk" href="/x">link</a></p>
<p>Uma <span id="pt">cadeira</span> e uma <span id="es">ventana</span>.</p></body></html>`;
/* ── Font page ── */
const INTER = fs.readFileSync(path.join(__dirname, '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'));
/** Windows' Verdana with another family name inside the file ('' = empty names, null = no names at all). */
function renamed(name) {
  const src = fs.readFileSync(path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'verdana.ttf'));
  const text = Buffer.from(name || '', 'utf16le').swap16();
  const ids = name === null ? [] : [1, 4, 6];
  const table = Buffer.alloc(6 + ids.length * 12);
  table.writeUInt16BE(ids.length, 2); table.writeUInt16BE(table.length, 4);
  ids.forEach((id, i) => [3, 1, 0x409, id, text.length, 0].forEach((v, k) => table.writeUInt16BE(v, 6 + i * 12 + k * 2)));
  const out = Buffer.concat([src, Buffer.alloc((4 - (src.length % 4)) % 4), table, text, Buffer.alloc(4)]);
  for (let i = 0, at = 12; i < src.readUInt16BE(4); i++, at += 16) {
    if (src.toString('latin1', at, at + 4) !== 'name') continue;
    out.writeUInt32BE(out.length - 4 - text.length - table.length, at + 8); out.writeUInt32BE(table.length + text.length, at + 12);
  }
  return out;
}
const LONG = `<img src=x onerror="window.__errors+='xss'">\u202e Extraordinarily Condensed Devanagari ${'Very Long '.repeat(30)}`;
const FACES = { brand: INTER, empty: () => renamed(''), none: () => renamed(null), long: () => renamed(LONG) };
const FONTS = `<!doctype html><html><head><meta charset="utf-8"><title>Fonts</title><link rel="stylesheet" href="/sheet.css"><style>
${Object.keys(FACES).map((f) => `@font-face{font-family:"Site ${f}";src:url(/font-${f});font-weight:100 900}`).join('')}
body{margin:150px 60px 1500px;font:16px Arial} p{margin:0 0 26px} #cover{position:relative;width:max-content} #cover i{position:absolute;inset:0}
</style></head><body>
<p><span id="sys" style="font:600 20px NotAFont,Georgia">Missing family falls back here</span></p>
<p><span id="web" style="font:650 18.25px 'Site brand',serif">Web font text with another name</span></p>
<p id="mix" style="font:17px Arial"><span>Hello hello 日本 🙂 </span><b id="bold" style="font:700 17px Verdana">bold words</b> tail</p>
<p id="host"></p>
<p><a id="link" href="/other" style="font:300 15px 'Segoe UI'">A link with several words inside</a></p>
<p><span id="empty" style="font:16px Missing,'Site empty'">Font file with empty names</span></p>
<p><span id="none" style="font:16px Missing,'Site none'">Font file without any name</span></p>
<p><span id="long" style="font:16px 'Site long'">Font file with an endless name</span></p>
<p id="cover" style="font:900 16px Tahoma"><span id="covered">Text under a transparent layer</span></p>
<p><span id="lines" style="font:500 16px Georgia;line-height:70px">First line of two<br>second line of two</span></p>
<p><input id="field" value="Text inside a field" style="width:260px"></p>
<script>document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<p>Other words <span id="sh" style="font:700 19px Tahoma">text in a shadow tree</span></p>';</script>
</body></html>`;
/* Text in iframes: every line of /text has its own font, so a point read a few pixels away tells another one. */
const LINES = { l1: ['600 20px Georgia', 'Georgia', 'Semibold 600', '20 px'], l2: ['700 17px Verdana', 'Verdana', 'Bold 700', '17 px'], l3: ['900 16px Tahoma', 'Tahoma', 'Black 900', '16 px'],
  l4: ['15px Courier New', 'Courier New', 'Regular 400', '15 px'], l5: ["650 18.25px 'Site brand'", 'Inter', '650', '18.3 px'], l6: ['500 14px Arial', 'Arial', 'Medium 500', '14 px'] };
const TEXT = `<!doctype html><html><head><meta charset="utf-8"><style>@font-face{font-family:"Site brand";src:url(/font-brand);font-weight:100 900} body{margin:6px 0 400px 10px} p{margin:0;line-height:24px;white-space:nowrap}</style></head><body>
${Object.entries(LINES).map(([id, [font]]) => `<p><span id="${id}" style="font:${font};line-height:24px">Words of line ${id} in here</span></p>`).join('')}</body></html>`;
const NEST = (src) => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:8px 12px 300px;font:700 13px Impact} iframe{border:4px solid #888;padding:3px 9px;width:420px;height:130px}</style></head><body>
<p id="own" style="margin:0 0 10px">Own words of the frame around</p><iframe name="in" src="${src}"></iframe></body></html>`;
const FRAMES = (here, other) => `<!doctype html><html><head><meta charset="utf-8"><title>Frames</title><style>
body{margin:300px 40px 900px;font:italic 400 16px 'Times New Roman'} iframe{display:block;width:520px;height:170px;border:7px solid #555;padding:13px 5px 3px 21px;margin:0 0 30px;box-sizing:content-box}</style></head><body>
<p id="own">Words of the page itself</p>
<iframe name="cross" src="${other}text"></iframe><iframe name="same" src="${here}text"></iframe>
<iframe name="blank"></iframe><iframe name="bare" sandbox src="${other}text"></iframe>
<div id="host"></div>
<iframe name="turned" src="${other}text" style="transform:rotate(180deg) scale(.8)"></iframe>
<iframe name="zoomed" src="${other}text" style="zoom:1.25"></iframe>
<iframe name="sameInCross" src="${other}nest?${other}text"></iframe><iframe name="crossInSame" src="${here}nest?${other}text"></iframe>
<iframe name="backInCross" src="${other}nest?${here}text"></iframe>
<script>document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<iframe name="shadow" src="${other}text" style="border:9px solid;padding:11px;width:500px;height:160px"></iframe><p>';
const d = document.querySelector('[name=blank]').contentDocument; d.open(); d.write(${JSON.stringify(TEXT).replace(/<\//g, '<\\/')}); d.close();</script></body></html>`;
/** Windows' live region notices from this process, as a screen reader gets them: { said, stop }. */
async function listen() {
  const file = path.join(os.tmpdir(), `kona-dict-${process.pid}.ps1`);
  fs.writeFileSync(file, `Add-Type -ReferencedAssemblies System.Windows.Forms,Accessibility -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Windows.Forms; using Accessibility;
public static class Ears {
  delegate void Hook(IntPtr h, uint e, IntPtr w, int o, int c, uint t, uint ms); static Hook keep;
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint a, uint b, IntPtr m, Hook p, uint pid, uint tid, uint f);
  [DllImport("oleacc.dll")] static extern int AccessibleObjectFromEvent(IntPtr w, int o, int c, out IAccessible a, [MarshalAs(UnmanagedType.Struct)] out object child);
  static string Text(IAccessible a, int deep) {
    string s = ""; try { s = a.get_accName(0) + " "; } catch {}
    try { for (int i = 1; deep < 5 && i <= a.accChildCount; i++) { var k = a.get_accChild(i) as IAccessible; if (k != null) s += Text(k, deep + 1); } } catch {}
    return s;
  }
  public static void Run(uint pid) {
    keep = (h, e, w, o, c, t, ms) => { IAccessible a; object ch; if (AccessibleObjectFromEvent(w, o, c, out a, out ch) == 0 && a != null) Console.WriteLine("LIVE " + Text(a, 0).Replace("\\n", " ")); };
    SetWinEventHook(0x8019, 0x8019, IntPtr.Zero, keep, pid, 0, 0); Console.WriteLine("READY"); Application.Run();
  }
}
'@
[Ears]::Run(${process.pid})`);
  const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file]);
  let out = ''; ps.stdout.on('data', (b) => { out += b; });
  for (let i = 0; i < 150 && !/READY/.test(out); i++) await sleep(100);
  return { get said() { return out.split(/\r?\n/).filter((l) => l.startsWith('LIVE')); }, stop() { ps.kill(); fs.rmSync(file, { force: true }); } };
}
let hits = 0;
const server = http.createServer((req, res) => {
  hits++;
  const face = FACES[req.url.slice(6)];
  res.setHeader('Cache-Control', 'no-store'); // anything the reading asked for again would reach the server
  if (req.url === '/sheet.css') { res.writeHead(200, { 'Content-Type': 'text/css' }); res.end('#sys { color: #222; }'); return; }
  if (req.url.startsWith('/font-') && face) { res.writeHead(200, { 'Content-Type': 'font/ttf' }); res.end(typeof face === 'function' ? face() : face); return; }
  res.writeHead(200, { 'Content-Type': 'text/html' }); 
  const port = server.address().port, sites = [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`];
  res.end(req.url === '/fonts' ? FONTS : req.url === '/text' ? TEXT : req.url.startsWith('/nest?') ? NEST(req.url.slice(6)) : req.url === '/frames' ? FRAMES(...sites) : PAGE);
});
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
    if (process.env.KONA_ONLY !== 'font') {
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
    }
    await js('settings.smartAnswers = true; 0');

    /* ───────────── Font page ───────────── */
    const win = BrowserWindow.getAllWindows()[0];
    const open = async (url) => {
      await js(`navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(1500);
      guest = webContents.fromId(await js('active().wv.getWebContentsId()'));
      await guest.executeJavaScript('document.fonts.ready.then(() => 0)');
      // every connection to the page, and every command, seen from outside
      const d = guest.debugger, real = { attach: d.attach, detach: d.detach, sendCommand: d.sendCommand };
      spy = { attach: 0, detach: 0, commands: 0, delay: 0 };
      const mine = spy; spy.real = (m, p) => real.sendCommand.call(d, m, p);
      d.attach = (...x) => { mine.attach++; return real.attach.apply(d, x); };
      d.detach = (...x) => { mine.detach++; return real.detach.apply(d, x); };
      d.sendCommand = async (...x) => { mine.commands++; if (mine.delay) await sleep(mine.delay); return real.sendCommand.apply(d, x); };
    };
    let spy;
    const mouse = (w, x, y, button = 'left') => { for (const type of ['mouseDown', 'mouseUp']) w.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button, clickCount: 1 }); };
    const key = async (keyCode) => { wc.sendInputEvent({ type: 'keyDown', keyCode }); wc.sendInputEvent({ type: 'keyUp', keyCode }); await sleep(60); };
    /** Where the element's first text is, in the page's CSS pixels; `pick` selects an element's contents first. */
    const FIND = `const find = (s) => document.querySelector(s) || document.querySelector('#host').shadowRoot.querySelector(s);
      const textAt = (el) => { const t = document.createTreeWalker(el, 4).nextNode(); const r = document.createRange(); r.selectNodeContents(t); const b = r.getClientRects()[0]; return { x: b.x + Math.min(b.width / 2, 60), y: b.y + b.height / 2 }; };`;
    const rightClick = async (sel, { pick = sel, dx = 0, dy = 0 } = {}) => {
      const p = await guest.executeJavaScript(`(() => { ${FIND} if (${JSON.stringify(pick)}) { const r = getSelection(); r.removeAllRanges(); const t = find(${JSON.stringify(pick)}); r.setBaseAndExtent(t, 0, t, t.childNodes.length); } return textAt(find(${JSON.stringify(sel)})); })()`);
      const zoom = guest.getZoomFactor();
      mouse(guest, (p.x + dx) * zoom, (p.y + dy) * zoom, 'right'); await sleep(450);
    };
    const labels = () => js(`ctx.open ? ctx.items.map((i) => i.label || '|') : []`);
    const menuBox = () => js(`(() => { const r = menuEl.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })()`);
    const cardBox = () => js(`(() => { const r = dictEl.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })()`);
    const shown = () => js(`dictEl.classList.contains('show') ? [...dictEl.querySelectorAll('dd, .cf-fail')].map((x) => x.textContent) : []`);
    const FAIL = 'Couldn’t identify this font';
    /** Chooses the item with the mouse, and what the font page then shows. */
    const choose = async (wait = 4500) => {
      const p = await js(`(() => { const el = [...menuEl.querySelectorAll('.ctx-item')].find((x) => x.textContent.trim() === tl('Identify font')); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + 40, y: r.y + r.height / 2 }; })()`);
      if (!p) return ['no item', ...(await labels())];
      wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x), y: Math.round(p.y) }); await sleep(60);
      mouse(wc, p.x, p.y);
      let got = []; for (let t = 0; t < wait && !got.length; t += 50) { await sleep(50); got = await shown(); }
      return got;
    };
    const fontOf = async (sel, opts) => { await rightClick(sel, opts); const got = await choose(); await esc(); return got; };
    const is = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
    const tidy = () => !guest.debugger.isAttached() && spy.attach === spy.detach;
    const shot = async (name) => { await sleep(350); fs.writeFileSync(path.join(OUT, `${name}.png`), (await wc.capturePage()).toPNG()); };

    await open(`${base}fonts`);
    // the item
    await rightClick('#sys');
    const items = await labels();
    check('“Identify font” comes right below the search item', /^Search .* for/.test(items[items.indexOf('Identify font') - 1]), items);
    check('opening the menu reads nothing', spy.attach === 0 && spy.commands === 0, spy);
    const before = await menuBox();
    await js('window.__sfxLog = []; settings.sounds = true; 0');
    is('a missing family shows its substitute', await choose(), ['Georgia', 'Semibold 600', '20 px']);
    await sleep(200);
    const heard = await js('settings.sounds = false; window.__sfxLog');
    check('the item ticks on hover and plays select when chosen', heard.includes('tick') && heard.includes('select') && !heard.includes('close'), heard);
    check('the menu stays open, in the same place', (await js('ctx.open')) && `${await menuBox()}` === `${before}`, [before, await menuBox()]);
    check('and keeps the keyboard, also after a click on the card', await (async () => { const b = await cardBox(); mouse(wc, b[0] + 20, b[1] + 20); await sleep(150); return js('document.activeElement === menuEl && ctx.open'); })());
    check('the page is disconnected after the reading', spy.attach === 1 && tidy(), spy);
    await esc(); check('Esc closes the menu and the font page', !(await js('ctx.open')) && !(await shown()).length);

    // the event Windows gives screen readers when there is something to say
    app.setAccessibilitySupportEnabled(true); await sleep(1500);
    const ears = await listen();
    await rightClick('#sys'); await choose(); await sleep(900); await esc(); await sleep(500);
    await rightClick('#sys'); await choose(); await sleep(900); await esc();
    ears.stop(); app.setAccessibilitySupportEnabled(false); await sleep(300);
    const told = ears.said.filter((x) => /Georgia.*Semibold 600.*20 px/.test(x));
    check('a screen reader is told the result, each time', told.length >= 2, ears.said);

    // keyboard, then the other items still close
    await rightClick('#web');
    for (let i = 0; i < 10 && (await js('ctx.items[ctx.sel]?.label')) !== 'Identify font'; i++) await key('Down');
    await key('Return'); await sleep(900);
    is('Enter, on a renamed web font with weight 650', await shown(), ['Inter', '650', '18.3 px']);
    check('Enter keeps the menu open', await js('ctx.open'));
    await js(`runItem(ctx.items.findIndex((i) => i.label === 'Copy')); 0`); await sleep(200);
    check('the other items still close it, card included', !(await js('ctx.open')) && !(await shown()).length);

    // which text
    is('a stretch with three fonts shows the one that draws the most', await fontOf('#mix'), ['Arial', 'Regular 400', '17 px']);
    is('in a selection with several stretches, the clicked one', await fontOf('#bold', { pick: '#mix' }), ['Verdana', 'Bold 700', '17 px']);
    is('text in shadow DOM', await fontOf('#sh'), ['Tahoma', 'Bold 700', '19 px']);
    is('shadow DOM inside a selection of the whole page', await fontOf('#sh', { pick: 'body' }), ['Tahoma', 'Bold 700', '19 px']);
    is('a selected link', await fontOf('#link'), ['Segoe UI Light', 'Light 300', '15 px']);
    await rightClick('#covered'); // the layer arrives with the menu open: over one already there, Chromium drops the selection
    await guest.executeJavaScript(`document.querySelector('#cover').append(document.createElement('i')); 0`);
    const covered = await choose(); await esc();
    is('text under a transparent layer', covered, ['Tahoma', 'Black 900', '16 px']);
    is('a click in the gap between two lines', await fontOf('#lines', { dy: 33 }), ['Georgia', 'Medium 500', '16 px']);
    // names
    is('a font file with empty names shows the site’s name', (await fontOf('#empty'))[0], 'Site empty');
    is('a font file with no names shows the site’s name', (await fontOf('#none'))[0], 'Site none');
    await rightClick('#long'); const long = (await choose())[0] || '';
    const fit = await js(`(() => { const d = dictEl.querySelector('dd'); return d && { lines: Math.round(d.offsetHeight / parseFloat(getComputedStyle(d).lineHeight) || d.offsetHeight / 17), cut: d.scrollWidth > d.clientWidth || dictEl.scrollHeight > dictEl.clientHeight, img: !!dictEl.querySelector('img') }; })()`);
    check('a long name shows whole, in lines, escaped and with a limit', long.startsWith('<img src=x') && [...long].length <= 100 && !/\u202e/.test(long) && fit.lines > 1 && !fit.cut && !fit.img, { long, fit });
    await shot('font-long'); await esc();

    // where there is no font to tell
    await rightClick('#field', { pick: null }).catch(() => {});
    const box = await guest.executeJavaScript(`(() => { getSelection().removeAllRanges(); const f = document.querySelector('#field'); f.focus(); f.select(); const b = f.getBoundingClientRect(); return { x: b.x + 40, y: b.y + 8 }; })()`);
    await esc(); mouse(guest, box.x, box.y, 'right'); await sleep(450);
    check('no item in an editable field', (await labels()).includes('Paste') && !(await labels()).includes('Identify font')); await esc();
    await guest.executeJavaScript('document.activeElement.blur(); getSelection().removeAllRanges(); 0');
    mouse(guest, 500, 60, 'right'); await sleep(450);
    check('no item without a selection', (await labels()).includes('Reload') && !(await labels()).includes('Identify font')); await esc();

    // zoom, scroll, a page that replaces DOM functions
    guest.setZoomFactor(1.5); await sleep(400);
    await guest.executeJavaScript('scrollTo(0, 140); 0'); await sleep(200);
    is('150% zoom on a scrolled page keeps the site’s size', await fontOf('#web'), ['Inter', '650', '18.3 px']);
    is('and the clicked stretch', await fontOf('#bold', { pick: 'body' }), ['Verdana', 'Bold 700', '17 px']);
    guest.setZoomFactor(1); await sleep(300);
    await guest.executeJavaScript(`scrollTo(0, 0); document.elementFromPoint = () => null; Document.prototype.elementFromPoint = Document.prototype.createTreeWalker = () => { throw new Error('no'); }; 0`);
    await guest.executeJavaScript(`(() => { getSelection().selectAllChildren(document.querySelector('#sys')); })()`);
    const sysAt = await guest.executeJavaScript(`(() => { const b = document.querySelector('#sys').getBoundingClientRect(); return { x: b.x + 60, y: b.y + b.height / 2 }; })()`);
    mouse(guest, sysAt.x, sysAt.y, 'right'); await sleep(450);
    is('a page that replaces DOM functions changes nothing', await choose(), ['Georgia', 'Semibold 600', '20 px']); await esc();
    await open(`${base}fonts`);

    // iframes. Simulated input doesn't reach one in another process: the protocol's does.
    const PLACE = `const el = document.querySelector('[name=' + name + ']') || document.querySelector('#host').shadowRoot.querySelector('[name=' + name + ']');`;
    const frameOf = (names) => names.reduce((f, name) => f.frames.find((c) => c.name === name), guest.mainFrame);
    /** A point of an iframe's document in its parent's pixels, worked out apart from the app's way. */
    const outOf = (names, p) => frameOf(names.slice(0, -1)).executeJavaScript(`((name, p) => { ${PLACE} const b = el.getBoundingClientRect(), s = getComputedStyle(el), k = b.width / el.offsetWidth;
      const x = (el.clientLeft + parseFloat(s.paddingLeft) + p.x) * k, y = (el.clientTop + parseFloat(s.paddingTop) + p.y) * k; return name === 'turned' ? { x: b.right - x, y: b.bottom - y } : { x: b.left + x, y: b.top + y }; })(${JSON.stringify(names.at(-1))}, ${JSON.stringify(p)})`);
    const press = async (p, button, clickCount = 1) => { // at a point in the page's pixels, as the protocol wants it
      const lone = !guest.debugger.isAttached();
      if (lone) guest.debugger.attach('1.3');
      for (const type of ['mousePressed', 'mouseReleased']) await Promise.race([spy.real('Input.dispatchMouseEvent', { type, x: Math.round(p.x), y: Math.round(p.y), button, clickCount }), sleep(1500)]);
      if (lone) guest.debugger.detach();
      await sleep(button === 'right' ? 450 : 80);
    };
    const reveal = (name) => guest.executeJavaScript(`(() => { const name = ${JSON.stringify(name)}; ${PLACE} el.scrollIntoView({ block: 'center' }); })()`);
    /** Selects everything in the iframe (and, as a trap, in the frames around it), then right clicks on a line. Returns the point in the page. */
    const clickIn = async (names, line) => {
      await reveal(names[0]);
      for (let i = 0; i <= names.length; i++) await frameOf(names.slice(0, i)).executeJavaScript('getSelection().selectAllChildren(document.body); 0');
      await sleep(250);
      let p = await frameOf(names).executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(line)}).getBoundingClientRect(); return { x: b.x + 50, y: b.y + b.height / 2 }; })()`);
      for (let i = names.length; i > 0; i--) p = await outOf(names.slice(0, i), p);
      await press(p, 'right');
      return p;
    };
    const inFrame = async (name, names, line, want = LINES[line.slice(1)].slice(1)) => {
      await clickIn(names, line); const reached = (await labels()).includes('Identify font'), got = await choose(); await esc();
      check(name, reached && JSON.stringify(got) === JSON.stringify(want) && tidy(), got);
    };
    const openFrames = async () => { await open(`${base}frames`); await sleep(1500); };
    await openFrames();
    const pid = (...names) => frameOf(names).processId, home = pid();
    check('the frames run where the test needs them', pid('cross') !== home && pid('same') === home && pid('sameInCross', 'in') === pid('sameInCross') && pid('sameInCross') !== home && pid('crossInSame') === home && pid('crossInSame', 'in') !== home && pid('backInCross', 'in') === home);
    for (const line of Object.keys(LINES)) await inFrame(`iframe of another site, ${line}`, ['cross'], `#${line}`);
    await inFrame('iframe of the same site', ['same'], '#l2');
    await inFrame('iframe written by the page', ['blank'], '#l3');
    await inFrame('iframe inside shadow DOM', ['shadow'], '#l3');
    await inFrame('iframe upside down at 80%', ['turned'], '#l2');
    await inFrame('iframe with CSS zoom', ['zoomed'], '#l4');
    await inFrame('same site inside another site', ['sameInCross', 'in'], '#l2');
    await inFrame('another site inside the same site', ['crossInSame', 'in'], '#l3');
    await inFrame('the page’s site inside another site', ['backInCross', 'in'], '#l4');
    await inFrame('the text around an inner iframe', ['sameInCross'], '#own', ['Impact', 'Bold 700', '13 px']);
    // a sandbox without scripts: the line is selected by a triple click, at the place it has in the same document elsewhere
    const line3 = await frameOf(['cross']).executeJavaScript(`(() => { const b = document.querySelector('#l3').getBoundingClientRect(); return { x: b.x + 50, y: b.y + b.height / 2 }; })()`);
    await reveal('bare'); await sleep(250);
    const barePoint = await outOf(['bare'], line3);
    for (const n of [1, 2, 3]) await press(barePoint, 'left', n);
    await press(barePoint, 'right');
    is('sandboxed iframe, without scripts', await choose(), LINES.l3.slice(1)); await esc();
    // the menu's own place
    const spot = await clickIn(['cross'], '#l2'), corner = await js(`(() => { const r = active().wv.getBoundingClientRect(); return [r.left, r.top]; })()`), drawn = await menuBox();
    check('the menu opens at a click inside an iframe', Math.abs(drawn[0] - corner[0] - spot.x) <= 2 && Math.min(Math.abs(drawn[1] - corner[1] - spot.y), Math.abs(drawn[3] - corner[1] - spot.y)) <= 2, { spot, corner, drawn });
    await choose(); await shot('font-iframe'); await esc();
    // scrolled inside and outside, then 150%
    await frameOf(['cross']).executeJavaScript('scrollTo(6, 60); 0');
    await frameOf(['sameInCross']).executeJavaScript('scrollTo(0, 25); 0'); await frameOf(['sameInCross', 'in']).executeJavaScript('scrollTo(0, 40); 0');
    await reveal('sameInCross'); await sleep(200);
    const rolled = [await guest.executeJavaScript('scrollY'), await frameOf(['cross']).executeJavaScript('scrollY'), await frameOf(['sameInCross', 'in']).executeJavaScript('scrollY')];
    check('page and iframes are scrolled', rolled.every((v) => v > 0), rolled);
    for (const zoom of [1, 1.5]) {
      guest.setZoomFactor(zoom); await sleep(600);
      await inFrame(`scrolled, at ${zoom * 100}%`, ['cross'], '#l5');
      await inFrame(`nested and scrolled, at ${zoom * 100}%`, ['sameInCross', 'in'], '#l4');
      await inFrame(`nested the other way, at ${zoom * 100}%`, ['crossInSame', 'in'], '#l2');
      await inFrame(`same site, at ${zoom * 100}%`, ['same'], '#l3');
      await inFrame(`turned, at ${zoom * 100}%`, ['turned'], '#l3');
      await inFrame(`CSS zoom, at ${zoom * 100}%`, ['zoomed'], '#l2');
    }
    guest.setZoomFactor(1); await openFrames();
    // DevTools
    guest.openDevTools({ mode: 'detach', activate: false }); await sleep(2500);
    await inFrame('iframe of another site with the DevTools open', ['cross'], '#l5');
    await inFrame('nested iframe with the DevTools open', ['backInCross', 'in'], '#l3');
    check('which stay open', guest.isDevToolsOpened() && tidy());
    guest.closeDevTools(); await sleep(500);
    // a connection that was already there stays, without ours to the iframe
    guest.debugger.attach('1.3'); const left = []; guest.debugger.on('message', (_e, m, p) => { if (/^Target\./.test(m)) left.push(m); });
    const attached = spy.attach; await clickIn(['cross'], '#l2');
    is('works through a connection already there', await choose(), LINES.l2.slice(1)); await sleep(200);
    check('which stays, without the iframe’s', guest.debugger.isAttached() && spy.attach === attached && left.filter((m) => m === 'Target.attachedToTarget').length === left.filter((m) => m === 'Target.detachedFromTarget').length, left);
    guest.debugger.detach(); await esc();
    // never another text: something over the iframe, another iframe in its place, the iframe gone
    await clickIn(['cross'], '#l1');
    await guest.executeJavaScript(`(() => { const i = document.createElement('i'); i.id = 'over'; i.style = 'position:fixed;inset:0'; document.body.append(i); })()`);
    is('a layer of the page over the iframe: no font, not the page’s', await choose(), [FAIL]); await esc();
    await guest.executeJavaScript(`document.querySelector('#over').remove(); 0`);
    await clickIn(['cross'], '#l1');
    await guest.executeJavaScript(`(() => { const [a, b] = ['cross', 'crossInSame'].map((n) => document.querySelector('[name=' + n + ']')), r = a.getBoundingClientRect(); b.style = 'position:fixed;margin:0;left:' + r.left + 'px;top:' + r.top + 'px'; })()`);
    is('another iframe in its place: no font', await choose(), [FAIL]); await esc();
    await openFrames(); await clickIn(['cross'], '#l1');
    await guest.executeJavaScript(`document.querySelector('[name=cross]').remove(); 0`);
    is('an iframe removed with the menu open shows the failure', await choose(), [FAIL]); check('and disconnects', tidy()); await esc();
    // its border belongs to the page, whose selected text is the one asked about
    await openFrames(); await guest.executeJavaScript(`getSelection().selectAllChildren(document.body); 0`);
    const border = await guest.executeJavaScript(`(() => { const b = document.querySelector('[name=cross]').getBoundingClientRect(); return { x: b.x + 60, y: b.y + 3 }; })()`);
    await press(border, 'right'); is('a click on the border of an iframe answers for the page’s text', await choose(), ['Times New Roman', 'Regular 400', '16 px']); await esc();
    // a reading takes some 17 steps, 100 ms each here: without the removal it answers in time
    await clickIn(['backInCross', 'in'], '#l1'); spy.delay = 100;
    is('a slow reading still answers', await choose(), LINES.l1.slice(1)); spy.delay = 0; await esc();
    for (const [wait, names] of [[250, ['cross']], [600, ['cross']], [1000, ['cross']], [500, ['same']], [1400, ['backInCross', 'in']]]) {
      await openFrames(); await clickIn(names, '#l1'); spy.delay = 100;
      const got = choose(6000); while (!guest.debugger.isAttached()) await sleep(10); await sleep(wait); const busyThen = guest.debugger.isAttached() && !(await shown()).length, done = spy.commands;
      await guest.executeJavaScript(`document.querySelector('[name=${names[0]}]').remove(); 0`);
      is(`an iframe removed halfway (${names.join(' > ')}, after ${done} commands) shows the failure`, [busyThen, ...(await got)], [true, FAIL]);
      spy.delay = 0; await sleep(300); check('and disconnects', tidy(), { ...spy, real: 0 }); if (wait === 250) await shot('font-fail'); await esc();
    }
    // an iframe that never answers
    await openFrames(); await clickIn(['cross'], '#l1');
    frameOf(['cross']).executeJavaScript('setTimeout(() => { const t = Date.now(); while (Date.now() - t < 6000); }, 50); 0'); await sleep(200);
    is('a frozen iframe shows the failure', await choose(5500), [FAIL]); check('and disconnects', tidy()); await esc(); await sleep(4500);
    await openFrames(); await sleep(500); hits = 0; await inFrame('iframe, counting requests', ['cross'], '#l5'); check('without any request', !hits, hits);
    await open(`${base}fonts`);

    // DevTools
    guest.openDevTools({ mode: 'detach', activate: false }); await sleep(2500);
    is('works with the DevTools open', await fontOf('#web'), ['Inter', '650', '18.3 px']);
    check('which stay open', guest.isDevToolsOpened() && tidy(), spy);
    guest.closeDevTools(); await sleep(500);

    // late answers
    await rightClick('#sys'); spy.delay = 150; let asked = spy.commands; const soon = choose(300); await soon; await esc(); await sleep(2000);
    check('an answer after the menu closed is dropped', spy.commands > asked && !(await shown()).length && !(await js('ctx.open')) && tidy(), spy);
    await rightClick('#sys'); asked = spy.commands; await choose(300);
    await rightClick('#web'); await sleep(2200);
    check('an answer after another right click is dropped', spy.commands > asked && (await js('ctx.open')) && !(await shown()).length && tidy(), await shown());
    spy.delay = 0; is('and the new menu still answers for its own text', await choose(), ['Inter', '650', '18.3 px']); await esc();
    // errors halfway
    await rightClick('#sys'); spy.delay = 250; const away = choose(6000); await sleep(700); await guest.executeJavaScript(`location.href = '/fonts?again'; 0`).catch(() => {});
    is('a page that navigates halfway shows the failure', await away, [FAIL]); spy.delay = 0;
    check('and disconnects', tidy(), spy); await esc();
    await open(`${base}fonts`); await rightClick('#sys');
    guest.executeJavaScript('setTimeout(() => { const t = Date.now(); while (Date.now() - t < 6000); }, 50); 0'); await sleep(200);
    const t0 = Date.now(); const busy = await choose(5500);
    check('a frozen page shows the failure in about 3 s', busy[0] === FAIL && Date.now() - t0 < 4500, [busy, Date.now() - t0]);
    check('and disconnects', tidy(), spy); await esc(); await sleep(4000);

    // closing
    await rightClick('#sys'); await choose(); mouse(guest, 600, 40); await sleep(300);
    check('a click on the page closes both', !(await js('ctx.open')) && !(await shown()).length);
    await rightClick('#sys'); await choose();
    guest.sendInputEvent({ type: 'mouseWheel', x: 600, y: 300, deltaX: 0, deltaY: -120, canScroll: true }); await sleep(500);
    check('scrolling the page closes both', !(await js('ctx.open')) && !(await shown()).length, await guest.executeJavaScript('scrollY')); await esc();
    await guest.executeJavaScript('scrollTo(0, 0); 0');

    // with a definition already open (tabs: ticket 03)
    await open(base);
    await lookUp('#w1'); const def = await card(); const swap = await choose();
    check('with the definition open, the font page takes its place', /Wiktionary/.test(def) && swap.length === 3 && !/Wiktionary/.test(await card()), [def.slice(0, 40), swap]); await esc();

    // little room
    const calm = await js('window.__errors'); check('no page errors up to here', !calm, calm);
    win.unmaximize(); win.setMinimumSize(300, 200); await sleep(300);
    const inside = async () => { const c = await cardBox(), m = await menuBox(), [w, h] = await js('[innerWidth, innerHeight]'); return { ok: c[0] >= 0 && c[1] >= 0 && c[2] <= w && c[3] <= h && (c[0] >= m[2] || c[2] <= m[0]), c, m, window: [w, h] }; };
    win.setContentSize(760, 285); await sleep(700);
    await guest.executeJavaScript(`scrollTo(0, document.querySelector('#w1').getBoundingClientRect().top + scrollY - 50); 0`); await sleep(200);
    const tight = await lookUp('#w1');
    check('without room, the automatic definition stays away', !tight.text && (await js(`dict.cache.size`)) > 0, tight);
    const beside = await choose(); let at = await inside();
    check('but the font page opens beside the menu, in the window', beside.length === 3 && at.ok, at); await shot('font-beside'); await esc();
    await open(`${base}fonts`); win.setContentSize(760, 480); await sleep(700);
    await guest.executeJavaScript(`scrollTo(0, document.querySelector('#link').getBoundingClientRect().top + scrollY - 20); 0`); await sleep(200);
    await rightClick('#link'); await choose(); at = await inside();
    check('the same in the smallest window, on a link', at.ok, at); await esc();
    win.setContentSize(320, 220); await sleep(700);
    await guest.executeJavaScript(`scrollTo(0, document.querySelector('#long').getBoundingClientRect().top + scrollY - 20); 0`); await sleep(200);
    await rightClick('#long'); await choose(); at = await inside();
    check('and a card bigger than the room never leaves the window', (await shown()).length === 3 && at.c[0] >= 0 && at.c[1] >= 0 && at.c[2] <= at.window[0] && at.c[3] <= at.window[1], at); await esc();
    win.maximize(); await sleep(900);
    // Chromium's notice, not a failure: a window this small makes the bar's observers run again
    await js(`window.__errors = window.__errors.replaceAll('ResizeObserver loop completed with undelivered notifications. | ', ''); 0`);

    // glass, in both themes, over a page with something to see through
    await guest.executeJavaScript(`scrollTo(0, 0); document.body.style.background = 'repeating-linear-gradient(45deg, #e33 0 40px, #fff 40px 80px, #26c 80px 120px)'; 0`);
    for (const theme of ['light', 'dark']) {
      await js(`settings.theme = '${theme}'; applyTheme(true); 0`); await sleep(700);
      await rightClick('#sys'); await choose();
      const [menuGlass, cardGlass] = await js(`[menuEl, dictEl].map((el) => { const s = getComputedStyle(el); return [s.backgroundColor, s.backgroundImage, s.backdropFilter, s.boxShadow].join(' '); })`);
      check(`${theme}: the same glass as the menu`, menuGlass === cardGlass && /blur/.test(cardGlass) && (await js(`[...dictEl.querySelectorAll('*')].every((el) => getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)')`)), cardGlass.slice(0, 110));
      await shot(`font-${theme}`); await esc();
    }
    // languages: labels translated, weight names in English
    for (const [lang, want] of [['pt-BR', 'Fonte Georgia Peso Semibold 600 Tamanho 20 px'], ['es', 'Fuente Georgia Peso Semibold 600 Tamaño 20 px']]) {
      await js(`setLanguage('${lang}'); 0`); await sleep(400);
      await rightClick('#sys'); await choose();
      const said = await js(`[...dictEl.querySelectorAll('dt, dd')].map((x) => x.textContent).join(' ')`);
      check(`in ${lang}`, said === want, said); await shot(`font-${lang}`); await esc();
    }
    await js(`setLanguage('en'); 0`); await sleep(300);

    // private window, answers off: no request at all
    let sent = []; const count = (ses) => ses.webRequest.onSendHeaders((d) => sent.push(d.url));
    await js('settings.smartAnswers = false; 0');
    await open(`${base}fonts`); await sleep(1000);
    count(guest.session); count(session.defaultSession); hits = 0; sent = [];
    is('works with the address bar’s answers off', await fontOf('#sys'), ['Georgia', 'Semibold 600', '20 px']);
    check('without any request', !hits && !sent.length, sent);
    await js('settings.smartAnswers = true; 0');
    await js(`Promise.resolve(library.switchTo('private')).then(() => 0)`); await sleep(1500);
    await open(`${base}fonts`); await sleep(1000); count(guest.session); hits = 0; sent = [];
    is('works in a private window', [await js('library.isPrivate()'), ...(await fontOf('#web'))], [true, 'Inter', '650', '18.3 px']);
    check('without any request', !hits && !sent.length, sent);
    const err = await js("window.__errors || ''");
    check('no page errors', !err, err);
  } catch (e) { check('script', false, e.stack); }
  console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  app.exit(0);
});
