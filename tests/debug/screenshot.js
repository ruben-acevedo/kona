// "Take screenshot" with real keys and clicks, against local pages only: the image left in the clipboard, its size and its colors at known points.
// The text in the clipboard is put back at the end. Pictures of the layer: tests/output-windows/screenshot/ of the copied app (%LOCALAPPDATA%\Kona-dev\app-test).
// KONA_SCALE=1.25 runs at another display scale. KONA_QUICK=1 stops after the odd elements and the whole page. KONA_THUMB=1 runs the thumbnail's part, and only it.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-screenshot-${process.pid}`);
const { app, BrowserWindow, clipboard, ClipboardItem, dialog, nativeImage, screen, webContents } = require('electron');
if (process.env.KONA_SCALE) app.commandLine.appendSwitch('force-device-scale-factor', process.env.KONA_SCALE);
const LEFT = path.join(process.env.KONA_USER_DATA, 'Screenshot-drag'); fs.mkdirSync(path.join(LEFT, 'old'), { recursive: true }); fs.writeFileSync(path.join(LEFT, 'old', 'x.png'), 'left by a Kona that crashed');
require('../../main/main.js');
const openPrivate = require('../fixtures/private-window');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'screenshot'); fs.mkdirSync(OUT, { recursive: true });

// each block has an edge of its own color, so that a pixel too many or too few shows in the corners
const BLOCKS = (other) => `<!doctype html><html><head><meta charset="utf-8"><title>Blocks</title><style>
body{margin:0;background:#fff} body > *{position:absolute;box-sizing:border-box} .b{border:6px solid #000}
#hero{position:relative;height:100vh;background:#204060} #bar{position:fixed;top:0;left:0;right:0;height:30px;background:#0a0}
#small{left:101px;top:201px;width:121px;height:63px;background:#c81e1e} #tall{left:300px;top:calc(100vh + 240px);width:333px;height:3001px;background:linear-gradient(#ff0000 0 1000px,#00ff00 1000px 2000px,#0000ff 2000px)}
#scroller{left:660px;top:200px;width:200px;height:120px;overflow:auto} #inside{height:900px;background:#7f3fbf}
#card{left:101px;top:300px;width:151px;height:71px;background:#ff8800} #glass{left:90px;top:290px;width:180px;height:90px}
#host{left:300px;top:200px} iframe{left:300px;width:300px;height:120px;border:0}</style></head><body>
<div id="hero"></div><div id="bar"></div><div id="small" class="b"></div><div id="tall" class="b"></div><div id="scroller"><div id="inside"></div></div>
<div id="card" class="b"></div><div id="glass"></div><div id="host"></div>
<svg id="drawing" style="left:660px;top:340px" width="80" height="60"><rect width="80" height="60" fill="#123456"/><circle cx="40" cy="30" r="9" fill="#abcdef"/></svg>
<iframe id="cross" src="${other}inner" style="top:280px"></iframe><iframe id="same" src="/inner" style="top:410px"></iframe>
<script>document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<div id="deep" style="box-sizing:border-box;border:6px solid #000;width:131px;height:51px;background:#0a7d3c"></div>';</script></body></html>`;
const INNER = '<!doctype html><style>body{margin:0;height:900px;background:#eee}#in{position:absolute;left:21px;top:31px;box-sizing:border-box;width:101px;height:41px;border:6px solid #000;background:#d02090}</style><div id="in"></div>';
const BARE = '<!doctype html><title>Bare</title><style>body{height:300px}</style>'; // paints nothing: see-through in a capture
const LONG = '<!doctype html><title>Long</title><style>body{margin:0;height:40000px;background:#345}</style>';
const HEAVY = `<!doctype html><meta charset="utf-8"><title>Heavy</title><style>body{margin:0;background:#fff}p{position:relative;margin:0;height:100px;overflow:hidden}p:nth-child(odd){background:#cde}i{opacity:.9}</style>${Array.from({ length: 160 }, (_, n) => `<p id="p${n}">${`<a href="#">${n} link</a> <i>text</i> `.repeat(60)}</p>`).join('')}`;
const ODD = `<!doctype html><meta charset="utf-8"><title>Odd</title><style>body{margin:0;background:#fff}body > *{position:absolute;box-sizing:border-box}section{position:relative;width:250px;height:100px}
#cutter{left:0;top:0;width:500px;height:100px;overflow:hidden;transform:translateX(0)}dialog{box-sizing:border-box;width:306px;height:206px;border:6px solid #000;padding:0;background:#a0c}dialog::backdrop{background:none}
#line{left:20px;top:120px;width:300px;height:40px;border-bottom:6px solid #000}#place{left:20px;top:200px}#mover{width:200px;height:100px;translate:0 10px;overflow:hidden}#wide{position:absolute;width:500px;height:300px;background:#0aa}
#off{left:360px;top:120px;width:200px;height:40px;border:6px solid #000;background:#777;pointer-events:none}#menu{position:fixed;display:none;left:600px;top:10px;width:150px;height:2000px;border:6px solid #000;background:linear-gradient(#f00 0 1000px,#00f 1000px)}
#late{left:20px;top:calc(100vh + 100px);width:300px;height:4000px;background:#fff}#late p,#late span{position:absolute;top:0;margin:0;width:100px;height:100px}#late p{background:#c00;transition:all .05s var(--late)}#late span{left:100px}#late div{position:absolute;left:200px;top:0;width:50px;height:100px;transition:all .05s var(--late)}#late div div{left:0}#late div div div{background:#080}</style>
<div id="cutter"><dialog></dialog></div><div id="line"></div><div id="place"><div id="mover"><div id="wide"></div></div></div><button id="off" disabled></button><div id="menu"></div><div id="late">${Array.from({ length: 40 }, (_, n) => `<section style="--late:${(n % 8 + 1) * 40}ms"><p></p><span></span><div><div><div></div></div></div></section>`).join('')}</div>
<script>for (const e of document.querySelectorAll('span')) e.attachShadow({ mode: 'open' }).innerHTML = '<div style="height:100px;background:#00c;transition:all .05s var(--late)"></div>';</script>`;
// scrollbars take room: in the page, in a box of its own height and in one of a given height
const BARS = `<!doctype html><meta charset="utf-8"><title>Bars</title><style>body{margin:0;background:#fff}pre{margin:0 auto;width:500px;overflow:auto;background:#eee}pre i{display:block;width:900px;height:60px}#given{height:90px;padding:7px;border:3px solid #999}#fit{box-sizing:border-box;height:80px}
#down{margin:0 auto;width:400px;height:90px;overflow:auto}#down i{display:block;height:300px}#mid{margin:0 auto;box-sizing:border-box;width:61%;height:2600px;border:6px solid #000;background:#06c}#side{overflow:auto;width:300px;height:200px;margin:50px auto}#side div{margin:0 auto;width:101px;height:400px;background:#f80}</style>
<pre><i></i></pre><pre id="given"><i></i></pre><pre id="fit"><i></i></pre><div id="down"><i></i></div><div id="mid"><div id="side"><div></div></div></div>`;
// taller than an image may be: each block has its number in its color; bars that stay in place, and videos that play
const TALL = `<!doctype html><meta charset="utf-8"><title>Tall</title><style>body{margin:0}p{margin:0;height:100px}#top{position:fixed;top:0;left:0;right:0;height:40px;background:#0a0}#foot{position:fixed;bottom:0;left:0;right:0;height:20px;background:#00f}#stick{position:sticky;top:50px;height:30px;background:#a0a}video{position:absolute;left:100px;width:320px;height:180px}</style><div id="top"></div><div id="foot"></div><div id="stick"></div>
<script>for (let n = 0; n < 300; n++) { const p = document.createElement('p'); p.style.background = 'rgb(' + (n % 16) * 16 + ',' + (n >> 4) * 12 + ',60)'; document.body.append(p); }
(async () => {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 320; c.height = 180;
  const t = setInterval(() => { g.fillStyle = '#fa0'; g.fillRect(0, 0, 320, 180); g.fillStyle = '#000'; g.fillRect(Math.random() * 9, 0, 5, 5); }, 30);
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9' }), parts = []; rec.ondataavailable = (e) => parts.push(e.data);
  rec.start(); await new Promise((ok) => setTimeout(ok, 1000)); rec.stop(); await new Promise((ok) => { rec.onstop = ok; }); clearInterval(t);
  for (const y of [500, 9000]) { const v = document.createElement('video'); v.muted = v.loop = true; v.src = URL.createObjectURL(new Blob(parts)); v.style.top = y + 'px'; document.body.append(v); await v.play(); }
  window.ready = true;
})();</script>`;
// a menu kept past the right edge, that nobody can scroll to; taller than the screen but not too tall
const ASIDE = '<!doctype html><title>Aside</title><style>body{margin:0;height:3000px;overflow-x:hidden;background:linear-gradient(#c00 0 1500px,#00c 1500px) no-repeat}#menu{position:absolute;left:100%;top:0;width:400px;height:300px;background:#0f0}</style><div id="menu"></div>';
// right to left: the menu is kept past the left edge, where the page's pixels then start. Black on its left edge, orange on its right one
const RTL = (more, html = 'dir="rtl"', body = '', side = 'right') => `<!doctype html><html ${html}><title>Right to left</title><style>body{margin:0;height:3000px;background:#c00;${more}}i{position:absolute;top:0;width:50px;height:3000px;background:#000}#menu{${side}:100%;width:400px;background:#0f0}#tall{position:absolute;left:300px;top:0;box-sizing:border-box;width:300px;height:2600px;border:6px solid #000;background:#06c}</style><body ${body}><i id="menu"></i><i style="left:0"></i><i style="right:0;background:#f80"></i><div id="tall"></div>`;
const APP = '<!doctype html><title>Installed</title><link rel="manifest" href="/manifest.json"><style>body{margin:0;background:#246}</style>';

let failed = 0;
const check = (name, ok, got = '') => { if (!ok) failed++; console.log(`R ${ok ? 'ok  ' : 'FAIL'} ${name}${ok && got === '' ? '' : ` → ${typeof got === 'string' ? got : JSON.stringify(got)}`}`); };

app.whenReady().then(async () => {
  setTimeout(() => { console.log('R FAIL the script stopped halfway'); app.exit(1); }, 280000);
  let before = null;
  try {
    let other = '';
    const reply = (q, s) => {
      if (q.url === '/manifest.json') { s.setHeader('content-type', 'application/json'); s.end('{"name":"Shot test","start_url":"/app"}'); return; }
      s.setHeader('content-type', 'text/html'); s.end({ '/inner': INNER, '/bare': BARE, '/long': LONG, '/heavy': HEAVY, '/odd': ODD, '/bars': BARS, '/tall': TALL, '/aside': ASIDE, '/rtl': RTL('overflow-x:hidden'), '/rtlwide': RTL(''), '/vertical': RTL('', 'style="writing-mode:vertical-rl"'), '/contained': RTL('container-type:inline-size}html{overflow-x:hidden', '', 'dir="rtl"', 'left'), '/app': APP }[q.url] || BLOCKS(other));
    };
    const [one, two] = [http.createServer(reply), http.createServer(reply)];
    for (const s of [one, two]) await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${one.address().port}/`; other = `http://localhost:${two.address().port}/`;
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3500);
    before = await clipboard.readText().catch(() => null);

    /** The same steps on any window: its interface, its page and the clipboard. */
    const driver = (win) => {
      const wc = win.webContents, js = (c) => wc.executeJavaScript(c);
      const d = { wc, js };
      d.guest = async () => webContents.fromId(await js('active().wv.getWebContentsId()'));
      d.go = async (url) => { await js(`navigate(active(), ${JSON.stringify(url)}); 0`); for (let i = 0; i < 60 && !(await js('canCapture(active()) && !active().loading')); i++) await sleep(100); await sleep(500); d.g = await d.guest(); };
      d.page = (c) => d.g.executeJavaScript(c);
      d.open = () => js('!shotEl.hidden');
      d.keys = (target, keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) target.sendInputEvent({ type, keyCode, modifiers }); };
      d.start = async () => { await js('document.activeElement?.blur(); active().wv.focus(); 0'); await sleep(80); d.keys(d.g, 'S', ['control', 'shift']); for (let i = 0; i < 20 && !(await d.open()); i++) await sleep(30); await sleep(60); };
      d.view = () => js('(() => { const r = active().wv.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, k: devicePixelRatio }; })()');
      d.mouse = async (type, x, y) => { const v = await d.view(); wc.sendInputEvent({ type, x: Math.round(v.x + x), y: Math.round(v.y + y), button: 'left', clickCount: 1, ...(type === 'mouseMove' && d.held ? { modifiers: ['leftButtonDown'] } : {}) }); d.held = type === 'mouseDown' || (type === 'mouseMove' && d.held); await sleep(25); };
      d.hover = async (x, y) => { await d.mouse('mouseMove', x - 3, y); await d.mouse('mouseMove', x, y); await sleep(180); };
      /** Where an element is, in the view: its middle, or a point near its top left corner. */
      d.at = async (sel, near) => { const z = d.g.getZoomFactor(); const [x, y] = await d.page(`(() => { const e = ${sel.startsWith('(') ? sel : `document.querySelector(${JSON.stringify(sel)})`}, r = e.getBoundingClientRect(); return ${near ? '[r.left + 12, r.top + 12]' : '[r.left + r.width / 2, r.top + r.height / 2]'}; })()`); return [x * z, y * z]; };
      d.empty = () => clipboard.write([new ClipboardItem({ 'text/plain': 'nothing yet' })]);
      d.image = async () => {
        for (const item of await clipboard.read()) if (item.types.includes('image/png')) {
          const img = nativeImage.createFromBuffer(Buffer.from(await (await item.getType('image/png')).arrayBuffer())), { width, height } = img.getSize(), data = img.toBitmap();
          return { width, height, img, px: (x, y) => { const i = ((y < 0 ? height + y : y) * width + (x < 0 ? width + x : x)) * 4; return [data[i + 2], data[i + 1], data[i], data[i + 3]]; } };
        }
        return null;
      };
      d.done = async () => { for (let i = 0; i < 200 && await d.open(); i++) await sleep(50); await sleep(120); return d.image(); };
      d.click = async (x, y) => { await d.hover(x, y); await d.mouse('mouseDown', x, y); await d.mouse('mouseUp', x, y); return d.done(); };
      d.drag = async (a, b) => { await d.hover(...a); await d.mouse('mouseDown', ...a); await d.mouse('mouseMove', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await d.mouse('mouseMove', ...b); const size = await js('shotSize.hidden ? "" : shotSize.textContent'); await d.mouse('mouseUp', ...b); return [await d.done(), size]; };
      d.toast = () => js("$('#toast').textContent");
      return d;
    };
    const near = (a, b, by = 2) => a.every((v, i) => i > 2 || Math.abs(v - b[i]) <= by) && a[3] === 255;
    const BLACK = [0, 0, 0], corners = (m) => [[0, 0], [-1, 0], [0, -1], [-1, -1]].every(([x, y]) => near(m.px(x, y), BLACK));
    const d = driver(w), { js, wc } = d;
    await js(`if ($('#profile-sheet')?.classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } window.__errors = ''; addEventListener('error', (e) => { window.__errors += e.message; }); window.__sounds = []; const play = sfx.play; sfx.play = (n) => { window.__sounds.push(n); return play(n); }; 0`);

    /* nothing on Kona's own screens */
    d.keys(wc, 'S', ['control', 'shift']); await sleep(300); check('the new tab: the shortcut does nothing', !(await d.open()));
    await js('openSettings(); 0'); await sleep(600); d.keys(wc, 'S', ['control', 'shift']); await sleep(300); check('Settings: the shortcut does nothing', !(await d.open()));
    check('Settings lists the shortcut', await js("settingsPage.about ? /Ctrl\\+Shift\\+S/.test(settingsPage.about()) : false").catch((e) => String(e)));
    await js('newTab(); 0'); await sleep(500);

    await d.go(base);
    const { k, w: vw, h: vh } = await d.view();
    const files = () => [os.tmpdir(), app.getPath('downloads'), app.getPath('userData')].flatMap((f) => fs.readdirSync(f).filter((n) => /\.(png|jpe?g|tmp|part|bmp)$/i.test(n)).map((n) => path.join(f, n)));
    const filesBefore = files();

    /* the thumbnail */
    if (process.env.KONA_THUMB) {
      check('what a Kona that crashed left of a drag is gone', !fs.existsSync(LEFT));
      const shown = (o = d) => o.js('!thumbEl.hidden'), PNG = /^127\.0\.0\.1 \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d( \(1\))?\.png$/;
      const shoot = async (o = d) => { await o.empty(); await o.start(); return o.click(...await o.at('#small')); };
      const mouse = async (sel, types, o = d) => { const [x, y] = await o.js(`(() => { const r = ${sel}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); for (const type of types) { o.wc.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 }); await sleep(30); } };
      const PRESS = ['mouseMove', 'mouseDown', 'mouseUp'], away = () => d.mouse('mouseMove', 300, 300);
      const byKeys = async () => { await d.empty(); await d.start(); d.keys(wc, 'Tab'); await sleep(60); enter(); return d.done(); }, enter = () => { for (const type of ['keyDown', 'char', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Return' }); };
      const saved = path.join(process.env.KONA_USER_DATA, 'saved'), list = () => fs.readdirSync(saved); fs.mkdirSync(saved);
      const same = (file, m) => { const img = nativeImage.createFromPath(file); return !!m && img.toBitmap().equals(m.img.toBitmap()); };
      await js(`settings.downloadDir = ${JSON.stringify(saved)}; settings.downloadAsk = false; afterSetting('downloadDir'); 0`); await sleep(200);

      await shoot(); const t = Date.now(); await away(); check('a thumbnail shows after a capture, and the page has the keyboard', await shown() && await js('document.activeElement === active().wv && thumbImg.naturalWidth > 0'));
      fs.writeFileSync(path.join(OUT, 'thumbnail.png'), (await wc.capturePage()).toPNG());
      await sleep(4800 - (Date.now() - t)); const at5 = await shown(); await sleep(2200); check('   for about 6 seconds, and nothing was saved', at5 && !(await shown()) && !list().length && !fs.existsSync(LEFT), [at5, await shown(), list()]);
      await shoot(); await mouse('thumbImg', ['mouseMove']); await sleep(6800); const kept = await shown(); await away(); await sleep(5000); const still = await shown(); await sleep(1800); check('the mouse on it holds it, and then the time starts again', kept && still && !(await shown()), [kept, still, await shown()]);
      const back = await shoot(); const src = await js('thumbImg.src'); await d.page("document.querySelector('#small').style.background = '#00f'; 0"); await sleep(150);
      const plain = (await d.g.capturePage()).toBitmap(), again = await byKeys(); check('another capture takes its place, without it in the picture', back && again && again.img.toBitmap().equals(plain) && await shown() && await js('thumbImg.src') !== src);
      check('after one by keyboard, “Save” has the focus', await js('document.activeElement === thumbSave')); await sleep(6500); const waits = await shown(); enter(); await sleep(700);
      check('   that holds it; Enter saves the picture that was copied, and the page gets the keyboard back', waits && !(await shown()) && list().length === 1 && PNG.test(list()[0]) && same(path.join(saved, list()[0]), again) && /saved/i.test(await d.toast()) && await js('document.activeElement === active().wv'), [waits, await shown(), list(), await d.toast()]);
      await d.page("window.heard = 0; for (const type of ['keydown', 'keyup']) addEventListener(type, (e) => { if (e.key === 'Enter') heard++; }, true); 0");
      const before = list(); await byKeys(); for (const type of ['keyDown', 'char']) wc.sendInputEvent({ type, keyCode: 'Return' }); await sleep(700); const waiting = await shown() && await js('document.activeElement === thumbSave'), wrote = list().length - before.length; wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); await sleep(300);
      check('   Enter held down saves once and stays out of the page', waiting && wrote === 1 && !(await shown()) && await d.page('heard') === 0, [waiting, wrote, await shown(), await d.page('heard')]); for (const f of list()) if (!before.includes(f)) fs.rmSync(path.join(saved, f));
      await byKeys(); d.keys(wc, 'Escape'); await sleep(200); check('Esc takes it away', !(await shown()) && list().length === 1);
      // every name it may get in the next seconds is taken
      for (const f of list()) fs.rmSync(path.join(saved, f)); const now = Date.now(), taken = Array.from({ length: 15 }, (_, n) => `127.0.0.1 ${new Date(now + n * 1000).toLocaleString('sv').replaceAll(':', '.')}.png`); for (const f of taken) fs.writeFileSync(path.join(saved, f), 'mine');
      const m = await shoot(); await mouse('thumbSave', PRESS); await sleep(700); const fresh = list().filter((f) => !taken.includes(f));
      check('a click on “Save” doesn’t touch a file of the same name', fresh.length === 1 && PNG.test(fresh[0]) && fresh[0].endsWith(' (1).png') && same(path.join(saved, fresh[0]), m) && taken.every((f) => fs.readFileSync(path.join(saved, f), 'utf8') === 'mine'), fresh);
      const show = dialog.showSaveDialog, asked = []; let answer = { canceled: true }; dialog.showSaveDialog = async (_w, o) => { asked.push(o.defaultPath); return answer; };
      await js("settings.downloadAsk = true; afterSetting('downloadAsk'); 0"); await sleep(200); const had = list().length, a = await shoot(); await mouse('thumbSave', PRESS); await sleep(400);
      check('asking where: giving up saves nothing and leaves the thumbnail', asked.length === 1 && path.dirname(asked[0]) === saved && await shown() && list().length === had, asked);
      answer = { canceled: false, filePath: path.join(saved, 'chosen.png') }; await mouse('thumbSave', PRESS); await sleep(700); check('   and a place chosen is where it goes', !(await shown()) && same(answer.filePath, a)); dialog.showSaveDialog = show;
      await js("settings.downloadAsk = false; settings.downloadDir = null; afterSetting('downloadDir'); 0"); await sleep(200);

      // the drag of Windows itself can't be made here: what it is given, and what is left of it
      const later = global.setTimeout, given = []; global.setTimeout = (fn, ms, ...all) => later(fn, ms === 600000 ? 2500 : ms, ...all);
      const drag = async (o, pic) => { o.wc.startDrag = ({ file, icon }) => given.push([path.basename(file), same(file, pic), !icon.isEmpty(), file]); await o.js("thumbImg.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true })); 0"); await sleep(400); return given.at(-1); };
      const one = await drag(d, await shoot()); check('dragged, it is a file with its name and the picture', one && PNG.test(one[0]) && one[1] && one[2] && fs.existsSync(one[3]), one);
      await sleep(2800); check('   that is deleted later', one && !fs.existsSync(one[3])); global.setTimeout = later;
      await d.start(); const [flat] = await d.drag([300, 520], [900, 521]), line = await drag(d, flat); check('   also a line of a pixel', flat?.height === Math.round(521 * k) - Math.round(520 * k) && line[1] && line[2], [flat?.width, flat?.height, line]); given.pop();
      const pw = await openPrivate(w), p = driver(pw); await p.go(base); const two = await drag(p, await shoot(p)), there = !!two && fs.existsSync(two[3]); pw.close(); await sleep(1200);
      check('in a private window, closing it deletes the file', given.length === 2 && there && !fs.existsSync(two[3]), two);
      const three = await drag(d, await shoot()), stays = !!three && fs.existsSync(three[3]); app.listeners('will-quit').forEach((fn) => { if (String(fn).includes('dragDir')) fn(); }); check('and so does closing Kona', given.length === 3 && stays && !fs.existsSync(LEFT)); delete wc.startDrag;
      await js('closeThumb(); 0'); fs.rmSync(saved, { recursive: true });
      return;
    }

    /* what is drawn over the page, cut, disabled or slow to come back */
    await d.go(`${base}odd`);
    const odd = async (name, sel, want, ok, point) => { await d.empty(); await d.start(); const m = await d.click(...(point || await d.at(sel))); check(name, m && Math.abs(m.width - want[0] * k) <= 1 && Math.abs(m.height - want[1] * k) <= 1 && ok(m), m ? [m.width, m.height, m.px(0, 0), m.px(m.width >> 1, m.height >> 1)] : await d.toast()); };
    await d.page("document.querySelector('dialog').showModal(); 0"); await sleep(200);
    await odd('a dialog over the page, whole, though its parent is smaller', 'dialog', [306, 206], corners); await d.page("document.querySelector('dialog').close(); 0"); await sleep(200);
    await odd('an empty element with only a line under it', '#line', [300, 40], (m) => near(m.px(9, -2), BLACK) && near(m.px(9, 2), [255, 255, 255]));
    await odd('one cut by a parent moved with “translate”', '#mover', [200, 100], (m) => near(m.px(-2, -2), [0, 170, 170]));
    await odd('a disabled button the mouse goes through', '#off', [200, 40], corners);
    check('   that is left as it was', await d.page("getComputedStyle(document.querySelector('#off')).pointerEvents + document.querySelector('#off').getAnimations().length") === 'none0');
    await d.page("document.querySelector('#menu').style.display = 'block'; 0"); await odd('a fixed one taller than the screen', '#menu', [150, 2000], (m) => corners(m) && near(m.px(m.width >> 1, Math.round(500 * k)), [255, 0, 0]) && near(m.px(m.width >> 1, -Math.round(300 * k)), [0, 0, 255]), await d.at('#menu', true)); await d.page("document.querySelector('#menu').style.display = 'none'; 0");
    await d.page('scrollTo(0, innerHeight); 0'); await sleep(300); const [lx, ly] = await d.at('#late', true);
    const rows = (m, x) => Array.from({ length: 40 }, (_, n) => m.px(Math.round(x * k), Math.round((n * 100 + 50) * k)));
    await odd('one whose parts come back late, without holes, in shadow trees and one inside another too', '#late', [300, 4000], (m) => rows(m, 50).every((c) => near(c, [204, 0, 0])) && rows(m, 150).every((c) => near(c, [0, 0, 204])) && rows(m, 225).every((c) => near(c, [0, 136, 0])), [lx + 265, ly + 30]);
    await d.go(`${base}bars`); {
      const box = () => d.page("(() => { const r = document.querySelector('#mid').getBoundingClientRect(), s = document.querySelector('#side div').getBoundingClientRect(); return [r.left, r.right, s.left - r.left, s.right - r.left].join(); })()");
      const was = await box(), [left, right, from, to] = was.split(',').map((v) => v * k); await d.empty(); await d.start(); const m = await d.click(...await d.at('#mid', true)), y = Math.round(150 * k);
      check('a tall one in the middle, in a page with scrollbars: where it was, and what it holds too', m && m.width === Math.round(right) - Math.round(left) && Math.abs(m.height - 2600 * k) <= 1 && corners(m) && [3, -4].every((x) => near(m.px(x, m.height >> 1), BLACK) && near(m.px(m.width >> 1, x), BLACK))
        && near(m.px(Math.ceil(from) + 1, y), [255, 136, 0]) && near(m.px(Math.floor(from) - 2, y), [0, 102, 204]) && near(m.px(Math.floor(to) - 2, y), [255, 136, 0]) && near(m.px(Math.ceil(to) + 1, y), [0, 102, 204]), m && [m.width, m.height, was, m.px(0, 0), m.px(-1, -1), m.px(m.width >> 1, 3), m.px(m.width >> 1, -4)]);
      fs.writeFileSync(path.join(OUT, 'bars.png'), m ? m.img.toPNG() : ''); await sleep(100); check('   and the page is as it was', await box() === was && await d.page('document.getAnimations().length') === 0, [was, await box()]);
    }

    /* the two buttons: what is on the screen, and the whole page */
    await d.go(`${base}tall`); for (let i = 0; i < 80 && !(await d.page('window.ready')); i++) await sleep(100);
    const place = () => d.page('[scrollX, scrollY, innerWidth, innerHeight, document.documentElement.scrollHeight].join()'), focused = () => js('[shotEl, shotVisible, shotFull].indexOf(document.activeElement)');
    const press = async (tabs, key = 'Return') => { await d.empty(); await d.start(); for (let i = 0; i < tabs; i++) { d.keys(wc, 'Tab'); await sleep(60); } wc.sendInputEvent({ type: 'keyDown', keyCode: key }); wc.sendInputEvent({ type: 'char', keyCode: key }); wc.sendInputEvent({ type: 'keyUp', keyCode: key }); await sleep(30); return d.done(); };
    /** From where to where a color goes down a column, in the page's pixels. */
    const runs = (m, color, z) => { const out = []; let from = -1; for (let y = 0; y <= m.height; y++) { const on = y < m.height && near(m.px(20, y), color); if (on && from < 0) from = y; if (!on && from >= 0) { out.push([Math.round(from / z), Math.round(y / z)].join('-')); from = -1; } } return out.join(' '); };
    const GREEN = [0, 170, 0], BLUE = [0, 0, 255], PURPLE = [170, 0, 170];
    for (const zoom of [1, 1.5]) for (const y of [0, 5000]) {
      const z = zoom * k, tag = `zoom ${zoom * 100}%, scrolled ${y}`; d.g.setZoomFactor(zoom); await sleep(400); await d.page(`scrollTo(0, ${y}); 0`); await sleep(400);
      const was = await place(), high = Number(was.split(',')[3]), real = (await d.g.capturePage()).getSize();
      const seen = await press(1), bars = seen && [runs(seen, GREEN, z), runs(seen, BLUE, z), runs(seen, PURPLE, z)];
      check(`“Visible page”: what is on the screen, without Kona’s own (${tag})`, seen && seen.width === real.width && seen.height === real.height && bars[0] === '0-40' && Math.abs(bars[1].split('-')[0] - (high - 20)) <= 1 && bars[2] === '50-80' && /copied/i.test(await d.toast()), seen && [seen.width, seen.height, real, bars, await d.toast()]);
      const t = Date.now(), m = await press(2, zoom === 1 ? 'Return' : 'Space'), took = Date.now() - t; let wrong = 0;
      if (m) for (let n = 0, at = 90; n < 300 && at * z < m.height; n++, at += 100) { if (at > y + high - 21 && at < y + high) continue; if (!near(m.px(20, Math.round(at * z)), [(n % 16) * 16, (n >> 4) * 12, 60])) wrong++; }
      const once = m && [runs(m, GREEN, z), runs(m, BLUE, z), runs(m, PURPLE, z)];
      check(`“Full page”: cut at the limit, and says so (${tag})`, m && m.height === 16384 && /too long/.test(await d.toast()), m && `${m.width} × ${m.height} in ${took} ms · ${await d.toast()}`);
      check(`   each block and video in its place, the bars once (${tag})`, m && !wrong && once[0] === `${y}-${y + 40}` && once[1].split(' ').length === 1 && Math.abs(once[1].split('-')[1] - (y + high)) <= 1 && once[2] === `${y + 50}-${y + 80}` && [500, 9000].every((v) => near(m.px(Math.round(250 * z), Math.round((v + 90) * z)), [255, 170, 0], 9)), [wrong, once]);
      check(`   and the page is where and as it was (${tag})`, await place() === was && await d.page('document.getAnimations().length') === 0, [was, await place()]);
      if (zoom === 1 && y) fs.writeFileSync(path.join(OUT, 'full.png'), m ? m.img.toPNG() : '');
    }
    d.g.setZoomFactor(1); await d.page('scrollTo(0, 0); 0'); await sleep(400); {
      const bar = () => d.page('innerWidth - document.documentElement.clientWidth'), had = await bar();
      for (const wait of [300, 900]) { await d.empty(); await d.start(); await js('shotFull.click(); 0'); await sleep(wait); const busy = await js('shot.busy'); d.keys(wc, 'Escape'); await sleep(1500); check(`Esc ${wait} ms into “Full page”: nothing copied, and the page has its scrollbar`, busy && !(await d.image()) && had > 0 && await bar() === had, [busy, had, await bar()]); }
      await d.page('window.__r = 0; for (const t of [window, visualViewport]) t.addEventListener("resize", () => window.__r++); 0'); const quiet = await press(2); await sleep(600);
      check('the page isn’t told of a new size: an open menu would close', quiet && await d.page('__r') === 0, await d.page('__r'));
      const [ww, wh] = w.getSize(), max = w.isMaximized(); w.unmaximize(); w.setSize(1000, 700); await sleep(600); check('   and afterwards it is, when there is one', await d.page('__r') > 0, await d.page('__r'));
      await d.page('window.__r = 0; window.__w = 0; addEventListener("resize", () => window.__w = innerWidth); 0'); await d.start(); await js('shotFull.click(); 0'); await sleep(400); const mid = await js('shot.busy'); w.setSize(900, 700); await sleep(2500); check('   also when it comes in the middle of a copy', mid && !(await d.open()) && await d.page('__w === innerWidth'), await d.page('[__r, __w, innerWidth]')); w.setSize(ww, wh); if (max) w.maximize(); await sleep(600);
      await d.empty(); await d.start(); const order = [await focused()]; for (const back of [[], [], [], ['shift'], ['shift']]) { d.keys(wc, 'Tab', back); await sleep(60); order.push(await focused()); }
      check('Tab goes around the buttons, and Shift+Tab back', order.join() === '0,1,2,1,2,1' && await d.open(), order); fs.writeFileSync(path.join(OUT, 'buttons.png'), (await wc.capturePage()).toPNG());
      await js('focusAddress(); 0'); await sleep(200); check('the address taking the keyboard from a button closes the layer', !(await d.open())); d.keys(wc, 'Escape'); await sleep(200); await d.start();
      const v = await d.view(), [bx, by] = await js('(() => { const r = shotFull.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()'), at = [bx - v.x, by - v.y];
      await d.hover(...at); await sleep(400); check('the mouse on a button marks no element', await js('shotBox.hidden'));
      await d.page('window.__n = 0; addEventListener("mousedown", () => window.__n++); 0'); await js('window.__sfxLog = []; 0'); await d.mouse('mouseDown', ...at); await d.mouse('mouseUp', ...at); const m = await d.done();
      check('a click on it copies the page, and doesn’t reach it', m && m.height === 16384 && await d.page('__n') === 0, m && [m.width, m.height]);
      check('sounds: one for the press, one for the copy', await js('__sfxLog.join()') === 'select,select', await js('__sfxLog.join()'));
      await d.empty(); await d.start(); await d.hover(300, 300); await d.mouse('mouseDown', 300, 300); await d.mouse('mouseMove', at[0], at[1] + 5); await sleep(60); const clear = await js('getComputedStyle(shotBar).opacity'); await d.mouse('mouseUp', at[0], at[1] + 5);
      const dragged = await d.done(); check('a drag that ends over the buttons is still an area, and they are out of its way', clear === '0' && dragged && Math.abs(dragged.height - (at[1] + 5 - 300) * k) <= 2, dragged && [clear, dragged.width, dragged.height]);
      await d.go(`${base}aside`); const inner = await d.page('[document.documentElement.clientWidth, 3000]');
      const all = await press(2); check('“Full page” past the screen, but not too long: all of it, without the menu kept outside, and no notice of a cut', all && all.width === Math.round(inner[0] * k) && all.height === Math.round(3000 * k) && near(all.px(-1, 5), [204, 0, 0]) && near(all.px(-1, -1), [0, 0, 204]) && /copied/i.test(await d.toast()), all && [all.width, all.height, inner, all.px(-1, 5), all.px(-1, -1), await d.toast()]);
      await d.page("document.documentElement.style.overflow = 'hidden'; 0"); await sleep(200); const still = (await d.g.capturePage()).toBitmap(), seen = await press(1); check('“Visible page” is the page to the last pixel, nothing of Kona’s over it', seen && seen.img.toBitmap().equals(still), seen && [seen.width, seen.height]);
      await d.start(); d.keys(wc, 'Tab'); await sleep(60); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); wc.sendInputEvent({ type: 'char', keyCode: 'Return' }); await sleep(900); const held = await d.open(); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); await d.done(); check('Enter held down doesn’t go on in the page: the layer closes when it is let go', held && !(await d.open()), [held, await d.open()]);
      await d.page('window.__n = 0; addEventListener("mousedown", () => window.__n++); 0'); await d.start(); const [vx, vy] = await js('(() => { const r = shotVisible.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()'); await d.hover(vx - v.x, vy - v.y);
      for (let i = 0; i < 2; i++) { await d.mouse('mouseDown', vx - v.x, vy - v.y); await d.mouse('mouseUp', vx - v.x, vy - v.y); await sleep(i ? 0 : 250); } await d.done(); check('the second click of a double click on a button doesn’t reach the page', await d.page('__n') === 0, await d.page('__n')); await sleep(500);
      for (const [path, name, extra] of [['rtl', 'its menu kept outside', 0], ['rtlwide', 'its menu, that can be scrolled to', 400], ['vertical', 'its lines from top to bottom', 400], ['contained', 'only its text that way', 0]]) {
        await d.go(`${base}${path}`); const wide = await d.page('document.documentElement.clientWidth') + extra, was = await place(), rtl = await press(2), y = 1500, e = Math.round(extra * k);
        check(`“Full page” of a right-to-left page, with ${name}`, rtl && Math.abs(rtl.width - Math.round(wide * k)) <= 1 && near(rtl.px(e + 20, y), [0, 0, 0]) && near(rtl.px(-20, y), [255, 136, 0]) && near(rtl.px(e + 80, y), [204, 0, 0]) && (!e || near(rtl.px(20, y), [0, 255, 0])) && await place() === was, rtl && [rtl.width, wide, rtl.px(20, y), rtl.px(e + 20, y), rtl.px(-20, y)]);
        await d.empty(); await d.start(); const tall = await d.click(...await d.at('#tall', true));
        check(`   and a tall element of it (${path})`, tall && tall.width === Math.round(300 * k) && Math.abs(tall.height - 2600 * k) <= 1 && corners(tall) && near(tall.px(tall.width >> 1, y), [0, 102, 204]), tall && [tall.width, tall.height, tall.px(0, 0), tall.px(tall.width >> 1, y)]);
      }
      await d.go(`${base}bare`); const short = await press(2), s = (await d.g.capturePage()).getSize(); check('“Full page” of one that fits: all of the view, and no notice of a cut', short && short.width === s.width && short.height === s.height && /copied/i.test(await d.toast()), short && [short.width, short.height, s, await d.toast()]);
    }
    if (process.env.KONA_QUICK) return;
    await d.go(base);

    /* the three ways in */
    await d.empty(); await d.start(); check('Ctrl+Shift+S with the keyboard in the page opens the layer', await d.open());
    check('it has the keyboard and a name', await js('document.activeElement === shotEl && !!shotEl.ariaLabel'));
    await d.hover(...await d.at('#small'));
    fs.writeFileSync(path.join(OUT, 'element.png'), (await wc.capturePage()).toPNG());
    d.keys(wc, 'Escape'); await sleep(200);
    check('Esc closes it and leaves the clipboard as it was', !(await d.open()) && await clipboard.readText() === 'nothing yet');
    check('and the page gets the keyboard back', await js('document.activeElement === active().wv'));
    check('sounds: open, then close', (await js('__sounds.slice(-2).join()')) === 'open,close', await js('__sounds.slice(-3).join()'));
    for (const type of ['mouseDown', 'mouseUp']) d.g.sendInputEvent({ type, x: 30, y: 120, button: 'right', clickCount: 1 });
    await sleep(500);
    const item = await js("(() => { const i = ctx.items.findIndex((x) => x.key === 'Ctrl+Shift+S'), r = $('#ctx-i' + i)?.getBoundingClientRect(); return r && [r.left + 20, r.top + r.height / 2]; })()");
    check('“Take screenshot” is in the menu of an empty area', !!item);
    if (item) { for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: Math.round(item[0]), y: Math.round(item[1]), button: 'left', clickCount: 1 }); await sleep(500); }
    check('and opens the layer, without the menu', await d.open() && !(await js('ctx.open')));
    const byMenu = await d.click(...await d.at('#small')); check('that captures', byMenu?.width === Math.round(222 * k) - Math.round(101 * k) && corners(byMenu), byMenu && [byMenu.width, byMenu.height]);
    await js('focusAddress(); 0'); await sleep(300);
    for (const c of '>take') { wc.sendInputEvent({ type: 'keyDown', keyCode: c }); wc.sendInputEvent({ type: 'char', keyCode: c }); wc.sendInputEvent({ type: 'keyUp', keyCode: c }); await sleep(60); }
    await sleep(400); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); await sleep(900);
    check('the “>” command opens it, and it stays', await d.open()); d.keys(wc, 'Escape'); await sleep(200);

    /* elements, at two zooms, scrolled or not */
    for (const zoom of [1, 1.5]) for (const scroll of [0, 90]) {
      const z = zoom * k, tag = `zoom ${zoom * 100}%, scrolled ${scroll}`;
      d.g.setZoomFactor(zoom); await sleep(400); await d.page(`scrollTo(0, ${scroll}); 0`); await sleep(300);
      const size = async (sel) => d.page(`(() => { const r = ${sel.startsWith('(') ? sel : `document.querySelector(${JSON.stringify(sel)})`}.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`).then((r) => { const [l, t, a, b] = r.map((v) => Math.round(v * z)); return [a - l, b - t]; });
      const shoot = async (name, sel, color, point) => {
        await d.empty(); await d.start(); const want = await size(sel), m = await d.click(...(point || await d.at(sel)));
        check(`${name} (${tag})`, m && m.width === want[0] && Math.abs(m.height - want[1]) <= (sel === '#tall' && k % 1 ? 1 : 0) && corners(m) && near(m.px(m.width >> 1, m.height >> 1), color), m ? [[m.width, m.height], want, m.px(0, 0), m.px(-1, -1), m.px(m.width >> 1, m.height >> 1)] : null);
        return m;
      };
      await shoot('a small element', '#small', [200, 30, 30]);
      await shoot('one under a see-through layer', '#card', [255, 136, 0]);
      await shoot('one in a shadow tree', "(document.querySelector('#host').shadowRoot.querySelector('#deep'))", [10, 125, 60]);
      await d.page(`scrollTo(0, innerHeight - 100 + ${scroll}); 0`); await sleep(300);
      const m = await shoot('one taller than the screen', '#tall', [0, 255, 0], await d.at('#tall', true));
      if (m) check(`   whole, without repeating (${tag})`, near(m.px(m.width >> 1, Math.round(500 * z)), [255, 0, 0]) && near(m.px(m.width >> 1, -Math.round(300 * z)), [0, 0, 255]) && near(m.px(m.width >> 1, Math.round(2100 * z)), [0, 0, 255]), [m.px(m.width >> 1, Math.round(500 * z)), m.px(m.width >> 1, Math.round(2100 * z))]);
      if (m && zoom === 1 && !scroll) fs.writeFileSync(path.join(OUT, 'tall.png'), m.img.toPNG());
      const now = await d.page('[scrollY, innerHeight]'); check(`   the page stays where it was (${tag})`, Math.abs(now[0] - (now[1] - 100 + scroll)) <= 1, now);
      await d.page('scrollTo(0, 0); 0'); await sleep(200);
    }
    d.g.setZoomFactor(1); await sleep(300);
    for (const id of ['cross', 'same']) {
      const [x, y] = await d.page(`(() => { const r = document.querySelector('#${id}').getBoundingClientRect(); return [r.left, r.top]; })()`);
      await d.empty(); await d.start(); const m = await d.click(x + 70, y + 50);
      check(`an element in an iframe (${id})`, m && Math.abs(m.width - 101 * k) <= 1 && Math.abs(m.height - 41 * k) <= 1 && corners(m) && near(m.px(m.width >> 1, m.height >> 1), [208, 32, 144]), m && [m.width, m.height, m.px(0, 0)]);
      await d.start(); const all = await d.click(x + 200, y + 100); check(`   its page: only what the iframe shows (${id})`, all && all.width <= 300 * k + 1 && all.width > 280 * k && Math.abs(all.height - 120 * k) <= 1 && near(all.px(-1, -1), [238, 238, 238]), all && [all.width, all.height]);
    }
    { await d.start(); const m = await d.click(...await d.page("(() => { const r = document.querySelector('#scroller').getBoundingClientRect(); return [r.left + 50, r.top + 50]; })()")); check('one inside a scrolling box: what the box shows', m && m.height === Math.round(320 * k) - Math.round(200 * k) && near(m.px(4, 4), [127, 63, 191]) && near(m.px(4, -1), [127, 63, 191]), m && [m.width, m.height]); }
    { await d.start(); const m = await d.click(...await d.at('#drawing')); check('a drawing, whole', m && Math.abs(m.width - 80 * k) <= 1 && Math.abs(m.height - 60 * k) <= 1, m && [m.width, m.height]); }
    check('it says it was copied', /copied/i.test(await d.toast()), await d.toast());

    /* a hand that shakes; areas */
    { await d.empty(); await d.start(); const [x, y] = await d.at('#small'); await d.hover(x, y); await d.mouse('mouseDown', x, y); await d.mouse('mouseMove', x + 2, y + 2); await d.mouse('mouseMove', x + 3, y); await d.mouse('mouseUp', x + 3, y); const m = await d.done(); check('a click with a shake is still a click', m && corners(m) && m.height === Math.round(264 * k) - Math.round(201 * k), m && [m.width, m.height]); }
    for (const zoom of [1, 1.5]) {
      d.g.setZoomFactor(zoom); await sleep(400); await d.page('scrollTo(0, 60); 0'); await sleep(300);
      const [a, b] = [[101 * zoom - 20, 141 * zoom - 10], [101 * zoom + 140, 141 * zoom + 60]].map((p) => p.map(Math.round));
      for (const [name, from, to] of [['↘', a, b], ['↖', b, a], ['↙', [b[0], a[1]], [a[0], b[1]]], ['↗', [a[0], b[1]], [b[0], a[1]]]]) {
        await d.empty(); await d.start(); const [m, size] = await d.drag(from, to), v = await d.view(), frac = [v.x % 1, v.y % 1];
        const want = [0, 1].map((i) => Math.round(b[i] * k) - Math.round(a[i] * k));
        const inside = Math.ceil(24 * k), edge = m && near(m.px(2, 2), [32, 64, 96]) && near(m.px(Math.round(21 * k), -2), BLACK) && near(m.px(Math.round((20 + 6 * zoom) * k) + 3, Math.round((10 + 6 * zoom) * k) + 3), [200, 30, 30]);
        check(`an area ${name} (zoom ${zoom * 100}%, scrolled)`, m && Math.abs(m.width - want[0]) <= (frac[0] ? 1 : 0) && Math.abs(m.height - want[1]) <= (frac[1] ? 1 : 0) && size === `${m.width} × ${m.height}` && edge, m ? [m.width, m.height, want, size, m.px(2, 2), m.px(Math.round(21 * k), -2), inside] : size);
      }
    }
    d.g.setZoomFactor(1); await sleep(300); await d.page('scrollTo(0, 0); 0'); await sleep(200);
    { await d.empty(); await d.start(); const [x, y] = [600, 500]; await d.hover(x, y); await d.mouse('mouseDown', x, y); await d.mouse('mouseMove', x - 200, y - 200); await sleep(100); fs.writeFileSync(path.join(OUT, 'area.png'), (await wc.capturePage()).toPNG()); await d.mouse('mouseMove', -40, -30); await d.mouse('mouseUp', -40, -30); const m = await d.done(); check('a drag past the edge ends at the edge, without Kona’s bar', m && m.width === Math.round(600 * k) && m.height === Math.round(500 * k) && near(m.px(1, 1), [0, 170, 0]), m && [m.width, m.height, m.px(1, 1)]); }
    { await d.empty(); await d.start(); await d.hover(300, 100); await d.mouse('mouseDown', 300, 100); await d.mouse('mouseMove', 400, 100); await d.mouse('mouseUp', 400, 100); await sleep(200); check('a line copies nothing and leaves the layer open', await d.open() && await clipboard.readText() === 'nothing yet'); d.keys(wc, 'Escape'); await sleep(150); }
    { await d.empty(); await d.start(); await d.hover(300, 100); await d.mouse('mouseDown', 300, 100); await d.mouse('mouseMove', 400, 200); d.keys(wc, 'Escape'); await sleep(100); await d.mouse('mouseUp', 400, 200); await sleep(300); check('Esc in the middle of a drag copies nothing', !(await d.open()) && await clipboard.readText() === 'nothing yet'); }

    /* what closes it */
    const closes = async (name, act) => { await d.empty(); await d.start(); await d.hover(300, 120); const was = await d.open(); await act(); await sleep(400); check(`${name} closes the layer`, was && !(await d.open()) && await clipboard.readText() === 'nothing yet', [was, await d.open()]); };
    await closes('the wheel', async () => { const v = await d.view(); wc.sendInputEvent({ type: 'mouseWheel', x: Math.round(v.x + 300), y: Math.round(v.y + 120), deltaX: 0, deltaY: -120, canScroll: true }); });
    await closes('Page Down', async () => d.keys(wc, 'PageDown'));
    await closes('a scroll by the page itself', async () => d.page('scrollTo(0, 200); 0')); await d.page('scrollTo(0, 0); 0');
    await closes('Ctrl+Shift+S again', async () => d.keys(wc, 'S', ['control', 'shift']));
    await closes('another address', async () => d.page("location.hash = 'x'; 0"));
    await closes('a new page', async () => d.page("location.href = '/?again'; 0")); await sleep(800);
    await closes('another tab', async () => js('window.__was = activeId; newTab(); 0')); await js('activate(window.__was); 0'); await sleep(500); d.g = await d.guest();
    { await d.empty(); await d.start(); const [x, y] = await d.at('#small'); await d.hover(x, y); const n = await d.page('window.__n = 0; addEventListener("mousedown", () => window.__n++); 0'); for (let i = 0; i < 2; i++) { await d.mouse('mouseDown', x, y); await d.mouse('mouseUp', x, y); await sleep(60); } await d.done(); check('the second click of a double click doesn’t reach the page', await d.page('__n') === 0, [n, await d.page('__n')]); await sleep(600); }

    /* pages that paint nothing, too long, or that don't answer */
    await d.go(`${base}bare`); await d.empty(); await d.start(); { const m = await d.click(400, 500); check('an empty page: all of it, white', m && Math.abs(m.width - vw * k) <= 1 && Math.abs(m.height - vh * k) <= 1 && near(m.px(9, 9), [255, 255, 255], 0), m && [m.width, m.height, m.px(9, 9)]); }
    await d.go(`${base}long`); await d.empty(); await d.start(); { const t = Date.now(), m = await d.click(400, 500); check('a page past the limit is cut, and says so', m && m.height === 16384 && near(m.px(5, -1), [51, 68, 85]) && /too long/.test(await d.toast()), m && `${m.width} × ${m.height} in ${Date.now() - t} ms · ${await d.toast()}`); }
    await d.go(`${base}heavy`); await d.empty(); await d.start(); {
      const hidden = () => d.page("[document.getAnimations().length, getComputedStyle(document.querySelector('#p150')).visibility].join()");
      const t = Date.now(), at = [(await d.view()).w - 4, 97]; await d.page("document.body.style.paddingRight = '30px'; 0"); const m = await d.click(...at);
      check('a page of 160 blocks, whole, each in its place', m && m.height === Math.min(16384, Math.round(16000 * k)) && [1, 22, 81, 101].every((n) => near(m.px(m.width - Math.round(45 * k), Math.round((n * 100 + 98) * k)), n % 2 ? [255, 255, 255] : [204, 221, 238])), m && `${m.width} × ${m.height} in ${Date.now() - t} ms`);
      check('   and nothing stays hidden', await hidden() === '0,visible', await hidden());
      await d.empty(); await d.start(); await d.hover(...at); await d.mouse('mouseDown', ...at); await d.mouse('mouseUp', ...at);
      let during = ''; for (let i = 0; i < 100 && !during.endsWith('hidden'); i++) during = await hidden();
      d.keys(wc, 'Escape'); await sleep(1500);
      check('Esc while it is being drawn: nothing copied, and the page is put back', during.endsWith('hidden') && !(await d.open()) && await clipboard.readText() === 'nothing yet' && await hidden() === '0,visible', [during, await hidden()]);
    }
    { // the picture is ready and being encoded when Esc comes
      await d.go(`${base}long`); await d.empty(); await d.start(); const make = nativeImage.createFromBitmap; let came = 0;
      nativeImage.createFromBitmap = (...all) => { came++; d.keys(wc, 'Escape'); const until = Date.now() + 300; while (Date.now() < until); return make(...all); };
      await d.hover(400, 500); await d.mouse('mouseDown', 400, 500); await d.mouse('mouseUp', 400, 500); for (let i = 0; i < 100 && !came; i++) await sleep(50); await sleep(1500); nativeImage.createFromBitmap = make;
      check('Esc while the image is being made copies nothing', came === 1 && !(await d.open()) && await clipboard.readText() === 'nothing yet', [came, await d.open()]);
      await d.start(); await d.hover(400, 500); await d.mouse('mouseDown', 400, 500); await d.mouse('mouseUp', 400, 500); await sleep(100); await js('focusAddress(); 0'); await d.done();
      check('an address being written meanwhile keeps the keyboard', await js("document.activeElement.tagName !== 'WEBVIEW' && document.activeElement !== document.body"), await js('document.activeElement.tagName')); d.keys(wc, 'Escape'); await sleep(300);
    }
    { // the mouse was there before the layer
      await d.go(base); const v = await d.view(), b = w.getContentBounds(), [x, y] = await d.at('#small'), where = screen.getCursorScreenPoint;
      screen.getCursorScreenPoint = () => ({ x: Math.round(b.x + v.x + x), y: Math.round(b.y + v.y + y) }); await d.start(); await sleep(300);
      check('what is under a still mouse is marked at once', await js('!shotBox.hidden && Math.abs(shotBox.offsetWidth - 121) <= 1'), await js('[shotBox.hidden, shotBox.offsetWidth]'));
      screen.getCursorScreenPoint = where; d.keys(wc, 'Escape'); await sleep(200);
      await closes('a page that can’t be reached', async () => { d.page("location.href = 'http://127.0.0.1:9/'; 0").catch(() => {}); await sleep(2500); });
    }
    await d.go(`${base}bare`); await d.empty(); await d.start(); await d.hover(200, 200); d.page('for (const t = Date.now(); Date.now() - t < 5000;);').catch(() => {}); await sleep(200);
    { await d.mouse('mouseDown', 200, 200); await d.mouse('mouseUp', 200, 200); await sleep(3400); check('a page that doesn’t answer: it says so, and copies nothing', !(await d.open()) && /Couldn’t capture this page/.test(await d.toast()) && await clipboard.readText() === 'nothing yet', [await d.open(), await d.toast()]); await sleep(1800); }
    { await d.empty(); await d.start(); const m = await d.click(200, 200); check('   and works again once it answers', !!m); }

    /* a private window, an installed site */
    const priv = await openPrivate(w), p = driver(priv); await p.go(base); await p.empty(); await p.start();
    { const m = await p.click(...await p.at('#small')); check('a private window', m && corners(m) && near(m.px(m.width >> 1, m.height >> 1), [200, 30, 30]), m && [m.width, m.height]); }
    priv.close(); await sleep(600);
    await d.go(`${base}app`); await js('openInstallSheet(); 0'); for (let i = 0; i < 40 && await js("$('#app-install').disabled"); i++) await sleep(100);
    await d.start(); check('nothing over a window of Kona’s own', !(await d.open()));
    const known = new Set(BrowserWindow.getAllWindows()); await js("$('#app-install').click(); 0");
    let appWin; for (let i = 0; i < 80 && !appWin; i++) { appWin = BrowserWindow.getAllWindows().find((x) => !known.has(x) && x.webContents.getURL().includes('index.html')); await sleep(100); }
    await sleep(3000);
    if (!appWin) check('an installed site', false, 'its window did not open');
    else { const a = driver(appWin); a.g = await a.guest(); await a.empty(); await a.start(); const m = await a.click(200, 200); check('an installed site', m && near(m.px(5, 5), [34, 68, 102]), m && [m.width, m.height]); }
    await js("Promise.all(installedApps.map((x) => api.apps.uninstall(x.id))).then(() => 0)"); await sleep(500);

    const written = files().filter((f) => !filesBefore.includes(f) && fs.statSync(f, { throwIfNoEntry: false })?.size); // empty ones are Chromium's: it leaves them with no capture at all
    check('no picture was written to the disk', !written.length, written.map((f) => [path.basename(f), fs.statSync(f).size, fs.readFileSync(f).subarray(0, 24).toString('latin1')]));
    check('no error in the interface', !(await js('__errors')), await js('__errors'));
  } catch (err) { console.log('R FAIL', err.stack); failed++; } finally {
    if (before !== null) await clipboard.writeText(before).catch(() => {});
    console.log(failed ? `R ${failed} FAILED` : 'R all ok');
    app.exit(failed ? 1 : 0);
  }
});
