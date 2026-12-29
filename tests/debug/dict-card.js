// The info card on a right click: its definition page (like Kindle's dictionary) on selected words, against the real Wiktionary and Wikipedia.
// Then its font page ("Identify font"), its color page ("Identify color") and the keyboard in it, against local pages only.
// Needs internet. Screenshots: tests/output-windows/dict-card/ of the copied app (%LOCALAPPDATA%\Kona-dev\app-test).  KONA_ONLY=font skips the dictionary part, KONA_ONLY=tabs runs the tabs alone, KONA_ONLY=why the failure and “See why”, KONA_ONLY=font-card copying from the font page and Google Fonts (the real site too), KONA_ONLY=color the colors read, KONA_ONLY=color-card their card, KONA_ONLY=image the image page, KONA_ONLY=save saving it as PNG and JPG, KONA_ONLY=keys the keyboard, KONA_ONLY=real the colors and the contrast of real sites, KONA_ONLY=real-image the images of real sites, KONA_ONLY=loupe the loupe, KONA_ONLY=contrast the contrast of selected text, KONA_ONLY=guide the Style guide, KONA_ONLY=real-guide the Style guide of real sites. KONA_SCALE=1.25 runs at another display scale.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http'); const { spawn } = require('child_process');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-dict-${process.pid}`);
const { app, BrowserWindow, clipboard, dialog, nativeImage, session, webContents } = require('electron');
if (process.env.KONA_SCALE) app.commandLine.appendSwitch('force-device-scale-factor', process.env.KONA_SCALE);
require('../../main/main.js');
const openPrivate = require('../fixtures/private-window');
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
/* Fonts as Google serves them: static files, whose weights may have a font of their own, and variable ones. */
const SERVED = [['Open Sans', 600], ['Poppins', 400], ['Poppins', 600], ['Lato', 300], ['Lato', 900], ['Roboto', 500], ['Noto Sans JP', 500], ['Bebas Neue', 400], ['DM Sans', 500], ['Archivo', 900]];
const GOOGLE = `<!doctype html><html><head><meta charset="utf-8"><title>Served by Google</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${[...new Set(SERVED.map(([f]) => f))].map((f) => `family=${f.replace(/ /g, '+')}:wght@${SERVED.filter(([g]) => g === f).map(([, w]) => w).join(';')}`).join('&')}"></head><body style="margin:200px 60px 900px">
${SERVED.map(([f, w], i) => `<p><span id="g${i}" style="font:${w} 20px '${f}',Impact">Words drawn by Google</span></p>`).join('')}</body></html>`;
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
/* Colors: every block has a known one. The glyph █ fills its box, so a click on the "text" lands on ink. */
const COLORS = (other) => `<!doctype html><html><head><meta charset="utf-8"><title>Colors</title><style>
body{margin:0;height:3000px;background:#123456;font:900 60px/80px Arial} body > *{position:absolute;left:60px} .t{color:#c81e1e;background:#fafad2}
</style></head><body><div id="flat" style="top:0;width:200px;height:60px"></div>
<div id="text" class="t" style="top:80px">████</div><a id="link" class="t" href="/x" style="top:180px;color:#0a7d3c">████</a>
<img id="img" width="200" height="80" style="top:280px" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='80'><rect width='200' height='80' fill='%23ff8800'/></svg>">
<div id="mix" style="top:380px;width:200px;height:80px;background:rgba(255,255,255,.5)"></div>
<video id="video" muted style="top:480px;width:200px;height:80px"></video>
<div id="own" class="t" style="top:80px;left:400px">████</div><div id="host" style="top:180px;left:400px"></div>
<canvas id="grid" style="top:280px;left:400px"></canvas>
<iframe name="cross" src="${other}inner" style="top:80px;left:760px;width:300px;height:200px;border:0"></iframe>
<iframe name="bare" sandbox src="${other}inner" style="top:300px;left:760px;width:300px;height:200px;border:0"></iframe>
<script>document.head.insertAdjacentHTML('beforeend', '<style>#own::selection{background:lime!important;color:blue!important}</style>');
document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<style>::selection{background:red;color:blue}</style><span id="deep" style="color:#c81e1e;background:#fafad2">████</span>';
const k = devicePixelRatio, g = document.querySelector('#grid'), x = g.getContext('2d'); g.width = 200; g.height = 100; g.style.width = 200 / k + 'px'; g.style.height = 100 / k + 'px';
const d = x.createImageData(200, 100); for (let i = 0; i < 20000; i++) d.data.set([i % 200, Math.floor(i / 200), 77, 255], i * 4); x.putImageData(d, 0, 0);
const c = document.createElement('canvas'); c.width = 200; c.height = 80; const y = c.getContext('2d'); setInterval(() => { y.fillStyle = '#7f3fbf'; y.fillRect(0, 0, 200, 80); }, 40); const v = document.querySelector('#video'); v.srcObject = c.captureStream(25); v.play();</script></body></html>`;
/* No background at all: the capture is see-through there. And words for Live Text to find. */
const BARE = `<!doctype html><meta charset="utf-8"><style>body{height:900px;margin:0} div,canvas{position:absolute;left:60px}</style><div id="half" style="top:200px;width:200px;height:80px;background:rgba(255,0,0,.5)"></div><canvas id="words" width="600" height="140" style="top:320px"></canvas>
<script>const c = document.querySelector('#words').getContext('2d'); c.fillStyle = '#ffd60a'; c.fillRect(0, 0, 600, 140); c.fillStyle = '#111'; c.font = '700 80px Arial'; c.fillText('Mountain', 40, 100);</script>`;
/* Contrast: each text has a known pair. */
const CONTRAST = (other) => `<!doctype html><meta charset="utf-8"><title>Contrast</title><style>body{margin:0;height:1600px;background:#fff;font:16px/24px Arial;color:#000} p{margin:0 0 14px 60px;width:max-content;max-width:420px}</style>
<p id="best">Black words on a white page</p><p id="good" style="color:#767676">Gray words that just pass</p><p id="low" style="color:#777">Gray words that just fail</p>
<p id="large" style="color:#777;font-size:24px">Large words</p><p id="bold" style="color:#777;font:bold 19px Arial">Large bold words</p>
<p id="alpha" style="color:rgba(0,0,0,.5)">See-through words</p><p id="faded" style="opacity:.5">Faded words</p><p id="modern" style="color:oklch(0% 0 0 / .5)">Modern see-through words</p>
<p id="fancy" style="background:#123456;color:#fff;text-shadow:0 2px 3px red;font-weight:900;padding:4px 8px"><u>Underlined words with a shadow</u></p>
<p id="tight" style="background:#123456;color:#ffcc00;font:20px/20px Arial;padding:0">Words in a tight box</p>
<p id="varies" style="width:400px;background:linear-gradient(90deg,#fff,#fff 60%,#999);color:#555;padding:6px 0">Words that run over a background that changes a lot</p>
<p id="torn" style="width:400px;background:linear-gradient(90deg,#fff,#777,#000);color:#888;padding:6px 0">Words that run over a background that changes a lot</p>
<p id="clip" style="background:linear-gradient(90deg,red,blue);-webkit-background-clip:text;color:transparent;font-size:30px;line-height:40px">Gradient words</p>
<p id="group" style="opacity:.6;background:#fee;color:#a00">Faded with its box</p>
<p id="boxed" style="opacity:.6;position:relative"><i style="position:absolute;inset:0;background:#fdd;z-index:-1"></i>Faded with a layer</p><svg id="chart" opacity=".5" style="position:absolute;top:720px;left:700px" width="300" height="40"><rect width="300" height="40" fill="black"/><text id="label" x="10" y="26" fill="white">Faded with a shape</text></svg><svg style="position:absolute;top:770px;left:700px" width="300" height="40"><rect width="300" height="40" fill="#123456"/><text id="plain" x="10" y="26" fill="#ffcc00">Over a shape</text></svg><svg style="position:absolute;top:820px;left:700px" width="300" height="40"><rect width="300" height="40" fill="#123456"/><text id="under" x="10" y="26" fill="#ffcc00">Under a clear shape</text><rect x="75" width="225" height="40" fill="transparent"/></svg><p id="animated" style="text-shadow:0 0 4px #000;transition:all 5s">Shadow and transitions</p>
<div id="scroll" style="margin-left:60px;height:60px;width:300px;overflow:auto;background:#fff"><pre id="long" style="margin:0;font:16px/20px Arial">${'A line of a very long text\n'.repeat(400)}</pre></div>
<iframe name="dim" src="${other}incontrast" style="position:absolute;top:540px;left:700px;width:420px;height:100px;border:0;opacity:.5"></iframe>
<div style="position:absolute;top:660px;left:700px;width:420px;height:40px;overflow:hidden;background:#000"><iframe name="cut" src="${other}incontrast" style="display:block;margin-top:-22px;width:420px;height:100px;border:0"></iframe></div>
<style>#own::selection{background:lime!important;color:blue!important}</style><p id="own" style="color:#c81e1e">Words with selection colors</p>
<p>Two <b id="part" style="color:#c00000;font-weight:400">red words</b> inside black ones</p><div id="host" style="margin-left:60px"></div>
<p id="subtle" style="background:linear-gradient(90deg,#fff 55%,#f3f3f3 55%);color:#000;padding:6px 0">Words over white and light gray</p>
<p id="edge" style="background:linear-gradient(90deg,#fff 55%,#f3f3f3 55%);color:#767676;padding:6px 0">Gray words that fail on the darker side</p>
<p id="partial" style="position:relative">Words partly under a layer on the right<i style="position:absolute;top:0;right:0;bottom:0;width:80px;background:#123456"></i></p>
<p id="ghost" style="position:relative">Words under a click-through layer<i style="position:absolute;inset:0;background:rgba(0,0,0,.4);pointer-events:none"></i></p>
<p id="hidden-scrim" style="position:relative">Words under a hidden scrim<i style="position:absolute;inset:0;background:rgba(0,0,0,.4);opacity:0;pointer-events:none"></i></p>
<style>#fade-own{position:relative}#fade-own::after{content:"";position:absolute;top:0;right:0;bottom:0;width:60px;background:linear-gradient(90deg,transparent,#123456);pointer-events:none}
#accent-bar{position:relative;padding-left:14px}#accent-bar::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:#123456}
#card-scrim,#card-bg{position:relative;isolation:isolate}#card-scrim::after,#card-bg::after{content:"";position:absolute;inset:0;border:1px solid #ccc;pointer-events:none}#card-bg::before{content:"";position:absolute;inset:0;background:#ffffff;z-index:-1}</style>
<p id="fade-own">Words with a fade pseudo-element on the right</p>
<p id="accent-bar">Words with a side accent bar that never touches the letters</p>
<div id="card-scrim"><p id="under-card-scrim">Words inside a bordered card under a scrim</p><i style="position:absolute;inset:0;background:rgba(0,0,0,.4);pointer-events:none"></i></div>
<div id="card-bg"><p id="over-card-bg">Words inside a card with a behind-text ::before background</p></div>
<div id="slot-host" style="background:#ffffff">Slotted words inside a web component</div>
<div id="slot-scrim" style="position:relative">Slotted words under a bordered card scrim</div>
<div id="slot-span-scrim" style="position:relative"><span>Slotted span under a shadow overlay</span></div>
<div id="shadow-direct" style="position:relative"></div>
<p id="multi-partial" style="position:relative;width:240px">First line is covered on the right and second line is completely clear<i style="position:absolute;top:0;right:0;width:60px;height:22px;background:#123456"></i></p>
<iframe name="cross" src="${other}incontrast" style="position:absolute;top:60px;left:700px;width:420px;height:200px;border:0"></iframe>
<iframe name="turned" src="${other}incontrast" style="position:absolute;top:300px;left:700px;width:420px;height:200px;border:0;transform:rotate(180deg)"></iframe>
<script>document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<span id="deep" style="background:#000;color:#0a7d3c">Words in a component</span>';
document.querySelector('#slot-host').attachShadow({ mode: 'open' }).innerHTML = '<div style="background:#ffffff"><slot></slot></div>';
document.querySelector('#slot-scrim').attachShadow({ mode: 'open' }).innerHTML = '<style>.c{position:relative}.c::after{content:"";position:absolute;inset:0;border:1px solid #ccc;pointer-events:none}</style><div class="c"><div style="background:#ffffff"><slot></slot></div><i style="position:absolute;inset:0;background:rgba(0,0,0,.4);pointer-events:none"></i></div>';
document.querySelector('#slot-span-scrim').attachShadow({ mode: 'open' }).innerHTML = '<div style="position:relative;background:#ffffff"><slot></slot><i style="position:absolute;inset:0;background:rgba(0,0,0,.4);pointer-events:none"></i></div>';
document.querySelector('#shadow-direct').attachShadow({ mode: 'open' }).innerHTML = 'Direct shadow root text<i style="position:absolute;inset:0;background:rgba(0,0,0,.4);pointer-events:none"></i>';</script>`;
const INCONTRAST = '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#663399;font:20px/60px Arial;color:#ffcc00}</style><span id="in">Words in a frame of another site</span>';
const INNER = '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#663399;font:900 60px/80px Arial;color:#ffcc00}</style><span id="in">████</span>';
/* Images: files of 301 × 201 (the SVGs, 64 × 32, or without a size), each under an address that says nothing, or lies. */
const IMAGES = {
  png: ['image/png', 'iVBORw0KGgoAAAANSUhEUgAAAS0AAADJCAIAAAD5I/OZAAAACXBIWXMAAAABAAAAAQBPJcTWAAACRUlEQVR4nO3TMQ0AMAzAsFUaf8jTYKSHjSBP5h0gdusAwIewgA+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+j5EHo+hJ4PoedD6PkQej6Eng+h50Po+RB6PoSeD6HnQ+h9OhcEICaCd3YAAAAASUVORK5CYII='],
  jpg: ['image/jpeg', '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYyLjExLjEwMAD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABNAAEBAAAAAAAAAAAAAAAAAAAABgEBAQEAAAAAAAAAAAAAAAAAAAYHEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgAyQEtAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8AiwEm38AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//2Q=='],
  webp: ['image/webp', 'UklGRtgAAABXRUJQVlA4IMwAAADQEACdASotAckAPpFIoU0lpCMiICgAsBIJaW7hdqlwAABPeCch77ZOQ99snIe+2TkPfbJyHvtk5D32ygZeLk5D32ycj/nk5D32ych9C+l2vFych78AQD32ych77ZjLT2ych77ZOcRFych77ZOREDych77ZOQ+A/S7Xi5OQ99uZfp7ZOQ99soGXi5OQ99scAAD+/1/XP/+A3XxbTL//7nA/7nA/7nA/jbgE5RlBwKY1GhSz4uu/PW/PW/PW/PW/PW/PW/PW/PW/PW/AAAA='],
  avif: ['image/avif', 'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAuAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAEtAAAAyQAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAA2bWRhdAoLAAAABDyzIP/5gEAyHxAAkAAAAKAAAIABxXim/2135N2g8jYoOYAm0e+3Ivo='],
  gif: ['image/gif', 'R0lGODlhLQHJAPcfMQAAACQAAEgAAGwAAJAAALQAANgAAPwAAAAkACQkAEgkAGwkAJAkALQkANgkAPwkAABIACRIAEhIAGxIAJBIALRIANhIAPxIAABsACRsAEhsAGxsAJBsALRsANhsAPxsAACQACSQAEiQAGyQAJCQALSQANiQAPyQAAC0ACS0AEi0AGy0AJC0ALS0ANi0APy0AADYACTYAEjYAGzYAJDYALTYANjYAPzYAAD8ACT8AEj8AGz8AJD8ALT8ANj8APz8AAAAVSQAVUgAVWwAVZAAVbQAVdgAVfwAVQAkVSQkVUgkVWwkVZAkVbQkVdgkVfwkVQBIVSRIVUhIVWxIVZBIVbRIVdhIVfxIVQBsVSRsVUhsVWxsVZBsVbRsVdhsVfxsVQCQVSSQVUiQVWyQVZCQVbSQVdiQVfyQVQC0VSS0VUi0VWy0VZC0VbS0Vdi0Vfy0VQDYVSTYVUjYVWzYVZDYVbTYVdjYVfzYVQD8VST8VUj8VWz8VZD8VbT8Vdj8Vfz8VQAAqiQAqkgAqmwAqpAAqrQAqtgAqvwAqgAkqiQkqkgkqmwkqpAkqrQkqtgkqvwkqgBIqiRIqkhIqmxIqpBIqrRIqthIqvxIqgBsqiRsqkhsqmxsqpBsqrRsqthsqvxsqgCQqiSQqkiQqmyQqpCQqrSQqtiQqvyQqgC0qiS0qki0qmy0qpC0qrS0qti0qvy0qgDYqiTYqkjYqmzYqpDYqrTYqtjYqvzYqgD8qiT8qkj8qmz8qpD8qrT8qtj8qvz8qgAA/yQA/0gA/2wA/5AA/7QA/9gA//wA/wAk/yQk/0gk/2wk/5Ak/7Qk/9gk//wk/wBI/yRI/0hI/2xI/5BI/7RI/9hI//xI/wBs/yRs/0hs/2xs/5Bs/7Rs/9hs//xs/wCQ/ySQ/0iQ/2yQ/5CQ/7SQ/9iQ//yQ/wC0/yS0/0i0/2y0/5C0/7S0/9i0//y0/wDY/yTY/0jY/2zY/5DY/7TY/9jY//zY/wD8/yT8/0j8/2z8/5D8/7T8/9j8//z8/yH/C05FVFNDQVBFMi4wAwEAAAAh+QQEBAAfACwAAAAALQHJAAAI/wAPCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv4ADCx5MuLDhw4gTK17MuLHjx5AjS55MubLly5gza97MubPnz6BDix5NurTp06hTq17NurXr17Bjy55Nu7bt27hz697Nu7fv38CDCx9OvLjx48iTK1/OvLnz59CjS59Ovbr169iza9/Ovbv37+DDi5cfT768+fPo06tfz769+/fw48ufT7++/fv48+vfz7+///8ABijggAQWaOCBCCao4IIMNujggxBGKOGEFFZo4YUYZqjhhhx26OGHIIYo4ogklmjiiSimqOKKLLbo4oswxijjjDTWaOONOOao44489ujjj0AGKeSQRBZp5JFIJqnkkkw26eSTUEYp5ZRUVmnllVhmqeWWewUEADs='],
  'liar.png': ['image/png', 'UklGRtgAAABXRUJQVlA4IMwAAADQEACdASotAckAPpFIoU0lpCMiICgAsBIJaW7hdqlwAABPeCch77ZOQ99snIe+2TkPfbJyHvtk5D32ygZeLk5D32ycj/nk5D32ych9C+l2vFych78AQD32ych77ZjLT2ych77ZOcRFych77ZOREDych77ZOQ+A/S7Xi5OQ99uZfp7ZOQ99soGXi5OQ99scAAD+/1/XP/+A3XxbTL//7nA/7nA/7nA/jbgE5RlBwKY1GhSz4uu/PW/PW/PW/PW/PW/PW/PW/PW/PW/AAAA='],
  svg: ['image/svg+xml', btoa('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><rect width="64" height="32" fill="teal"/></svg>')],
  'sizeless.svg': ['image/svg+xml', btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><rect width="24" height="12" fill="teal"/></svg>')],
};
const PICTURES = (other) => `<!doctype html><meta charset="utf-8"><title>Images</title><link rel="stylesheet" href="/sheet.css"><style>body{margin:0;height:1500px;background:#eee} body > *{position:absolute}</style>
${['png', 'jpg', 'webp', 'avif', 'gif', 'liar.png', 'svg', 'sizeless.svg'].map((n, i) => `<img id="${n.replace('.', '-')}" src="/i/${n}" style="left:${20 + i * 90}px;top:20px;width:80px">`).join('')}
<img id="dense" srcset="/i/png?1 1x, /i/png?125 1.25x, /i/png?2 2x" style="left:20px;top:100px;width:150px"><img id="boxed" src="/i/png?boxed" style="left:200px;top:100px;width:100px;height:40px;padding:9px;border:5px solid;box-sizing:content-box">
<img id="contain" src="/i/png?contain" style="left:350px;top:100px;width:200px;height:67px;object-fit:contain"><img id="cover" src="/i/png?cover" style="left:570px;top:100px;width:100px;height:60px;object-fit:cover">
<img id="turned" src="/i/png?turned" style="left:690px;top:100px;width:90px;height:60px;transform:rotate(90deg) scale(.5)">
<a href="/x" style="left:20px;top:220px;display:block"><img id="covered" src="/i/png?covered" style="width:90px;height:60px"><i style="position:absolute;inset:0"></i></a>
<img id="data" style="left:130px;top:220px;width:90px"><img id="blob" style="left:240px;top:220px;width:90px"><img id="huge" style="left:350px;top:220px;width:90px"><div id="shadow" style="left:460px;top:220px;width:90px;height:60px"></div>
<div id="back" style="left:570px;top:220px;width:90px;height:60px;background:url(/i/png?back)"></div><svg id="insvg" style="left:690px;top:220px" width="90" height="60"><image href="/i/png?insvg" width="90" height="60"/></svg>
<img id="broken" src="/i/none" style="left:20px;top:310px;width:60px;height:60px;background:#ccc"><img id="inline" style="left:130px;top:310px;width:90px" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='20' height='10'><rect width='20' height='10' fill='red'/></svg>"><img id="changed" src="/i/png?changed" style="left:240px;top:310px;width:90px">
<input type="image" id="button" src="/i/png?button" style="left:20px;top:400px;width:90px;height:90px;object-fit:contain">
<svg style="left:350px;top:400px" width="90" height="90"><image id="styled" href="/i/png?styled#part" style="width:90px;height:90px"/></svg><svg id="half" style="left:20px;top:500px" width="60" height="60"><image width="60" height="60"/></svg>
<iframe name="cross" src="${other}one" style="left:460px;top:310px;width:200px;height:120px;border:3px solid"></iframe><iframe name="same" src="/one" style="left:690px;top:310px;width:200px;height:120px;border:3px solid"></iframe>
<script>document.querySelector('#shadow').attachShadow({ mode: 'open' }).innerHTML = '<img src="/i/png?shadow" style="width:90px;height:60px">';
data.src = 'data:image/png;base64,${IMAGES.png[1]}'; const bytes = Uint8Array.from(atob('${IMAGES.png[1]}'), (c) => c.charCodeAt()); blob.src = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
const long = new Uint8Array(2400000); long.set(bytes); let text = ''; for (let i = 0; i < long.length; i += 30000) text += String.fromCharCode(...long.subarray(i, i + 30000)); huge.src = 'data:image/png;base64,' + btoa(text);</script>`;
const ONE = '<!doctype html><style>body{margin:0}</style><img id="in" src="/i/webp?in" style="margin:20px;width:120px">';
/* The Style guide: how many elements use each color is written next to it. #EE00EE must never be listed. */
const GUIDE = (here, near, other) => `<!doctype html><meta charset="utf-8"><title>Style guide</title><style>body{margin:0;background:#FAFAFA;color:#111111;font:16px Arial} p{margin:0 0 6px 300px} @font-face{font-family:"Site brand";src:url(/font-brand);font-weight:100 900} .r{color:#C81E1E;font:650 20px 'Site brand',serif} .c{width:200px;height:20px;margin:0 0 4px 300px;background:#0A7D3C80;border:2px solid #123456} .m{width:9px;height:9px;margin-left:300px}
.no,.no *{color:#EE00EE;background:#EE00EE} .i::before{content:"\\2605";color:#B8860B}</style>
<p>Dark</p>${'<p class="r">Red words</p>'.repeat(7)}${'<div class="c"></div>'.repeat(6)}<p style="color:#C81E1F">Nearly red</p><p><a href="/guide2" id="go" style="color:#0000EE">Another page</a></p>
<p><svg width="20" height="20" style="color:#008080"><path fill="currentColor" d="M0 0h20v20"/></svg> <i class="i"></i><img alt="" width="90" height="40" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='90' height='40'><rect width='90' height='40' fill='%23EE00EE'/></svg>"></p>
<div class="no" style="display:none"><p>Hidden</p></div><div class="no" style="height:0;overflow:hidden"><p>Closed</p></div><div id="host"></div>
<iframe src="${here}inguide" style="margin-left:300px;border:0;height:60px"></iframe><iframe src="${near}inguide" style="border:0;height:60px"></iframe><iframe src="${here}inguide-apart" style="border:0;height:60px"></iframe><iframe src="${other}inguide-no" style="border:0;height:60px"></iframe>
<div style="height:2500px"></div>${Array.from({ length: 20 }, (_, i) => `<div class="m" style="background:rgb(${i}, 200, 90)"></div>`).join('')}
<script>document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<p style="color:#7F3FBF;margin-left:300px;font:18.25px Georgia">In a component</p>';</script>`;
const GUIDED = [['#C81E1E', 7], ['#0A7D3C80', 6], ['#123456', 6], ['#663399', 3], ['#FFCC00', 3], ...['#FAFAFA', '#111111', '#C81E1F', '#0000EE', '#008080', '#B8860B', '#7F3FBF'].map((c) => [c, 1])];
const GUIDE_FONTS = [['Inter', '650', '20 px', true], ['Arial', 'Regular 400', '16 px', true], ['Times New Roman', 'Regular 400', '16 px', true], ['Georgia', 'Regular 400', '18.3 px', true]]; // the star of .i too, in the font Windows has for it
const INGUIDE = (color) => `<!doctype html><style>body{margin:0;background:${color}}</style><p style="color:${color === '#EE00EE' ? color : '#FFCC00'}">In a frame</p>`;
/** Many elements, each with a style to work out: more than can be read in the time there is. */
const HUGE = `<!doctype html><title>Huge</title><style>body{margin:0;font:12px Arial} i{display:inline-block;border:1px solid #123456;color:#C81E1E;background:#FFCC00}</style><div id="all"></div>
<script>let h = ''; for (let i = 0; i < 320000; i++) h += '<i>a</i>'; document.querySelector('#all').innerHTML = h;</script>`;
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
/** A one-page PDF with real text in Times. */
function pdf() {
  const text = `BT /F1 28 Tf 72 780 Td 36 TL ${Array.from({ length: 20 }, (_, i) => `(Serendipity words on line ${i}) Tj T*`).join(' ')} ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>'];
  let out = '%PDF-1.4\n'; const at = objs.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return start; });
  const end = out.length;
  return `${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${end}\n%%EOF`;
}
let hits = 0; const asked = []; let finish; // the addresses, in order; ends the image left halfway
const server = http.createServer((req, res) => {
  hits++; asked.push(req.url);
  const face = FACES[req.url.slice(6)];
  res.setHeader('Cache-Control', 'no-store'); // anything the reading asked for again would reach the server
  if (req.url === '/sheet.css') { res.writeHead(200, { 'Content-Type': 'text/css' }); res.end('#sys { color: #222; }'); return; }
  if (req.url.startsWith('/font-') && face) { res.writeHead(200, { 'Content-Type': 'font/ttf' }); res.end(typeof face === 'function' ? face() : face); return; }
  if (req.url === '/a.pdf') { res.writeHead(200, { 'Content-Type': 'application/pdf' }); res.end(pdf()); return; }
  const image = IMAGES[req.url.match(/^\/i\/([^?]+)/)?.[1]];
  if (req.url.startsWith('/i/')) { res.writeHead(image ? 200 : 404, { 'Content-Type': image?.[0] || 'text/plain' }); const file = image && Buffer.from(image[1], 'base64');
    if (/half$/.test(req.url)) { res.write(file.subarray(0, 400)); finish = () => res.end(file.subarray(400)); } else res.end(file); return; }
  if (req.url === '/inguide-apart') res.setHeader('Origin-Agent-Cluster', '?1'); // the same site, but may get a process of its own
  res.writeHead(200, { 'Content-Type': 'text/html' });
  const port = server.address().port, sites = [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`];
  res.end(req.url === '/fonts' ? FONTS : req.url === '/google' ? GOOGLE : req.url === '/text' ? TEXT : req.url.startsWith('/nest?') ? NEST(req.url.slice(6)) : req.url === '/frames' ? FRAMES(...sites) : req.url === '/colors' ? COLORS(sites[1]) : req.url === '/inner' ? INNER : req.url === '/bare' ? BARE : req.url === '/contrast' ? CONTRAST(sites[1]) : req.url === '/incontrast' ? INCONTRAST : req.url === '/images' ? PICTURES(sites[1]) : req.url === '/one' ? ONE : req.url === '/guide' ? GUIDE(sites[0], `http://127.0.0.1:${siblingServer.address().port}/`, sites[1]) : req.url === '/guide2' ? INGUIDE('#345678') : req.url.startsWith('/inguide') ? INGUIDE(req.url.endsWith('-no') ? '#EE00EE' : '#663399') : req.url === '/huge' ? HUGE : PAGE);
});
const siblingServer = http.createServer((req, res) => server.emit('request', req, res)); // the same site, another origin
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${JSON.stringify(detail)}`); };

app.whenReady().then(async () => {
  // no part needs this long: a window left open would be in the way
  setTimeout(() => { console.log('R FAIL the script stopped halfway'); app.exit(1); }, ['font-card', 'image', 'save', 'real-image', 'color', 'color-card', 'keys', 'why', 'real', 'loupe', 'contrast', 'guide', 'real-guide'].includes(process.env.KONA_ONLY) ? 150000 : 900000);
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r)); await new Promise((r) => siblingServer.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}/`;
    let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
    await sleep(3500);
    const js = (c) => wc.executeJavaScript(c);
    const WATCH = `window.__errors = ''; addEventListener('error', (e) => { window.__errors += e.message + ' | '; });`; let mainErrors = '';
    await js(`settings.sounds = false; ${WATCH} navigate(active(), ${JSON.stringify(base)}); 0`);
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
    const ONLY = process.env.KONA_ONLY;
    if (!ONLY) {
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
    let blurs = 0; win.on('blur', () => blurs++);
    win.on('blur', () => console.log('R the window lost the focus: the menu closes, and the next result is not to be trusted'));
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
    const key = async (keyCode, modifiers = []) => { wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); if (keyCode === 'Return') wc.sendInputEvent({ type: 'char', keyCode: '\r' }); wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(60); };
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
    const shown = () => js(`dictEl.classList.contains('show') ? [...dictEl.querySelectorAll('.cd-page.on :is(dd, .cf-fail, .cc-formats .cc-value, .cc-head .cc-value, .cc-head ~ .cc-copy .cc-value)')].filter((x) => !x.closest('[hidden]')).map((x) => x.textContent) : []`);
    const FAIL = 'Couldn’t identify this font';
    /** Chooses the item with the mouse, and what the card then shows. */
    const choose = async (wait = 4500, item = 'Identify font') => {
      const p = await js(`(() => { const el = [...menuEl.querySelectorAll('.ctx-item')].find((x) => x.textContent.trim() === tl(${JSON.stringify(item)})); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + 40, y: r.y + r.height / 2 }; })()`);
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

    /* ───────────── Tabs ───────────── */
    /** What the card shows: its tabs, the active one, the page in view. */
    const state = () => js(`(() => { const on = dictEl.classList.contains('show'), tabs = [...dictEl.querySelectorAll('[role=tab]')].filter((b) => b.checkVisibility());
      return { on, tabs: on ? tabs.map((b) => b.textContent) : [], active: on ? tabs.find((b) => b.getAttribute('aria-selected') === 'true')?.textContent || '' : '', page: on ? (dictEl.querySelector('.cd-page.on') || dictEl).innerText.replace(/\\s+/g, ' ') : '', say: dictSay.textContent.replace(/\\s+/g, ' ') }; })()`);
    const at = (name) => js(`(() => { const b = [...dictEl.querySelectorAll('[role=tab]')].find((x) => x.textContent === ${JSON.stringify(name)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const tab = async (name, wait = 600) => { const p = await at(name); if (!p) return; wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x), y: Math.round(p.y) }); await sleep(40); mouse(wc, p.x, p.y); await sleep(wait); };
    /** Nothing in the card paints over its glass, but the active tab's see-through pill. */
    const clear = () => js(`[...dictEl.querySelectorAll('*')].every((el) => { const c = getComputedStyle(el).backgroundColor; return c === 'rgba(0, 0, 0, 0)' || (el.matches('[aria-selected=true]') && +c.match(/, ([\\d.]+)\\)$/)?.[1] < .2); })`);
    const until = async (f, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(40)) if (await f()) return true; return false; };
    const ARIAL = ['Arial', 'Regular 400', '18 px'];
    const isDef = (s) => s.active === 'Definition' && /serendipity.*Wiktionary/i.test(s.page);
    const isFont = (s) => s.active === 'Font' && /Arial.*18 px/.test(s.page);
    async function tabsPart() {
      await open(base);
      await js(`window.__define = dictLookup; window.__late = 0; dictLookup = async (...a) => { const c = await __define(...a); await new Promise((r) => setTimeout(r, __late)); return c; }; 0`);
      await highlightBar();
      await js('getSelection().removeAllRanges(); 0');

      spy.commands = spy.attach = spy.detach = 0;
      await lookUp('#w1'); let s = await state();
      check('a definition opens on its tab, with the three tabs', isDef(s) && `${s.tabs}` === 'Definition,Font,Color', s);
      check('and reads no font', spy.attach === 0 && spy.commands === 0, spy);
      const menu = await menuBox(), card0 = await cardBox();
      await js('window.__sfxLog = []; settings.sounds = true; 0');
      await tab('Font'); s = await state();
      const heard = await js('settings.sounds = false; window.__sfxLog'); const card1 = await cardBox();
      check('a click on “Font” shows the font', isFont(s), s); is('with its three values', await shown(), ARIAL);
      is('tick on hover, select on the switch', heard, ['tick', 'select']);
      check('the menu doesn’t move, and the card keeps its sides and its bottom', `${await menuBox()}` === `${menu}` && card0[3] < menu[1] && [0, 2, 3].every((i) => card0[i] === card1[i]) && card1[1] > card0[1], [menu, card0, card1]);
      check('the menu keeps the keyboard', await js('document.activeElement === menuEl && ctx.open'));
      const read = spy.commands;
      await js('window.__sfxLog = []; settings.sounds = true; 0');
      await key('Left'); await sleep(500); const left = await state(); await key('Left'); await key('Right'); await sleep(500); const right = await state();
      check('← and → switch tabs', isDef(left) && isFont(right), [left, right]);
      is('with the sound, only when the tab changes', await js('settings.sounds = false; window.__sfxLog'), ['select', 'select']);
      check('the font is read once per menu', read > 0 && spy.commands === read && spy.attach === 1 && tidy(), spy);
      check('back at the same place', `${await cardBox()}` === `${card1}`, await cardBox());
      await key('Left'); await sleep(400); await key('Down'); const one = await js('ctx.sel'); await key('Down'); const two = await js('ctx.sel'); await key('Up');
      check('↑ and ↓ still move in the menu, not between tabs', one >= 0 && two !== one && (await js('ctx.sel')) === one && isDef(await state()));
      for (let i = 0; i < 12 && (await js('ctx.items[ctx.sel]?.label')) !== 'Identify font'; i++) await key('Down');
      await key('Return'); await sleep(500);
      check('Enter on “Identify font” goes to “Font”', isFont(await state()) && (await js('ctx.open')) && spy.commands === read);
      const b = await at('Definition'); await esc(); check('Esc closes it all', !(await js('ctx.open')) && !(await state()).on && !!b);
      await lookUp('#w1'); is('the item chosen with the mouse goes to “Font” too', await choose(), ARIAL); await sleep(400); check('with the tabs', isFont(await state())); await tab('Definition'); check('and back', isDef(await state())); await esc();
      await lookUp('#w2'); s = await state(); check('a Wikipedia summary has the tabs too', s.active === 'Definition' && /Wikipedia/.test(s.page) && s.tabs.length === 3, s); await esc();

      // no definition: no tab for it
      await lookUp('#long', 600); await choose(); await key('Left'); await sleep(200); s = await state();
      check('without a definition, no tab for it', `${s.tabs}` === 'Font,Color' && /Arial/.test(s.page) && !/Definition/.test(s.say), s); await shot('tabs-none'); await esc();

      // who arrives first
      await js('__late = 1800; 0'); await lookUp('#w1', 0); const early = await choose(); await sleep(300); const alone = await state(), solo = await cardBox();
      await until(async () => (await state()).tabs.length === 3); s = await state(); const grown = await cardBox();
      check('a definition that arrives later adds its tab and “Font” stays', early.length === 3 && alone.tabs.length === 2 && isFont(s) && grown[3] === solo[3], [alone, s, solo, grown]);
      await tab('Definition'); check('and it is there', isDef(await state())); await esc();
      const watch = () => js(`window.__seen = []; window.__look = setInterval(() => { const p = dictEl.classList.contains('show') && (dictEl.querySelector('.cd-page.on') || dictEl).innerText.slice(0, 12); if (p && p !== __seen.at(-1)) __seen.push(p); }, 10); 0`);
      const seen = () => js('clearInterval(__look); __seen');
      await js('__late = 700; 0'); spy.delay = 150; await lookUp('#w1', 0); await watch(); await choose(6000); await sleep(400); let saw = await seen(); s = await state();
      check('one that arrives while the font is being read doesn’t show up', isFont(s) && saw.length === 1 && s.tabs.length === 3, [saw, s]); await esc();
      await js('__late = 0; 0');
      for (const [keys, end] of [[['Right', 'Left'], isDef], [['Right', 'Left', 'Right'], isFont], [['Right', 'Left', 'Right', 'Left'], isDef]]) {
        await lookUp('#w1', 500); const from = spy.attach; spy.delay = 80; await watch(); for (const k of keys) await key(k);
        const marked = (await state()).active, busy = guest.debugger.isAttached(); await until(() => !guest.debugger.isAttached()); await sleep(600); saw = await seen(); s = await state();
        check(`${keys.join(', ')} with the font pending ends on the last one`, busy && end(s) && marked === s.active && saw.length === (end === isFont ? 2 : 1) && spy.attach === from + 1, [marked, s, saw]); await esc();
      }
      spy.delay = 0;
      await lookUp('#w1', 500); spy.delay = 100; await key('Right'); await esc(); await sleep(2500);
      check('a font that arrives after the menu closed is dropped', !(await state()).on && tidy()); spy.delay = 0;

      // the transition, frame by frame
      /** Switches with the key and follows the card for half a second. */
      const film = async (k) => { await js(`window.__film = []; (() => { const t0 = performance.now(), [d, f] = dictEl.querySelectorAll('.cd-page'); const step = () => { const r = dictEl.getBoundingClientRect(), s = getComputedStyle(dictEl); __film.push({ top: r.top, bottom: r.bottom, left: r.left, h: dictEl.querySelector('.cd-view').offsetHeight, d: d.getBoundingClientRect().left - r.left, f: f.getBoundingClientRect().left - r.left, glass: [s.backgroundColor, s.backdropFilter, s.opacity, s.transform].join(' ') }); if (performance.now() - t0 < 600) requestAnimationFrame(step); }; step(); })(); 0`); await key(k); await sleep(800); return js('__film'); };
      const spread = (v) => Math.max(...v) - Math.min(...v);
      const between = (film, key) => { const a = film[0][key], z = film.at(-1)[key]; return film.filter((x) => Math.abs(x[key] - a) > 1 && Math.abs(x[key] - z) > 1).length; };
      await lookUp('#w1', 500); await key('Right'); await sleep(600); await key('Left'); await sleep(600);
      const go = await film('Right'), come = await film('Left');
      check('the pages slide toward the chosen tab and back', go[0].f > 250 && go.at(-1).f === 0 && go.at(-1).d < -250 && come.at(-1).d === 0 && between(go, 'f') > 3 && between(come, 'd') > 3, [go.length, between(go, 'f'), between(come, 'd')]);
      check('the height follows, growing up from a still bottom', between(go, 'h') > 3 && between(come, 'h') > 3 && go[0].h > go.at(-1).h && spread([...go, ...come].map((x) => x.bottom)) < 1 && spread([...go, ...come].map((x) => x.left)) < 1, [go[0], go.at(-1), spread(go.map((x) => x.bottom))]);
      check('the glass is the same in every frame', new Set([...go, ...come].map((x) => x.glass)).size === 1, go[0].glass);
      for (let i = 0; i < 9; i++) { await js(`dictEl.querySelectorAll('[role=tab]')[${(i + 1) % 2}].click(); 0`); await sleep(45); }
      await sleep(700); s = await state();
      const rest = await js(`(() => { const p = [...dictEl.querySelectorAll('.cd-page')], on = dictEl.querySelector('.cd-page.on'); return { visible: p.filter((x) => getComputedStyle(x).visibility === 'visible').length, x: on.getBoundingClientRect().left - dictEl.getBoundingClientRect().left, gap: dictEl.querySelector('.cd-view').offsetHeight - on.offsetHeight, running: dictEl.getAnimations({ subtree: true }).length }; })()`);
      check('fast switching leaves nothing behind', isFont(s) && rest.visible === 1 && rest.x === 0 && Math.abs(rest.gap) <= 1 && !rest.running, [s, rest]); await esc();
      const media = async (name, value) => { if (!wc.debugger.isAttached()) wc.debugger.attach('1.3'); await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: value ? [{ name, value }] : [] }); await sleep(200); };
      await media('prefers-reduced-motion', 'reduce'); await lookUp('#w1', 500); await key('Right'); await sleep(400); await key('Left'); await sleep(400); const still = await film('Right');
      check('with less motion asked for, no slide', (await js(`matchMedia('(prefers-reduced-motion: reduce)').matches`)) && isFont(await state()) && between(still, 'f') <= 1 && between(still, 'h') <= 1 && between(still, 'd') <= 1 && /^Font tab\. Font Arial/.test((await state()).say), [['f', 'h', 'd'].map((k) => between(still, k)), await state(), still[0], still.at(-1)]); await esc();
      await media('forced-colors', 'active'); await lookUp('#w1', 500); await key('Right'); await sleep(600);
      const looks = await js(`[...dictEl.querySelectorAll('[role=tab]')].map((x) => { const c = getComputedStyle(x); return c.backgroundColor + ' ' + c.color; })`);
      check('high contrast tells the active tab', (await js(`matchMedia('(forced-colors: active)').matches`)) && looks[0] !== looks[1], looks); await shot('tabs-contrast'); await esc();
      await media(); wc.debugger.detach();

      // under the menu: the top stays
      await guest.executeJavaScript(`document.body.style.marginBottom = '2000px'; scrollTo(0, document.querySelector('#w1').getBoundingClientRect().top + scrollY - 30); 0`); await sleep(200);
      await lookUp('#w1', 900); const low = [await cardBox(), await menuBox()]; await tab('Font'); const low2 = await cardBox();
      check('under the menu, its top stays', low[0][1] > low[1][3] && low2[1] === low[0][1] && low2[0] === low[0][0] && low2[3] < low[0][3] && isFont(await state()), [...low, low2]); await esc();
      await guest.executeJavaScript('scrollTo(0, 0); 0'); await sleep(200);

      // a font page taller than the definition
      await guest.executeJavaScript(`document.querySelector('#w1').style.cssText = "font-family:'Site long'"; const f = document.createElement('style'); f.textContent = '@font-face{font-family:"Site long";src:url(/font-long)}'; document.head.append(f); document.fonts.load("18px 'Site long'").then(() => 0)`); await sleep(300);
      await lookUp('#w1', 900); const was = await cardBox(); await tab('Font', 900); const tall = await cardBox(), edge = await menuBox(); s = await state();
      check('a long font name stays in the window, off the menu and the word', /Extraordinarily/.test(s.page) && tall[1] >= 0 && tall[3] === was[3] && tall[3] < edge[1], [was, tall, edge]); await shot('tabs-long'); await esc();
      await guest.executeJavaScript(`document.querySelector('#w1').style.cssText = ''; 0`);

      // what a screen reader is told
      app.setAccessibilitySupportEnabled(true); await sleep(1500); const ears = await listen();
      await lookUp('#w1', 900); await key('Right'); await sleep(900); await key('Left'); await sleep(900); await esc();
      ears.stop(); const said = ears.said;
      check('a screen reader is told the active tab and its page', said.some((x) => /Definition tab.*serendipity/i.test(x)) && said.some((x) => /Font tab.*Arial/.test(x)) && !said.some((x) => /Definition Font/.test(x)), said);
      await lookUp('#w1', 900); await key('Right'); await sleep(600);
      const tree = await (async () => { wc.debugger.attach('1.3'); await wc.debugger.sendCommand('Accessibility.enable'); const { nodes } = await wc.debugger.sendCommand('Accessibility.getFullAXTree'); wc.debugger.detach();
        return nodes.filter((n) => ['tab', 'tablist', 'tabpanel'].includes(n.role?.value)).map((n) => [n.role.value, n.name?.value, n.properties?.find((p) => p.name === 'selected')?.value.value].filter((v) => v !== undefined && v !== '').join(' ')); })();
      is('and finds a tab list, with one page', tree.sort(), ['tab Color false', 'tab Definition false', 'tab Font true', 'tablist', 'tabpanel Font']); await esc();
      app.setAccessibilitySupportEnabled(false); await sleep(300);

      // languages
      for (const [lang, want] of [['pt-BR', ['Definição', 'Fonte', 'Cor']], ['es', ['Definición', 'Fuente', 'Color']]]) {
        await js(`setLanguage('${lang}'); 0`); await sleep(400); await lookUp('#w1', 2500); await key('Right'); await sleep(500); s = await state();
        check(`tabs in ${lang}`, `${s.tabs}` === `${want}` && s.active === want[1] && s.say.includes(want[1]) && !/tab\b/.test(s.say), s); await esc();
      }
      await js(`setLanguage('en'); 0`); await sleep(300);

      // the glass, both tabs and halfway, over something to see through
      await guest.executeJavaScript(`document.body.style.background = 'repeating-linear-gradient(45deg, #e33 0 40px, #fff 40px 80px, #26c 80px 120px)'; 0`);
      const theme0 = await js('settings.theme');
      for (const theme of ['light', 'dark']) {
        await js(`settings.theme = '${theme}'; applyTheme(true); 0`); await sleep(700);
        await lookUp('#w1', 900); const look = async () => [...await js(`[menuEl, dictEl].map((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.backgroundImage, c.backdropFilter, c.boxShadow, c.opacity].join(' '); })`), await clear()];
        const a = await look(); await shot(`tabs-${theme}-definition`); await key('Right'); await sleep(500); const z = await look(); await shot(`tabs-${theme}-font`);
        await key('Left'); await js(`dictEl.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = 90; }); 0`); const mid = await look(); const moving = await js('dictEl.getAnimations({ subtree: true }).length');
        await shot(`tabs-${theme}-halfway`); await js(`dictEl.getAnimations({ subtree: true }).forEach((x) => x.finish()); 0`);
        check(`${theme}: the menu’s glass on both tabs and halfway`, [a, z, mid].every(([m, c, ok]) => m === c && ok && /blur/.test(c)) && moving > 1, [a, mid, moving]); await esc();
      }
      await js(`settings.theme = ${JSON.stringify(theme0)}; applyTheme(true); dictLookup = __define; 0`);
      const calm = await js('window.__errors'); check('no page errors with the tabs', !calm, calm);
    }
    async function highlightBar() {
      const bar = () => js(`noteBar.classList.contains('show')`);
      await js(`window.__bar = 0; new MutationObserver(() => { if (ctx.open && noteBar.classList.contains('show')) __bar++; }).observe(noteBar, { attributes: true, attributeFilter: ['class'] }); 0`);
      const p = await guest.executeJavaScript(`(() => { getSelection().removeAllRanges(); const b = document.querySelector('#w1').getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
      const pickWord = async () => { for (const clickCount of [1, 2]) for (const type of ['mouseDown', 'mouseUp']) guest.sendInputEvent({ type, ...p, button: 'left', clickCount }); };
      const menuHere = () => mouse(guest, p.x, p.y, 'right');
      await pickWord(); await sleep(700); check('selecting a word shows the highlight bar', await bar());
      menuHere(); await until(async () => (await state()).on); await sleep(400);
      check('a right click hides it', (await js('ctx.open')) && !(await bar()));
      const c = await cardBox(); mouse(wc, c[0] + 20, c[1] + 20); await sleep(400); const afterCard = await bar();
      await tab('Font'); const afterTab = await bar(); await choose(); await sleep(400);
      check('and it stays hidden after clicks on the card, a tab and “Identify font”', !afterCard && !afterTab && !(await bar()) && (await js('ctx.open')), [afterCard, afterTab]);
      // through the protocol, Chromium itself decides whether the press goes to the interface or to the page under it
      const spot = (await at('Definition')) || { x: 0, y: 0 }; let ups = 0; const count = (_e, m) => { if (m.type !== 'mouseMove') ups++; }; guest.on('before-mouse-event', count);
      wc.debugger.attach('1.3'); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type, ...spot, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); wc.debugger.detach(); await sleep(600);
      const ended = await state(); check('a click on a tab isn’t a click on the page', isDef(ended) && !(await bar()) && !ups && (await js('ctx.open')), { ended, ups }); guest.off('before-mouse-event', count);
      wc.send('notes:page', { id: guest.id, sel: { x: p.x - 40, y: p.y - 10, w: 80, h: 20 } }); await sleep(250);
      check('a late notice of the selection doesn’t bring it back', !(await bar()) && (await js('ctx.open'))); await esc();
      const came = []; await js('__bar = 0; 0');
      for (const gap of [0, 10, 20, 30, 40, 50, 60, 70, 80, 100, 130]) { mouse(guest, 600, 30); await sleep(250); await pickWord(); await sleep(gap); menuHere(); await sleep(500); if (!(await js('ctx.open'))) came.push(`${gap}: no menu`); if (await bar()) came.push(gap); await esc(); }
      check('nor does a right click right after the selection, at any pace', !came.length, { came, whileOpen: await js('__bar') });
      // the menu's own items
      const pick = async (label) => { mouse(guest, 600, 30); await sleep(250); await pickWord(); await sleep(400); menuHere(); await sleep(700); await js(`runItem(ctx.items.findIndex((i) => i.label === ${JSON.stringify(label)})); 0`); await sleep(900); };
      await pick('Highlight'); check('“Highlight” in the menu still works', (await js('notes.items.length')) === 1 && !(await bar()) && !(await js('ctx.open')), await js('notes.items.map((n) => n.text)'));
      await js(`notes.items.slice().forEach((n) => notes.remove(n.id)); 0`); await sleep(400);
      await pick('Add comment…'); check('“Add comment…” too', (await js('notes.items.length')) === 1 && (await js(`noteCard.classList.contains('show') && noteCard.contains(document.activeElement)`)) && !(await bar()));
      await js(`closeNoteCard(false); notes.items.slice().forEach((n) => notes.remove(n.id)); 0`); await sleep(400);
      mouse(guest, 600, 30); await sleep(250); await pickWord(); await sleep(700); check('a new selection shows the bar again', await bar()); mouse(guest, 600, 30); await sleep(300);
    }

    /** Opens a PDF, alone or in a page, and right clicks on text selected in it. Only the protocol's mouse selects in the viewer. */
    async function openPdf(inside, select = true) {
      await open(inside ? `${base}fonts` : `${base}a.pdf`);
      if (inside) await guest.executeJavaScript(`document.body.innerHTML = '<p>Words around</p><iframe src="/a.pdf" width="900" height="500"></iframe>'; scrollTo(0, 0); 0`);
      await sleep(4000);
      const [x, y] = inside ? [600, 410] : [Math.round(await js('active().wv.getBoundingClientRect().width / 2')), 250];
      const send = async (type, dx, dy, button = 'left', buttons = 0) => { await spy.real('Input.dispatchMouseEvent', { type, x: x + dx, y: y + dy, button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 }); };
      let text = ''; const told = (_e, p) => { text = p.selectionText; }; guest.on('context-menu', told);
      guest.debugger.attach('1.3');
      if (select) { await send('mousePressed', -130, -60); for (let k = 0; k <= 10; k++) { await send('mouseMoved', -130 + k * 26, -60 + k * 12, 'left', 1); await sleep(20); } await send('mouseReleased', 130, 60); }
      await sleep(400); await send('mousePressed', 0, 0, 'right'); await send('mouseReleased', 0, 0, 'right'); guest.debugger.detach(); await sleep(700);
      guest.off('context-menu', told);
      return text;
    }

    /* ───────────── Color page ───────────── */
    const NO_COLOR = 'Couldn’t read this page';
    const pickColor = (wait) => choose(wait, 'Identify color');
    /** Right clicks a point of the element (from its middle, in the page's pixels), with something selected or not, and reads its color. */
    const colorOf = async (sel, { select = null, keep = false } = {}) => {
      const p = await guest.executeJavaScript(`(() => { const find = (s) => document.querySelector(s) || document.querySelector('#host').shadowRoot.querySelector(s); getSelection().removeAllRanges();
        if (${JSON.stringify(select)}) getSelection().selectAllChildren(find(${JSON.stringify(select)})); const b = find(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.x + b.width / 2 - 10, y: b.y + b.height / 2 }; })()`);
      const zoom = guest.getZoomFactor(); await sleep(120);
      mouse(guest, p.x * zoom, p.y * zoom, 'right'); await sleep(450);
      const got = await pickColor(); if (!got.length) console.log('R no card', sel, JSON.stringify([p, await labels(), await state()])); if (!keep) await esc();
      return got[0];
    };
    /** What the person sees at a point of the page now. */
    const seen = async (x, y) => { const b = (await guest.capturePage({ x, y, width: 4, height: 4 })).toBitmap(); return [b[2], b[1], b[0]]; };
    const RED = '#C81E1E';
    async function colorPart() {
      await open(`${base}colors`); await sleep(1200);
      await rightClick('#text', { pick: null }); check('opening the menu captures nothing', !(await state()).on && (await labels()).includes('Identify color')); await esc();
      for (const [sel, want] of [['#flat', '#123456'], ['#text', RED], ['#link', '#0A7D3C'], ['#img', '#FF8800'], ['#mix', '#899AAB']]) is(`color of ${sel}`, await colorOf(sel), want);
      const film = (await colorOf('#video')).match(/\w\w/g).map((v) => parseInt(v, 16)); check('color of a video', [0x7f, 0x3f, 0xbf].every((v, i) => Math.abs(v - film[i]) <= 4), film);
      // the exact pixel: the canvas tells its own place
      const grid = await guest.executeJavaScript(`(() => { const b = document.querySelector('#grid').getBoundingClientRect(); return { x: b.x, y: b.y, k: devicePixelRatio }; })()`), exact = [];
      for (const [dx, dy] of [[0, 0], [3, 1], [17, 22], [50, 33], [63, 47], [101, 9]]) {
        mouse(guest, grid.x + dx, grid.y + dy, 'right'); await sleep(350); const got = (await pickColor())[1]; await esc();
        const [gx, gy, blue] = got.match(/\d+/g).map(Number), off = grid.k === 1 ? 0 : 1; // the click itself has no half pixels
        exact.push((Math.abs(gx - Math.round(dx * grid.k)) <= off && Math.abs(gy - Math.round(dy * grid.k)) <= off && blue === 77) || [dx, dy, got]);
      }
      check(`the exact pixel, at a scale of ${grid.k * 100}%`, exact.every((x) => x === true), exact);

      // selected text and marks stay out, and come back
      for (const sel of ['#text', '#link', '#img', '#own']) is(`${sel} selected with the whole page`, await colorOf(sel, { select: 'body' }), { '#text': RED, '#link': '#0A7D3C', '#img': '#FF8800', '#own': RED }[sel]);
      is('text in a component with selection colors of its own', await colorOf('#deep', { select: 'body' }), RED);
      await guest.executeJavaScript(`getSelection().selectAllChildren(document.querySelector('#text')); 0`); await sleep(200);
      const tinted = await seen(100, 120); const css = { insert: guest.insertCSS, remove: guest.removeInsertedCSS }; let t0 = 0, gone = 0;
      guest.insertCSS = (...a) => { t0 = Date.now(); return css.insert.apply(guest, a); }; guest.removeInsertedCSS = (...a) => { gone = Date.now() - t0; return css.remove.apply(guest, a); };
      is('selected text', await colorOf('#text', { select: '#text' }), RED); await sleep(200); delete guest.insertCSS; delete guest.removeInsertedCSS;
      const again = await seen(100, 120); check('the selection is back right away', `${tinted}` === `${again}` && `${tinted}` !== '200,30,30' && gone < 200, { tinted, again, gone });
      is('and nothing of ours stays in the page', await guest.executeJavaScript(`[document.adoptedStyleSheets.length, document.querySelector('#host').shadowRoot.adoptedStyleSheets.length, Symbol.for('kona.plain') in window]`), [0, 0, false]);
      await guest.executeJavaScript(`getSelection().selectAllChildren(document.querySelector('#text')); 0`); await js('highlightSelection(active()); 0'); await sleep(700);
      const marked = await seen(100, 90); is('under a highlight of Kona’s', await colorOf('#text'), RED); await sleep(200);
      check('which stays on the page', `${marked}` !== '200,30,30' && `${await seen(100, 90)}` === `${marked}`, marked);
      await js(`notes.items.slice().forEach((n) => notes.remove(n.id)); 0`); await sleep(300);
      guest.findInPage('█'); await sleep(500); is('under a find result', await colorOf('#text'), RED); guest.stopFindInPage('clearSelection');

      // a page without a background: the white behind it
      await open(`${base}bare`);
      const spot = async (x, y) => { mouse(guest, x, y, 'right'); await sleep(450); const [got] = await pickColor(); await esc(); return got; };
      is('a page without a background, and a see-through layer on it', [await spot(500, 100), await spot(160, 240)], ['#FFFFFF', '#FF7F7F']);
      // a word chosen with “Select text in image”: over its letters and between them
      const at = [[107, 400], [118, 345]], plain = []; for (const p of at) plain.push(await spot(...p));
      await js(`liveText(${guest.id}, { x: 300, y: 390 }, 'select')`); await sleep(1800); const was = await seen(116, 344);
      for (const clickCount of [1, 2]) for (const type of ['mouseDown', 'mouseUp']) guest.sendInputEvent({ type, x: 200, y: 390, button: 'left', clickCount }); await sleep(400);
      const blue = []; for (const p of at) blue.push(await spot(...p)); const tint = await seen(200, 390);
      check('a word selected in an image', `${blue}` === `${plain}` && await guest.executeJavaScript(`!!document.querySelector('kona-live-text')`), { plain, blue, tint, was });
      await open(`${base}colors`); await sleep(800);

      // zoom, scroll, iframes
      guest.setZoomFactor(1.5); await guest.executeJavaScript('scrollTo(0, 50); 0'); await sleep(500);
      for (const [sel, want] of [['#text', RED], ['#link', '#0A7D3C'], ['#img', '#FF8800']]) is(`${sel} at 150%, scrolled`, await colorOf(sel), want);
      guest.setZoomFactor(1); await guest.executeJavaScript('scrollTo(0, 0); 0'); await sleep(400);
      const inFrame = async (name, dy, all) => { // the protocol's mouse is the one that reaches an iframe in another process
        for (const f of [guest.mainFrame, guest.mainFrame.frames.find((f) => f.name === 'cross')]) await f.executeJavaScript(all ? 'getSelection().selectAllChildren(document.body); 0' : 'getSelection().removeAllRanges(); 0'); await sleep(200);
        const b = await guest.executeJavaScript(`(() => { const b = document.querySelector('[name=${name}]').getBoundingClientRect(); return { x: b.x + 60, y: b.y + ${dy} }; })()`);
        guest.debugger.attach('1.3'); for (const type of ['mousePressed', 'mouseReleased']) await spy.real('Input.dispatchMouseEvent', { type, ...b, button: 'right', clickCount: 1 }); guest.debugger.detach(); await sleep(450);
        const got = await pickColor(); await esc(); return got[0];
      };
      is('iframe of another site', [await inFrame('cross', 40), await inFrame('cross', 150)], ['#FFCC00', '#663399']);
      is('selected, page and all', [await inFrame('cross', 40, true), await inFrame('cross', 150, true)], ['#FFCC00', '#663399']);
      is('iframe without scripts', [await inFrame('bare', 40), await inFrame('bare', 150)], ['#FFCC00', '#663399']);
    }
    /* ───────────── Image page ───────────── */
    /** Right clicks the middle of an element, in the page or in an iframe of it. */
    const clickImage = async (sel, frame) => {
      const middle = (s) => `(() => { const e = document.querySelector('${s}'); e.scrollIntoViewIfNeeded(); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`;
      let [x, y] = await guest.executeJavaScript(middle(sel));
      if (frame) { const [fx, fy] = await guest.mainFrame.frames.find((f) => f.name === frame).executeJavaScript(middle('#in')), [l, t] = await guest.executeJavaScript(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.x + 3, r.y + 3]; })()`); x = l + fx; y = t + fy; }
      if (frame) await sleep(300); // an iframe in another process gets its new place a little after a scroll
      const zoom = guest.getZoomFactor();
      if (!frame) mouse(guest, x * zoom, y * zoom, 'right');
      else { // the protocol's mouse is the one that reaches an iframe in another process
        guest.debugger.attach('1.3'); for (const type of ['mousePressed', 'mouseReleased']) await spy.real('Input.dispatchMouseEvent', { type, x, y, button: 'right', clickCount: 1 }); guest.debugger.detach();
      }
      await until(() => js('ctx.open'), 2000); await sleep(120);
    };
    /** What the image page says: { Real size, Size on page, File size, Format }, or the failure. */
    const imageOf = async (sel, frame) => {
      const before = blurs;
      await clickImage(sel, frame); const got = await choose(4500, 'Image info'), names = await js(`[...dictEl.querySelectorAll('.cd-page.on dt')].map((x) => x.textContent)`); await esc();
      if (!got.length && blurs > before) { console.log('R the focus was lost during this reading: once more', sel); await sleep(500); return imageOf(sel, frame); }
      return got.length && names.length ? Object.fromEntries(names.map((n, i) => [n, got[i]])) : got;
    };
    const info = (real, shown, bytes, format) => ({ ...(real && { 'Real size': `${real} px` }), 'Size on page': `${shown} px`, 'File size': bytes, Format: format });
    async function imagePart() {
      await open(`${base}images`); await sleep(500);
      const weigh = (n) => { const b = Buffer.from(IMAGES[n][1], 'base64').length; return b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`; };
      for (const zoom of [1.5, 1]) { guest.setZoomFactor(zoom); await sleep(500); } // the page itself asks for its other resolution
      const before = hits, PNG = weigh('png'), REAL = '301 × 201';
      for (const zoom of [1, 1.5]) {
        guest.setZoomFactor(zoom); await sleep(400); const z = `at ${zoom * 100}%`;
        for (const [id, file, format] of [['png', 'png', 'PNG'], ['jpg', 'jpg', 'JPG'], ['webp', 'webp', 'WebP'], ['gif', 'gif', 'GIF'], ['avif', 'avif', 'AVIF'], ['liar-png', 'liar.png', 'WebP']]) is(`${id} ${z}`, await imageOf(`#${id}`), info(REAL, '80 × 53', weigh(file), format));
        is(`an SVG ${z}`, await imageOf('#svg'), info('64 × 32', '80 × 40', weigh('svg'), 'SVG'));
        is(`several resolutions ${z}`, await imageOf('#dense'), info(REAL, '150 × 100', PNG, 'PNG'));
        is(`in another site’s iframe ${z}`, await imageOf('[name=cross]', 'cross'), info(REAL, '120 × 80', weigh('webp'), 'WebP'));
      }
      guest.setZoomFactor(1); await sleep(400);
      is('an SVG without a size has no real one', await imageOf('#sizeless-svg'), info(null, '80 × 40', weigh('sizeless.svg'), 'SVG'));
      for (const [fit, shown] of [['contain', '60 × 30'], ['scale-down', '60 × 30'], ['none', '60 × 30'], ['cover', '60 × 60']]) {
        await guest.executeJavaScript(`Object.assign(document.querySelector('#sizeless-svg').style, { width: '60px', height: '60px', objectFit: '${fit}' }); 0`); await sleep(200);
        is(`an SVG without a size, ${fit}`, await imageOf('#sizeless-svg'), info(null, shown, weigh('sizeless.svg'), 'SVG'));
      }
      is('without its border and padding', await imageOf('#boxed'), info(REAL, '100 × 40', PNG, 'PNG'));
      is('without the empty space around it', await imageOf('#contain'), info(REAL, '100 × 67', PNG, 'PNG'));
      is('cropped', await imageOf('#cover'), info(REAL, '100 × 60', PNG, 'PNG'));
      is('turned and scaled', await imageOf('#turned'), info(REAL, '45 × 30', PNG, 'PNG'));
      is('under a see-through link', await imageOf('#covered'), info(REAL, '90 × 60', PNG, 'PNG'));
      is('embedded in the address', await imageOf('#data'), info(REAL, '90 × 60', PNG, 'PNG'));
      is('an SVG embedded in the address', await imageOf('#inline'), info('20 × 10', '90 × 45', '110 B', 'SVG'));
      is('made by the page', await imageOf('#blob'), info(REAL, '90 × 60', PNG, 'PNG'));
      is('embedded, with an address too long for Chromium to tell', await imageOf('#huge'), info(REAL, '90 × 60', '2.3 MB', 'PNG'));
      is('in a component', await imageOf('#shadow'), info(REAL, '90 × 60', PNG, 'PNG'));
      is('in an SVG drawing', await imageOf('#insvg'), info(REAL, '90 × 60', PNG, 'PNG'));
      is('in an iframe of the same site', await imageOf('[name=same]', 'same'), info(REAL, '120 × 80', weigh('webp'), 'WebP'));
      is('in a button', await imageOf('#button'), info(REAL, '90 × 60', PNG, 'PNG'));
      is('in an SVG drawing, sized by the CSS', await imageOf('#styled'), info(REAL, '90 × 60', PNG, 'PNG'));
      await clickImage('#back'); is('a background isn’t an image', (await labels()).includes('Image info'), false); await esc();
      is('a broken image', await imageOf('#broken'), ['Couldn’t read this image']);
      check('nothing was downloaded again', hits === before, asked.slice(before)); check('and every connection was closed', tidy(), spy);
      await guest.executeJavaScript(`new Promise((r) => { const e = document.querySelector('#sizeless-svg'); e.style.objectFit = 'contain'; e.onload = () => r(0); e.src = '/i/sizeless.svg?view#v'; })`); await sleep(200);
      is('an SVG opened by a part of it: no size on page', await imageOf('#sizeless-svg'), { 'File size': weigh('sizeless.svg'), Format: 'SVG' });
      await guest.executeJavaScript(`document.querySelector('#half image').setAttribute('href', '/i/jpg?half'); 0`); await sleep(400);
      is('still arriving: no file size', await imageOf('#half'), { 'Size on page': '60 × 60 px', Format: 'JPG' });
      finish(); await sleep(400); is('and once it arrived', await imageOf('#half'), info(REAL, '60 × 40', weigh('jpg'), 'JPG'));
      await clickImage('#changed'); await guest.executeJavaScript(`changed.src = '/i/jpg?other'; new Promise((r) => { changed.onload = () => r(0); })`); is('an image changed meanwhile isn’t told as the clicked one', await choose(4500, 'Image info'), ['Couldn’t read this image']); await esc();
      // the card: sounds, tabs, the screen reader's text, the keyboard and both themes
      await js('window.__sfxLog = []; settings.sounds = true; 0'); await clickImage('#webp'); await choose(4500, 'Image info'); const s = await state(), heard = await js('settings.sounds = false; window.__sfxLog');
      check('the tabs are Image and Color', `${s.tabs}` === 'Image,Color' && s.active === 'Image', s); check('a screen reader hears it all', /Image tab\. Real size 301 × 201 px Size on page 80 × 53 px File size .* Format WebP/.test(s.say), s.say); check('it sounds', heard.includes('select'), heard);
      await key('Right'); await sleep(600); const color = await state(); await key('Left'); await sleep(500); const back = await state();
      check('← and → go to the color and back', color.active === 'Color' && /#[0-9A-F]{6}/.test(color.page) && back.active === 'Image', [color, back]); await esc();
      const theme = await js('settings.theme'); for (const t of ['light', 'dark']) { await js(`settings.theme = '${t}'; applyTheme(true); 0`); await sleep(500); await clickImage('#webp'); await choose(4500, 'Image info'); await shot(`image-${t}`); await esc(); }
      const lang = await js('settings.lang'); await js(`settings.theme = ${JSON.stringify(theme)}; applyTheme(true); 0`); console.log('R language', lang);
      const main = wc; wc = (await openPrivate(BrowserWindow.fromWebContents(wc))).webContents; await js(`${WATCH} settings.sounds = false; 0`); await open(`${base}images`); await sleep(600);
      is('in a private window', await imageOf('#webp'), info(REAL, '80 × 53', weigh('webp'), 'WebP')); wc = main;
    }
    /** Saves the clicked image with a button of its page, as a person who answers the dialog: { name (suggested), size, at(x, y): [r, g, b, a], notice }. */
    const saveAs = async (as, sel, { frame, to = path.join(process.env.KONA_USER_DATA, `saved.${as}`), keys = false } = {}) => {
      await clickImage(sel, frame); const read = await choose(4500, 'Image info'); await sleep(350);
      const p = await js(`(() => { const b = pageEls.image.querySelector('[data-save=${as}]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      if (!p) { await esc(); return { none: true, read }; }
      let asked; const real = dialog.showSaveDialog; dialog.showSaveDialog = async (_w, o) => { asked = o; return { canceled: !to, filePath: to || '' }; };
      if (to) fs.rmSync(to, { force: true }); await js(`$('#toast').textContent = ''; 0`);
      if (keys) { for (let i = 0; i < 9 && !(await js(`document.activeElement?.dataset.save === '${as}'`)); i++) await key('Tab'); await key('Return'); } else mouse(wc, ...p);
      await until(async () => asked && (!to || await js(`$('#toast').textContent`)), 15000); await sleep(100); dialog.showSaveDialog = real;
      const notice = await js(`$('#toast').textContent`), file = to && fs.existsSync(to) ? fs.readFileSync(to) : null, image = file && nativeImage.createFromBuffer(file), size = image && image.getSize(), bits = image?.toBitmap();
      return { name: asked?.defaultPath, notice, open: await js('ctx.open'), size: size && `${size.width} × ${size.height}`, png: file?.subarray(1, 4).toString() === 'PNG', jpg: file?.readUInt16BE(0) === 0xffd8,
        at: (x, y) => { const i = (y * size.width + x) * 4; return [bits[i + 2], bits[i + 1], bits[i], bits[i + 3]]; } };
    };
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 6);
    async function savePart() {
      // left half see-through, right half green; a red frame that lasts an instant, then a blue one; and one wider than a canvas can be
      const clear = await js(`(async () => { const c = new OffscreenCanvas(40, 20), x = c.getContext('2d'); x.fillStyle = 'rgb(0 160 0)'; x.fillRect(20, 0, 20, 20); const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 1 })).arrayBuffer()); return b.toBase64(); })()`);
      const frame = (delay, pixel) => [0x21, 0xf9, 4, 0, delay & 255, delay >> 8, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, pixel, 1, 0];
      const moving = Buffer.from([...Buffer.from('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 255, 0, 0, 0, 0, 255, ...frame(5, 0x44), ...frame(60000, 0x4c), 0x3b]).toString('base64');
      const crc = (b) => { const n = Buffer.alloc(4); n.writeUInt32BE(require('zlib').crc32(b)); return n; }, chunk = (type, body) => { const n = Buffer.alloc(4); n.writeUInt32BE(body.length); const b = Buffer.concat([Buffer.from(type), body]); return Buffer.concat([n, b, crc(b)]); };
      const head = Buffer.alloc(13); head.writeUInt32BE(70000); head.writeUInt32BE(2, 4); head[8] = 1;
      Object.assign(IMAGES, { 'clear.webp': ['image/webp', clear], 'moving.gif': ['image/gif', moving], 'wide.png': ['image/png', Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', require('zlib').deflateSync(Buffer.alloc(2 * 8751))), chunk('IEND', Buffer.alloc(0))]).toString('base64')],
        'sized.svg': ['image/svg+xml', btoa('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="teal"/></svg>')],
        'top.svg': ['image/svg+xml', btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10" preserveAspectRatio="xMinYMin"><rect width="20" height="10" fill="teal"/></svg>')],
        'plain.svg': ['image/svg+xml', btoa('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="teal"/></svg>')],
        ...Object.fromEntries(['le', 'be'].map((order) => { const file = Buffer.from('\ufeff<svg xmlns="http://www.w3.org/2000/svg" aria-label="丢" viewBox="0 0 20 10"><rect width="20" height="10" fill="teal"/></svg>', 'utf16le'); return [`utf16${order}.svg`, ['image/svg+xml', (order === 'be' ? file.swap16() : file).toString('base64')]]; })),
        'parts.svg': ['image/svg+xml', btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><style>g{display:none}g:target{display:inline}</style><g id="a"><rect width="20" height="10" fill="red"/></g><g id="b"><rect width="20" height="10" fill="blue"/></g></svg>')] });
      await open(`${base}images`); guest.setZoomFactor(1); await sleep(400);
      const put = async (src, css = '') => { await guest.executeJavaScript(`new Promise((r) => { png.onload = () => r(0); png.style.cssText += ';z-index:9;${css}'; png.src = '${src}'; })`); await sleep(300); };
      const before = hits;
      for (const id of ['webp', 'avif', 'gif']) for (const as of ['png', 'jpg']) { const s = await saveAs(as, `#${id}`); check(`${id} as ${as}`, s.size === '301 × 201' && s[as] && s.name === `${id}.${as}` && s.notice === 'Image saved' && !s.open, s); }
      const p = await saveAs('jpg', '#png'), j = await saveAs('png', '#jpg'); check('PNG as JPG and JPG as PNG', p.jpg && j.png && p.size === '301 × 201' && j.size === '301 × 201', [p, j]);
      check('not in the format it has, whatever its address says', (await saveAs('png', '#png')).none && (await saveAs('jpg', '#jpg')).none && !(await saveAs('png', '#liar-png')).none);
      check('nothing was downloaded again', hits === before, asked.slice(before));
      const cross = await saveAs('png', '[name=cross]', { frame: 'cross' }); check('of another site', cross.png && cross.size === '301 × 201', cross);
      await put('/i/clear.webp'); const see = await saveAs('png', '#png'), white = await saveAs('jpg', '#png');
      check('PNG keeps the transparency', see.at(5, 10)[3] === 0 && near(see.at(35, 10), [0, 160, 0, 255]), [see.at(5, 10), see.at(35, 10)]);
      check('JPG makes it white', near(white.at(5, 10), [255, 255, 255, 255]) && near(white.at(35, 10), [0, 160, 0, 255]), [white.at(5, 10), white.at(35, 10)]);
      await put('/i/moving.gif'); await sleep(500); const first = await saveAs('png', '#png'); check('an animation saves its first frame', near(first.at(0, 0), [255, 0, 0, 255]), first.at(0, 0));
      await put('/i/wide.png', 'height:20px'); const wide = await saveAs('jpg', '#png'); check('too big to draw: told, and no file', wide.notice === 'Couldn’t save this image' && !wide.size, wide);
      // SVGs
      const svg = await saveAs('png', '#svg'); check('an SVG at the size shown', svg.size === '80 × 40' && near(svg.at(79, 39), [0, 128, 128, 255]) && near(svg.at(0, 0), [0, 128, 128, 255]), [svg, svg.at(79, 39)]);
      const box = 'width:60px;height:60px;'; await put('/i/sizeless.svg', box);
      const free = await saveAs('png', '#png'); check('an SVG without a size, in the middle of its box', free.size === '60 × 60' && free.at(30, 5)[3] === 0 && near(free.at(1, 30), [0, 128, 128, 255]) && near(free.at(58, 30), [0, 128, 128, 255]), [free, free.at(30, 5), free.at(1, 30)]);
      const TEAL = [0, 128, 128, 255], NONE = [0, 0, 0, 0];
      for (const [file, top, middle, bottom] of [['sized', NONE, TEAL, NONE], ['top', TEAL, TEAL, NONE], ['plain', TEAL, TEAL, TEAL]]) { await put(`/i/${file}.svg`, box); const s = await saveAs('png', '#png'), got = [s.at(30, 5), s.at(30, 27), s.at(30, 55)];
        const box5 = await guest.executeJavaScript(`(() => { const r = png.getBoundingClientRect(); return [r.x, r.y]; })()`), page = await guest.capturePage(), k = page.getSize().width / await guest.executeJavaScript('innerWidth'), seen = page.toBitmap(), dot = (x, y) => { const i = (Math.round((box5[1] + y) * k) * page.getSize().width + Math.round((box5[0] + x) * k)) * 4; return seen[i + 2] < 60; };
        check(`an SVG in a box of other proportions, as in the page: ${file}`, s.size === '60 × 60' && [top, middle, bottom].every((c, i) => near(got[i], c)) && `${[dot(30, 5), dot(30, 27), dot(30, 55)]}` === `${got.map((c) => c[3] > 0)}`, got); }
      await put('/i/sizeless.svg?cover', `${box}object-fit:cover`); const cut = await saveAs('png', '#png'); check('cut by its box, it is saved whole', cut.size === '120 × 60' && near(cut.at(1, 1), [0, 128, 128, 255]) && near(cut.at(118, 58), [0, 128, 128, 255]), cut);
      await put('/i/parts.svg#b', 'width:80px;height:40px;object-fit:fill'); const part = await saveAs('png', '#png'); check('the part of it the address opens', part.size === '80 × 40' && near(part.at(40, 20), [0, 0, 255, 255]), [part, part.at(40, 20)]);
      for (const order of ['le', 'be']) { await put(`/i/utf16${order}.svg`, 'width:80px;height:80px;object-fit:contain'); const s = await saveAs('png', '#png'); check(`an SVG in UTF-16 (${order})`, s.size === '80 × 40' && near(s.at(40, 20), TEAL), s); }
      const long = await saveAs('png', '#webp', { to: path.join(process.env.KONA_USER_DATA, `${'a'.repeat(236)}.png`) }); check('a name as long as they can be', long.png && long.notice === 'Image saved', long);
      // giving up, failing, the keyboard, the sounds
      const none = path.join(process.env.KONA_USER_DATA, 'saved.png'); fs.rmSync(none, { force: true });
      const quit = await saveAs('png', '#webp', { to: '' }); check('giving up makes no file and says nothing', !fs.existsSync(none) && quit.name === 'webp.png' && !quit.notice, quit);
      const failed = await saveAs('png', '#webp', { to: path.join(process.env.KONA_USER_DATA, 'no-folder', 'x.png') }); check('a failure is told', failed.notice === 'Couldn’t save this image', failed);
      await js('window.__sfxLog = []; settings.sounds = true; 0'); const typed = await saveAs('jpg', '#webp', { keys: true }), heard = await js('settings.sounds = false; window.__sfxLog');
      check('with the keyboard, and it sounds', typed.jpg && heard.filter((x) => x === 'select').length >= 2, [typed, heard]); check('the notice is read aloud', await js(`$('#toast').getAttribute('aria-live')`) === 'polite');
      const original = path.join(process.env.KONA_USER_DATA, 'original'); const got = new Promise((r) => guest.session.once('will-download', (_e, item) => { item.setSavePath(original); item.once('done', () => r(fs.readFileSync(original).toString('base64'))); }));
      await clickImage('#webp'); await choose(0, 'Save image as…'); check('“Save image as…” still saves the original file', await Promise.race([got, sleep(8000)]) === IMAGES.webp[1]); await esc();
      const lang = await js('i18n.lang'); for (const [l, name] of [['pt-BR', 'pt'], ['es', 'es']]) { await js(`setLanguage('${l}'); 0`); await clickImage('#webp'); await choose(4500, 'Image info'); console.log('R buttons', l, await js(`[...pageEls.image.querySelectorAll('[data-save]')].map((b) => b.textContent)`)); await shot(`save-${name}`); await esc(); } await js(`setLanguage(${JSON.stringify(lang)}); 0`);
      for (const t of ['light', 'dark']) { await js(`settings.theme = '${t}'; applyTheme(true); 0`); await sleep(500); await clickImage('#webp'); await choose(4500, 'Image info'); await shot(`save-${t}`); await esc(); }
      const main = wc; wc = (await openPrivate(BrowserWindow.fromWebContents(wc))).webContents; await js(`${WATCH} settings.sounds = false; 0`); await open(`${base}images`); await sleep(600);
      const hidden = await saveAs('png', '#webp'); check('in a private window', hidden.png && hidden.size === '301 × 201', hidden); wc = main;
    }
    async function realImagePart() {
      for (const url of ['https://en.wikipedia.org/wiki/Mauna_Kea', 'https://github.com/electron/electron', 'https://www.bbc.com/news']) {
        await open(url); await sleep(4000);
        // up to three images in view, and what the site's own code and a download tell of each
        const n = await guest.executeJavaScript(`(() => { let n = 0; for (const e of document.images) { const r = e.getBoundingClientRect(); if (n < 3 && e.complete && e.naturalWidth > 20 && r.width > 15 && r.height > 15 && r.top > 0 && r.bottom < innerHeight && r.left > 0 && r.right < innerWidth && document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).slice(0, 4).includes(e)) e.id = 'kona-' + n++; } return n; })()`);
        for (let i = 0; i < n; i++) {
          const got = await imageOf(`#kona-${i}`), [src, w, h] = await guest.executeJavaScript(`(() => { const e = document.querySelector('#kona-${i}'); return [e.currentSrc, e.clientWidth, e.clientHeight]; })()`);
          const file = Buffer.from(await (await guest.session.fetch(src, { headers: { Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8' } })).arrayBuffer()), b = file.length, bytes = b < 1024 ? `${b} B` : b / 1024 >= 100 ? `${Math.round(b / 1024)} KB` : `${(b / 1024).toFixed(1)} KB`;
          const as = got.Format === 'PNG' ? 'jpg' : 'png', saved = await saveAs(as, `#kona-${i}`), want = got.Format === 'SVG' ? got['Size on page'] : got['Real size'];
          check(`saved as ${as}: ${new URL(url).host}`, saved[as] && `${saved.size} px` === want && saved.notice === 'Image saved', { ...saved, want, format: got.Format });
          check(`image of a real site: ${new URL(url).host}`, got['File size'] === bytes && !!got.Format, { got, bytes, box: [w, h], src: src.slice(0, 140), start: file.toString('latin1', 0, 12) });
        }
        check(`images found: ${new URL(url).host}`, n > 0, n);
      }
    }
    /** Real sites: where an element paints a plain color, the card has to tell the one in its CSS. */
    async function realPart() {
      for (const url of ['https://en.wikipedia.org/wiki/Mauna_Kea', 'https://github.com/electron/electron', 'https://www.bbc.com/news']) {
        await open(url); await sleep(4000);
        // the color behind a point, from the CSS, when nothing but plain colors is painted there
        const behind = `(x, y) => { const e = document.elementFromPoint(x, y); if (!e || e.closest('input, textarea, select, img, picture, video, iframe, canvas, svg')) return null;
          const t = document.createRange(); t.selectNodeContents(e); if ([...t.getClientRects()].some((c) => x > c.left - 3 && x < c.right + 3 && y > c.top - 3 && y < c.bottom + 3) && e.textContent.trim()) return null;
          for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p), b = p.getBoundingClientRect(), m = s.backgroundColor.match(/^rgb\\((\\d+), (\\d+), (\\d+)\\)$/); if (s.backgroundImage !== 'none' || s.opacity !== '1' || s.filter !== 'none' || x - b.left < 4 || b.right - x < 4 || y - b.top < 4 || b.bottom - y < 4) return null;
            if (m) return '#' + m.slice(1).map((v) => (+v).toString(16).padStart(2, '0')).join('').toUpperCase(); if (s.backgroundColor !== 'rgba(0, 0, 0, 0)') return null; } return null; }`;
        const spots = await guest.executeJavaScript(`(() => { const behind = ${behind}, seen = new Map(); for (let y = 7; y < innerHeight; y += 6) for (let x = 7; x < innerWidth; x += 14) { const hex = behind(x, y); if (hex && !seen.has(hex)) seen.set(hex, { x, y }); } return [...seen.values()].slice(0, 5); })()`);
        const got = [], want = []; // the CSS is asked with the menu open: a button under the pointer changes color
        for (const { x, y } of spots) { mouse(guest, x, y, 'right'); await sleep(700); got.push((await pickColor())[0]); want.push(await guest.executeJavaScript(`(${behind})(${x}, ${y})`)); await esc(); }
        check(`real site: ${new URL(url).host}`, want.length > 0 && `${want}` === `${got}`, { want, got });
        // text of a plain color on a plain background: the pair and the number, worked out from the CSS apart from the app's way
        const TELL = `const lineOf = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects()[0] || e.getBoundingClientRect(); }, rgb = (c) => c.match(/^rgb\\((\\d+), (\\d+), (\\d+)\\)$/)?.slice(1).map(Number), hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
          const lum = (c) => c.map((v) => v / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
          const tell = (e) => { const s = getComputedStyle(e), text = rgb(s.color); let back = null; if (!text || s.userSelect === 'none') return null;
            for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.opacity !== '1' || c.filter !== 'none' || (!back && c.backgroundImage !== 'none')) return null; if (!back && c.backgroundColor !== 'rgba(0, 0, 0, 0)' && !(back = rgb(c.backgroundColor))) return null; } back ||= [255, 255, 255];
            const [l, d] = [lum(text), lum(back)].sort((a, b) => b - a), n = Math.floor((l + .05) / (d + .05) * 100) / 100, large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && s.fontWeight >= 700); return [hex(text), hex(back), 'Contrast ' + n + (n >= (large ? 4.5 : 7) ? ' Excellent' : n >= (large ? 3 : 4.5) ? ' Good' : ' Low')]; };`;
        const n = await guest.executeJavaScript(`(() => { ${TELL} const seen = new Set(); for (const e of document.querySelectorAll('p, span, h1, h2, h3, li, td, div, strong, time')) { if (seen.size === 5) break; if (e.childNodes.length !== 1 || e.firstChild.nodeType !== 3 || e.textContent.trim().length < 6 || (e.closest('a') && !/bbc/.test(location.host)) || e.closest('button, summary, label, [role=button]')) continue; // those change under the pointer (the BBC's don't, and all its text is links)
          const b = lineOf(e); if (b.top < 60 || b.bottom > innerHeight - 60 || b.left < 10 || b.right > innerWidth - 20 || b.width < 30 || document.elementFromPoint(b.x + 12, b.y + b.height / 2) !== e) continue; const pair = tell(e)?.join(); if (!pair || seen.has(pair)) continue; e.dataset.konaTest = seen.size; seen.add(pair); } return seen.size; })()`);
        const texts = [], pairs = []; for (let i = 0; i < n; i++) { const find = `const e = document.querySelector('[data-kona-test="${i}"]');`, p = await guest.executeJavaScript(`(() => { ${TELL} ${find} const b = lineOf(e); getSelection().selectAllChildren(e); return { x: b.x + 12, y: b.y + b.height / 2 }; })()`); await sleep(150);
          let asked; guest.once('context-menu', (_e, q) => { asked = q.selectionText.slice(0, 40); }); mouse(guest, p.x, p.y, 'right'); await sleep(900); await pickColor(); const got = (await pairNow()).slice(0, 3), want = await guest.executeJavaScript(`(() => { ${TELL} ${find} return tell(e); })()`); // asked with the menu open: a link under the pointer changes color
          if (got.length < 3) console.log('R no contrast', JSON.stringify([asked, await shown(), await labels()])); pairs.push(got); texts.push(want); if (!i) await shot(`real-contrast-${new URL(url).host}`); await esc(); }
        check(`contrast on a real site: ${new URL(url).host}`, n > 0 && JSON.stringify(pairs) === JSON.stringify(texts), { texts, pairs }); await guest.executeJavaScript('getSelection().removeAllRanges(); 0');
        const middle = await guest.executeJavaScript(`[Math.round(innerWidth / 2), Math.round(innerHeight / 2)]`); mouse(guest, ...middle, 'right'); await sleep(500); await pickColor(); await shot(`real-${new URL(url).host}`); await esc();
      }
    }
    /** Its card, looks and limits. */
    async function colorCardPart() {
      const kept = await clipboard.readText(); await open(`${base}colors`); await sleep(1200);
      await js('window.__sfxLog = []; settings.sounds = true; 0'); await colorOf('#link', { keep: true }); let s = await state(); const before = await menuBox();
      is('the four formats', await shown(), ['#0A7D3C', 'rgb(10, 125, 60)', 'hsl(146.1, 85.2%, 26.5%)', (await shown())[3]]);
      check('alone, without tabs, with the menu still open', !s.tabs.length && s.on && (await js('ctx.open')) && /^#0A7D3C/.test(s.say), s);
      const copied = []; for (let i = 0; i < 4; i++) {
        const p = await js(`(() => { const r = dictEl.querySelectorAll('.cc-copy')[${i}].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x), y: Math.round(p.y) }); await sleep(60); mouse(wc, p.x, p.y); await sleep(250); copied.push(await clipboard.readText());
      }
      is('a click on each one copies it', copied, await shown());
      const heard = await js('settings.sounds = false; window.__sfxLog');
      const told = [await js(`$('#toast').classList.contains('show') && $('#toast').textContent`), (await state()).on, await menuBox(), before];
      check('“Copied” shows, with the card and the menu in place and with sounds', told[0] === 'Copied' && told[1] && `${told[2]}` === `${before}` && heard.filter((x) => x === 'select').length >= 5 && heard.includes('tick'), [told, heard]); await esc();
      await rightClick('#text'); await pickColor(); is('with text selected, next to “Font”', (await state()).tabs, ['Font', 'Color']);
      await tab('Font'); is('whose font is read too', await shown(), ['Arial Black', 'Black 900', '60 px']); await tab('Color'); is('and back to the same color', (await shown())[0], RED); await esc();
      const capture = guest.capturePage; let shots = 0; guest.capturePage = (...a) => { shots++; return capture.apply(guest, a); };
      await rightClick('#text'); await pickColor(); const read = shots; await tab('Font'); await tab('Color'); await pickColor(); is('captured once per menu', [read > 0, shots - read], [true, 0]); await esc();
      guest.capturePage = async (...a) => { await sleep(700); return capture.apply(guest, a); };
      await rightClick('#text'); await pickColor(200); await esc(); await rightClick('#link'); await sleep(900); check('an answer after another right click is dropped', !(await state()).on && (await js('ctx.open'))); await esc();
      guest.capturePage = () => new Promise(() => {}); await rightClick('#text'); const t1 = Date.now(); is('a capture that never comes shows the failure', await pickColor(6000), [NO_COLOR]); check('in about 3 s, with “See why”', Date.now() - t1 < 4500 && (await js(`dictEl.querySelector('.cd-page.on .cd-more').dataset.url`)).endsWith('/docs/FONTS.md#why-the-color-can-fail')); await shot('color-fail'); await esc();
      delete guest.capturePage; await sleep(300); const back = await seen(100, 120); check('and the selection is back', `${back}` !== '200,30,30', back);
      const box = await guest.executeJavaScript(`(() => { document.body.insertAdjacentHTML('beforeend', '<input id="field" value="words" style="top:600px">'); const b = document.querySelector('#field').getBoundingClientRect(); return { x: b.x + 20, y: b.y + 20 }; })()`); await sleep(200);
      mouse(guest, box.x, box.y, 'right'); await sleep(450); check('no item in a field', (await labels()).includes('Paste') && !(await labels()).includes('Identify color')); await esc();

      // looks and languages
      const theme = await js('settings.theme');
      for (const t of ['light', 'dark']) { await js(`settings.theme = '${t}'; applyTheme(true); 0`); await sleep(500); await colorOf('#link', { keep: true }); await shot(`color-${t}`); await esc(); await rightClick('#text'); await pickColor(); await shot(`color-tabs-${t}`); await esc(); }
      await js(`settings.theme = ${JSON.stringify(theme)}; applyTheme(true); 0`);
      for (const [lang, item, fail] of [['pt-BR', 'Identificar cor', 'Não foi possível ler esta página'], ['es', 'Identificar color', 'No se pudo leer esta página']]) { await js(`setLanguage('${lang}'); 0`); await sleep(300); await rightClick('#text'); is(`in ${lang}`, [(await labels()).includes(item), await js(`tl('Couldn’t read this page')`)], [true, fail]); await esc(); }
      await js(`setLanguage('en'); 0`); await sleep(300);

      // a PDF: its viewer paints the selection itself
      await openPdf(false, false); is('an empty part of a PDF', await pickColor(), ['#FFFFFF', 'rgb(255, 255, 255)', 'hsl(0, 0%, 100%)', 'oklch(100% 0 0)']); await esc();
      for (const inside of [false, true]) { const text = await openPdf(inside); is(`selected text in a PDF${inside ? ' inside a page' : ''}: no color, never the blue`, [/words on line/.test(text), ...(await pickColor())], [true, NO_COLOR]); await esc(); }

      // private window, no request
      const main = wc; wc = (await openPrivate(BrowserWindow.fromWebContents(wc))).webContents; await js(`${WATCH} settings.sounds = false; 0`);
      await open(`${base}colors`); await sleep(1000); const sent = []; guest.session.webRequest.onSendHeaders((d) => sent.push(d.url)); hits = 0;
      is('works in a private window', [await js('library.isPrivate()'), await colorOf('#text', { select: 'body' })], [true, RED]); check('without any request', !hits && !sent.length, sent);
      const own = BrowserWindow.fromWebContents(wc); wc = main; own.close(); await sleep(500);
      clipboard.writeText(kept);
    }

    /* ───────────── Loupe ───────────── */
    async function loupePart() {
      const kept = await clipboard.readText(); clipboard.writeText('mine');
      const visible = () => js(`[loupeEl, menuEl, dictEl].map((e) => e.checkVisibility({ checkVisibilityCSS: true }))`), hex = () => js('loupeHex.textContent');
      const aim = async () => { const p = await js(`(() => { const r = dictEl.querySelector('.cc-aim').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x), y: Math.round(p.y) }); await sleep(60); mouse(wc, p.x, p.y); const t = Date.now(); await until(() => js('!loupeEl.hidden'), 4000); return Date.now() - t; };
      const view = () => js('(() => { const r = active().wv.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, k: devicePixelRatio }; })()');
      const point = async (x, y) => { const v = await view(); for (const d of [x > 100 ? -3 : 3, 0]) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(v.x + x) + d, y: Math.round(v.y + y) }); await sleep(60); } };
      const click = async (x, y) => { await point(x, y); const v = await view(); mouse(wc, v.x + x, v.y + y); await sleep(400); };
      const boxOf = (sel) => guest.executeJavaScript(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, k: devicePixelRatio }; })()`);
      await open(`${base}colors`); await sleep(1200);
      await js('window.__sfxLog = []; settings.sounds = true; 0'); await colorOf('#link', { keep: true }); const took = await aim();
      is('the loupe opens on the clicked point, over the page, with the menu and the card away', [await visible(), await hex()], [[true, false, false], '#0A7D3C']); console.log('R loupe opened in', took, 'ms');
      // the exact pixel: the canvas tells its own place
      const g = await boxOf('#grid'), spot = () => js('loupePixel()'), off = g.k === 1 ? 0 : 1; await point(g.x + 30, g.y + 20); const at = await spot();
      check(`the mouse aims at the pixel under it, at a scale of ${g.k * 100}%`, Math.abs(at[0] - 30 * g.k) <= off && Math.abs(at[1] - 20 * g.k) <= off && at[2] === 77, at);
      await key('Right'); await key('Right'); await key('Down'); await key('Left', ['shift']); await key('Up', ['shift']);
      is('the arrows move 1 pixel, and 10 with Shift', await spot(), [at[0] - 8, at[1] - 9, 77]);
      const heard = await js('settings.sounds = false; window.__sfxLog'); check('with sounds, and the HEX told to a screen reader', heard.includes('open') && heard.includes('tick') && (await js('dictSay.textContent')) === (await hex()), heard);
      await shot('loupe-grid');
      // still, with a video playing under it
      await guest.executeJavaScript(`document.body.insertAdjacentHTML('beforeend', '<style>@keyframes slide{from{transform:none}to{transform:translateX(300px)}} #moving{top:600px;width:80px;height:80px;background:repeating-linear-gradient(90deg,red 0 9px,blue 9px 18px);animation:slide 1s linear infinite alternate}</style><div id="moving"></div>'); 0`);
      await key('Escape'); await sleep(300); is('Esc brings the menu and the card back, with the same color', [await visible(), (await shown())[0]], [[false, true, true], '#0A7D3C']);
      await aim(); await point(200, 640); await sleep(200); const v = await view(), clip = { x: Math.round(v.x) + 40, y: Math.round(v.y) + 590, width: 480, height: 100 };
      const frames = [], under = []; for (let i = 0; i < 4; i++) { frames.push((await wc.capturePage(clip)).toBitmap().toString('base64')); under.push((await guest.capturePage({ x: 40, y: 590, width: 480, height: 100 })).toBitmap().toString('base64')); await sleep(170); }
      check('the page stands still, though it goes on moving under it', new Set(frames).size === 1 && new Set(under).size > 1, [new Set(frames).size, new Set(under).size]);
      const size = await js('[stillEl.width, stillEl.height]'); const real = (await guest.capturePage()).getSize(); is('the picture has the pixels of the screen', size, [real.width, real.height]);
      // choosing: the card alone, next to the point
      const img = await boxOf('#img'); await click(img.x + 100, img.y + 40); const near = await cardBox(), target = [v.x + img.x + 100, v.y + img.y + 40];
      is('a click chooses: the card comes back alone with the new color', [await visible(), (await shown())[0], (await state()).tabs], [[false, false, true], '#FF8800', []]);
      check('next to the point, without covering it', near[0] <= target[0] + 2 && near[2] >= target[0] && (near[3] <= target[1] && target[1] - near[3] < 40 || near[1] >= target[1] && near[1] - target[1] < 40), [near, target]); await shot('loupe-chosen');
      is('and copies nothing', await clipboard.readText(), 'mine');
      await aim(); await key('Right'); await key('Return'); await sleep(300); is('again from there, now with Enter', [(await shown())[0], await js('document.activeElement.dataset.copy')], ['#FF8800', '#FF8800']);
      await key('Tab'); await key('Return'); await sleep(500); check('and by keyboard alone', (await visible())[0]); await key('Escape'); await sleep(200); is('Esc goes back to that card', [await visible(), (await shown())[0]], [[false, false, true], '#FF8800']);
      await key('Escape'); await sleep(300); is('and another closes it, with the keyboard on the page', [await visible(), await js('document.activeElement.tagName')], [[false, false, false], 'WEBVIEW']);
      // double click on the loupe over a link: chooses, keeps the card open, and never opens the link
      const lk = await boxOf('#link'); await colorOf('#img', { keep: true }); await aim(); await point(lk.x + 100, lk.y + 40);
      for (const clickCount of [1, 2]) { for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: Math.round(v.x + lk.x + 100), y: Math.round(v.y + lk.y + 40), button: 'left', clickCount }); await sleep(80); }
      await sleep(500);
      is('a double click on the loupe over a link keeps the card and stays on the page', [await visible(), (await shown())[0], guest.getURL()], [[false, false, true], '#0A7D3C', `${base}colors`]);
      await esc();
      // the edges
      const inside = []; for (const [x, y] of [[1, 1], [v.w - 2, 1], [1, v.h - 3], [v.w - 2, v.h - 3], [v.w / 2, v.h / 2]]) {
        await colorOf('#link', { keep: true }); await aim(); await point(x, y); const label = await js('(() => { const r = loupeHex.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()'); if (inside.length === 3) await shot('loupe-corner');
        await click(x, y); const c = await cardBox(), [w, h] = await js('[innerWidth, innerHeight]'); inside.push((label && (await state()).on && c[0] >= 0 && c[1] >= 0 && c[2] <= w && c[3] <= h) || [x, y, label, c]); await esc();
      }
      check('at the corners, the HEX and the card stay in the window', inside.every((x) => x === true), inside);
      // page zoom
      guest.setZoomFactor(1.5); await sleep(500); const z = await boxOf('#img'); await colorOf('#text', { keep: true }); await aim(); await point(z.x * 1.5 + 10, z.y * 1.5 + 10); const big = await hex(); await click(z.x * 1.5 + 150, z.y * 1.5 + 60);
      is('at 150%', [big, (await shown())[0]], ['#FF8800', '#FF8800']); await esc(); guest.setZoomFactor(1); await sleep(400);
      // the selection isn't in the picture, and comes back
      await colorOf('#text', { select: '#text', keep: true }); await aim(); await point(100, 120); is('without the tint of the selection', await hex(), RED); await key('Escape'); await sleep(200); check('back to the text and its tabs', (await state()).tabs.length === 2); await esc();
      // nor one of an iframe that wasn't clicked, selected or found
      const f = guest.mainFrame.frames.find((x) => x.name === 'cross'), fb = await boxOf('[name=cross]'), spotOf = async () => { const [r, g, b] = await js('loupePixel()'); return [r, g, b]; };
      const sameSpot = async () => { await colorOf('#img', { keep: true }); await aim(); const seen = []; for (const y of [30, 60, 90, 120]) for (const x of [30, 70, 110]) { await point(fb.x + x, fb.y + y); seen.push((await spotOf()).join()); } await key('Escape'); await esc(); return seen.join(' '); };
      const clean0 = await sameSpot(); await f.executeJavaScript('getSelection().selectAllChildren(document.body); 0'); await sleep(300); is('nor the selection of another iframe', await sameSpot(), clean0); await f.executeJavaScript('getSelection().empty(); 0');
      // what closes it
      const first = await js('active().id'), left = [], clean = async (name) => { await sleep(500); left.push([name, ...(await visible()), await js('ctx.open')]); };
      const start = async () => { await colorOf('#link', { keep: true }); await aim(); if (!(await visible())[0]) left.push('it did not open'); };
      await start(); await js(`openInBackground(${JSON.stringify(base)}); 0`); await sleep(800); await key('Tab', ['control']); await clean('another tab'); check('the tab did change', (await js('active().id')) !== first); await js(`tabs.filter((t) => t.id !== ${JSON.stringify(first)}).forEach((t) => closeTab(t.id)); 0`); await sleep(500);
      await start(); await guest.executeJavaScript(`history.pushState(0, '', '/colors?moved'); 0`); await clean('moved inside the page');
      await start(); await guest.executeJavaScript(`location.href = '/fonts'; 0`); await sleep(1000); await clean('another page'); await open(`${base}colors`); await sleep(800);
      await start(); win.unmaximize(); await clean('another size'); win.maximize(); await sleep(900);
      is('another tab, address or window size closes it, with nothing left', left, ['another tab', 'moved inside the page', 'another page', 'another size'].map((n) => [n, false, false, false, false]));
      // looks
      const theme = await js('settings.theme');
      for (const t of ['light', 'dark']) { await js(`settings.theme = '${t}'; applyTheme(true); 0`); await sleep(500); await colorOf('#img', { keep: true }); await shot(`loupe-card-${t}`); await aim(); await point(img.x + 197, img.y + 77); await shot(`loupe-${t}`); await key('Escape'); await esc(); }
      await js(`settings.theme = ${JSON.stringify(theme)}; applyTheme(true); 0`); is('the clipboard is still mine', await clipboard.readText(), 'mine'); clipboard.writeText(kept);
      const bad = await js('window.__errors'); check('no page errors with the loupe', !bad, bad);
    }

    /* ───────────── Contrast ───────────── */
    /** What the card tells of a text: both colors, the line of the contrast, the suggestion. */
    const pairNow = () => js(`(() => { const p = pageEls.color, hexes = [...p.querySelectorAll('.cc-formats .cc-head .cc-copy')].map((b) => b.dataset.copy); return [...hexes, p.querySelector('.cc-contrast')?.innerText.replace(/\\s+/g, ' ').trim() || '', p.querySelector('.cc-try .cc-copy')?.dataset.copy || '']; })()`);
    const pairOf = async (sel) => { await guest.executeJavaScript(`(document.querySelector(${JSON.stringify(sel)}) || document.querySelector('#host')?.shadowRoot?.querySelector(${JSON.stringify(sel)}))?.scrollIntoView({ block: 'nearest' }); 0`); await sleep(80); let asked; const told = (_e, p) => { asked = [p.x, p.y, p.selectionText]; }; guest.once('context-menu', told); await rightClick(sel); await pickColor(); const got = await pairNow(); if (got.length < 4 && got[0] === '') console.log('R no contrast', sel, JSON.stringify([asked, await labels(), await shown(), await guest.executeJavaScript('`${getSelection()}`')])); await esc(); return got; };
    async function contrastPart() {
      const page = `${base}contrast`; await open(page); await sleep(1200);
      for (const [sel, name, want] of [['#best', 'Excellent', ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']], ['#good', 'Good', ['#767676', '#FFFFFF', 'Contrast 4.54 Good', '']], ['#low', 'Low, with a color that passes', ['#777777', '#FFFFFF', 'Contrast 4.47 Low', '#767676']],
        ['#large', 'large text', ['#777777', '#FFFFFF', 'Contrast 4.47 Good', '']], ['#bold', 'large bold text', ['#777777', '#FFFFFF', 'Contrast 4.47 Good', '']], ['#tight', 'a box as tall as its text', ['#FFCC00', '#123456', 'Contrast 8.41 Excellent', '']],
        ['#fancy', 'underlined, with a shadow', ['#FFFFFF', '#123456', 'Contrast 12.71 Excellent', '']], ['#own', 'with selection colors of its own', ['#C81E1E', '#FFFFFF', 'Contrast 5.73 Good', '']], ['#part', 'a part in another color', ['#C00000', '#FFFFFF', 'Contrast 6.47 Good', '']], ['#deep', 'in a component', ['#0A7D3C', '#000000', 'Contrast 4.01 Low', '#0B8741']]]) is(name, await pairOf(sel), want);
      for (const sel of ['#alpha', '#faded', '#modern']) { const got = await pairOf(sel); check(`see-through: ${sel}`, /^#(7F7F7F|808080)$/.test(got[0]) && got[1] === '#FFFFFF' && /^Contrast (4|3\.9\d) Low$/.test(got[2]) && !!got[3] === (sel !== '#faded'), got); }
      const varies = await pairOf('#varies'); check('a background that varies: the worst part counts', varies[1] === '#FFFFFF' && /^Contrast (2\.[5-9]\d?|3(\.\d+)?|4\.[0-3]\d?) Low Background varies$/.test(varies[2]), varies);
      const torn = await pairOf('#torn'); check('and nothing is suggested when nothing passes', /^Contrast 1(\.\d+)? Low Background varies$/.test(torn[2]) && !torn[3], torn);
      const subtle = await pairOf('#subtle'); check('white and #F3F3F3 with black text: worst ratio, no “Background varies”', subtle[1] === '#FFFFFF' && /^Contrast 18\.[6-9]\d Excellent$/.test(subtle[2]) && !subtle[3], subtle);
      const edge = await pairOf('#edge'); check('white and #F3F3F3 when the rating changes: “Background varies”', edge[1] === '#FFFFFF' && /^Contrast 4\.0\d Low Background varies$/.test(edge[2]) && !!edge[3], edge);
      // right click 3 px past the end of a selected line still measures its contrast
      const pastEnd = await guest.executeJavaScript(`(() => { scrollTo(0, 0); const el = document.querySelector('#best'); getSelection().selectAllChildren(el); const r = document.createRange(); r.selectNodeContents(el.firstChild); const b = r.getClientRects()[0]; return { x: Math.round(b.right + 3), y: Math.round(b.top + b.height / 2) }; })()`);
      await sleep(100); mouse(guest, pastEnd.x, pastEnd.y, 'right'); await sleep(450); await pickColor();
      is('right click 3 px after the end of a selected line still measures contrast', await pairNow(), ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']); await esc();
      // layers over part of the text and pointer-events: none layers
      is('layer over part of the line: can’t be measured, never counts as background', await pairOf('#partial'), ['Couldn’t measure the contrast of this text', '']);
      is('click-through layer (pointer-events: none) is noticed', await pairOf('#ghost'), ['Couldn’t measure the contrast of this text', '']);
      is('invisible scrim (opacity: 0) does not block contrast', await pairOf('#hidden-scrim'), ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']);
      is('own ::after overlay on part of the line is noticed', await pairOf('#fade-own'), ['Couldn’t measure the contrast of this text', '']);
      is('own ::before accent bar away from the text does not block contrast', await pairOf('#accent-bar'), ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']);
      is('transparent parent ::after does not hide a scrim underneath it', await pairOf('#under-card-scrim'), ['Couldn’t measure the contrast of this text', '']);
      is('parent ::before with negative z-index behind the text does not block contrast', await pairOf('#over-card-bg'), ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']);
      is('slotted text inside a web component measures contrast', await pairOf('#slot-host'), ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']);
      is('slotted text under a bordered card scrim is noticed', await pairOf('#slot-scrim'), ['Couldn’t measure the contrast of this text', '']);
      is('slotted span under a shadow overlay is noticed', await pairOf('#slot-span-scrim span'), ['Couldn’t measure the contrast of this text', '']);
      const shadowDirect = await guest.executeJavaScript(`(() => { const el = document.querySelector('#shadow-direct'); el.scrollIntoView({ block: 'center' }); const t = el.shadowRoot.firstChild; getSelection().setBaseAndExtent(t, 0, t, t.length); const r = document.createRange(); r.selectNodeContents(t); const b = r.getClientRects()[0]; return { x: Math.round(b.x + 20), y: Math.round(b.y + b.height / 2) }; })()`);
      await sleep(100); mouse(guest, shadowDirect.x, shadowDirect.y, 'right'); await sleep(450); await pickColor();
      is('direct shadow root text under a scrim is noticed', await pairNow(), ['Couldn’t measure the contrast of this text', '']); await esc();
      const line2 = await guest.executeJavaScript(`(() => { const el = document.querySelector('#multi-partial'); el.scrollIntoView({ block: 'center' }); getSelection().selectAllChildren(el); const r = document.createRange(); r.selectNodeContents(el.firstChild); const b = r.getClientRects()[1]; return { x: Math.round(b.x + 40), y: Math.round(b.y + b.height / 2) }; })()`);
      await sleep(100); mouse(guest, line2.x, line2.y, 'right'); await sleep(450); await pickColor();
      is('multi-line with a layer over line 1 measures only the clear line', await pairNow(), ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']); await esc();
      // the suggestion, measured again
      const again = []; for (const sel of ['#low', '#alpha', '#varies', '#deep']) { const [, , , better] = await pairOf(sel); if (!better) { again.push([sel, 'none']); continue; }
        await guest.executeJavaScript(`(() => { const e = document.querySelector('${sel}') || document.querySelector('#host').shadowRoot.querySelector('${sel}'); e.dataset.was = e.style.color; e.style.color = '${better}'; })()`); const now = await pairOf(sel); again.push([sel, now[0] === better, / Good/.test(now[2]), now[3]]);
        await guest.executeJavaScript(`(() => { const e = document.querySelector('${sel}') || document.querySelector('#host').shadowRoot.querySelector('${sel}'); e.style.color = e.dataset.was; })()`); }
      await guest.executeJavaScript('scrollTo(0, 0); 0'); await sleep(200);
      is('the suggestion passes when measured again', again, ['#low', '#alpha', '#varies', '#deep'].map((s) => [s, true, true, '']));
      for (const [sel, name] of [['#plain', 'over a shape'], ['#under', 'partly under a clear shape']]) is(`SVG text ${name}`, await pairOf(sel), ['#FFCC00', '#123456', 'Contrast 8.41 Excellent', '']);
      for (const sel of ['#clip', '#group', '#boxed', '#label']) { const got = await pairOf(sel); is(`no number when it can’t be measured: ${sel}`, got, ['Couldn’t measure the contrast of this text', '']); }
      // choosing a side
      const kept = await clipboard.readText(); await rightClick('#own'); await pickColor(); await js('window.__sfxLog = []; settings.sounds = true; 0'); const first = (await shown()).slice(0, 2);
      await key('Tab'); await key('Tab'); await key('Return'); await sleep(200); const second = (await shown()).slice(0, 2); await shot('contrast-back'); const sound = await js('settings.sounds = false; window.__sfxLog');
      is('the formats are those of the chosen color, by keyboard too', [first, second, await js('document.activeElement.dataset.side'), (await js('dictSay.textContent')).includes('#FFFFFF')], [['#C81E1E', 'rgb(200, 30, 30)'], ['#FFFFFF', 'rgb(255, 255, 255)'], 'back', true]); check('with a sound', sound.includes('select'), sound);
      await key('Tab'); await key('Tab'); await key('Return'); await sleep(250); is('and are the ones copied', await clipboard.readText(), '#FFFFFF'); await esc(); clipboard.writeText(kept);
      // the selection and the letters come back
      await guest.executeJavaScript(`getSelection().removeAllRanges(); scrollTo(0, 0); 0`); const rest = async () => (await guest.capturePage({ x: 40, y: 0, width: 400, height: 200 })).toBitmap().toString('base64'); await rightClick('#best'); await sleep(300); const before = await rest(); await pickColor(); await sleep(300); check('the letters and the selection are back', before === await rest()); await esc();
      is('and nothing of ours stays in the page', await guest.executeJavaScript(`[document.adoptedStyleSheets.length, Symbol.for('kona.plain') in window]`), [0, false]);
      // iframes and zoom
      const inFrame = async (name) => { const f = guest.mainFrame.frames.find((x) => x.name === name); await f.executeJavaScript('getSelection().selectAllChildren(document.body); 0'); await sleep(200); const b = await guest.executeJavaScript(`(() => { const b = document.querySelector('[name=${name}]').getBoundingClientRect(); return { x: b.x + ${name === 'turned' ? 'b.width - 60' : '60'}, y: b.y + ${name === 'turned' ? 'b.height - 30' : '30'} }; })()`);
        guest.debugger.attach('1.3'); for (const type of ['mousePressed', 'mouseReleased']) await spy.real('Input.dispatchMouseEvent', { type, ...b, button: 'right', clickCount: 1 }); guest.debugger.detach(); await sleep(450); await pickColor(); const got = await pairNow(); await esc(); return got; };
      const FRAME = ['#FFCC00', '#663399', 'Contrast 5.55 Good', '']; is('in an iframe the page fades: no number', await inFrame('dim'), ['Couldn’t measure the contrast of this text', '']); is('in an iframe the page cuts, only what shows', await inFrame('cut'), FRAME);
      await guest.executeJavaScript(`document.querySelector('#scroll').scrollTop = 6000; getSelection().selectAllChildren(document.querySelector('#long')); 0`); await sleep(200); const deep = await guest.executeJavaScript(`(() => { const b = document.querySelector('#scroll').getBoundingClientRect(); return { x: b.x + 40, y: b.y + 30 }; })()`); mouse(guest, deep.x, deep.y, 'right'); await sleep(500); await pickColor(); is('far down a very long selection', await pairNow(), ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']); await esc();
      is('with a shadow and transitions', await pairOf('#animated'), ['#000000', '#FFFFFF', 'Contrast 21 Excellent', '']); await sleep(200); is('whose shadow is back at once, with no animation left', await guest.executeJavaScript(`[getComputedStyle(document.querySelector('#animated')).textShadow, document.getAnimations().length]`), ['rgb(0, 0, 0) 0px 0px 4px', 0]);
      for (const name of ['cross', 'turned']) is(`in an iframe of another site: ${name}`, await inFrame(name), FRAME);
      guest.setZoomFactor(1.5); await sleep(500); is('at 150%, where the size is still the site’s', [await pairOf('#low'), await pairOf('#large'), await inFrame('cross')], [['#777777', '#FFFFFF', 'Contrast 4.47 Low', '#767676'], ['#777777', '#FFFFFF', 'Contrast 4.47 Good', ''], FRAME]); guest.setZoomFactor(1); await sleep(400);
      // looks and languages
      const theme = await js('settings.theme'); for (const t of ['light', 'dark']) { await js(`settings.theme = '${t}'; applyTheme(true); 0`); await sleep(500); for (const sel of ['#low', '#varies', '#clip']) { await rightClick(sel); await pickColor(); await shot(`contrast-${sel.slice(1)}-${t}`); await esc(); } }
      await js(`settings.theme = ${JSON.stringify(theme)}; applyTheme(true); 0`);
      for (const [lang, want] of [['pt-BR', 'Contraste 4.47 Baixo'], ['es', 'Contraste 4.47 Bajo']]) { await js(`setLanguage('${lang}'); 0`); await sleep(300); await rightClick('#low'); await pickColor(); is(`in ${lang}`, (await pairNow())[2], want); await shot(`contrast-${lang}`); await esc(); } await js(`setLanguage('en'); 0`); await sleep(300);
      wc.debugger.attach('1.3'); await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] }); await rightClick('#low'); await pickColor(); await shot('contrast-forced'); await esc(); await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] }); wc.debugger.detach();
      const bad = await js('window.__errors'); check('no page errors with the contrast', !bad, bad);
    }

    /* ───────────── Style guide ───────────── */
    const guideNow = () => js(`({ open: guideOpen(), colors: [...$$('#sg .sg-color')].map((b) => b.textContent), text: $('#sg')?.innerText.replace(/\\s+/g, ' ').trim(), fonts: [...$$('#sg .sg-font')].map((f) => [$('button', f).title, ...[...$$('p', f)].map((p) => p.textContent), !!$('.sg-drawn', f)]), note: $('.sg-note')?.textContent || '', say: guideSay.textContent.trim(), busy: guide.busy })`);
    /** Waits for the reading to end, and how long it took. */
    const guideRead = async (ms = 6000) => { const t = Date.now(); await until(() => js('!!guide.tab && !guide.busy && !!(guide.colors || guide.colors === false || !guide.wv || guideShut(guide.tab))'), ms); return { took: Date.now() - t, ...(await guideNow()) }; };
    const clickOn = async (sel) => { const p = await js(`(() => { const e = $(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x), y: Math.round(p.y) }); await sleep(80); mouse(wc, p.x, p.y); await sleep(250); };
    const guideByMenu = async (x = 900, y = 420) => { await js('sidebarOpen() && toggleSidebar(false); 0'); mouse(guest, x, y, 'right'); await sleep(450); const has = (await labels()).includes('Style guide'); await choose(0, 'Style guide'); return has; };
    const waitFor = async (color, ms = 6000) => { await until(async () => (await guideNow()).colors[0] === color, ms); return (await guideNow()).colors[0]; };
    async function guidePart() {
      const kept = await clipboard.readText(); await open(`${base}guide`); await sleep(1000);
      const none = !(await js(`$('#sbv-main').innerText`)).includes('Style guide'), reads = () => spy.attach, before = reads();
      await js('window.__sfxLog = []; settings.sounds = true; 0'); check('in the menu of an empty area, with no row in the sidebar', (await guideByMenu()) && none); let g = await guideRead();
      const counted = await js(`api.ctxDo(guide.wv.getWebContentsId(), 'styleGuide').then((r) => r.colors.map(([c, n]) => [colorHex(cssChannels(c)), n]).filter(([c]) => !/C85A$/.test(c)))`);
      is('every color with its number of elements: components, icons and iframes of the site; no photo, hidden part or other site', counted.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), [...GUIDED].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
      is('24 colors, the most used first', [g.colors.length, g.colors[0], g.colors.slice(1, 3).sort(), g.colors.slice(3, 5).sort(), g.note], [24, '#C81E1E', ['#0A7D3C80', '#123456'], ['#663399', '#FFCC00'], '']);
      check('told to a screen reader', g.say === '32 colors, 5 fonts.', g.say);
      is('every font that draws the page and its iframes, the most used first, with its weights and sizes, each in itself', g.fonts.slice(0, 1).concat(g.fonts.slice(1, 5).filter((f) => !/Symbol|Emoji/.test(f[0])).sort((a, b) => b[0].localeCompare(a[0]))), [GUIDE_FONTS[0], GUIDE_FONTS[2], GUIDE_FONTS[3], GUIDE_FONTS[1]]); check('and the font of a star, by its real name', g.fonts.some((f) => /Symbol|Emoji/.test(f[0])), g.fonts);
      check('nothing of Kona is left in the page', !(await guest.executeJavaScript(`document.querySelectorAll('html > :not(head, body)').length`))); console.log('R read in', g.took, 'ms'); await shot('guide');
      await clickOn('[data-act=guide-all]'); is('“Show all” brings the rest', (await guideNow()).colors.length, 32);
      clipboard.writeText('mine'); await clickOn('#sg .sg-color:nth-child(2)'); g = await guideNow(); is('a click copies it, and the view stays', [await clipboard.readText(), await js(`$('#toast').textContent`), g.open], [g.colors[1], 'Copied', true]);
      await js(`$('#sg .sg-font').scrollIntoView({ block: 'start' }); 0`); await sleep(200); await shot('guide-fonts');
      await clickOn('#sg .sg-font button'); is('a click on a font copies its name', await clipboard.readText(), 'Inter');
      await clickOn('[data-act=guide-css]'); const css = await clipboard.readText(); const parsed = await guest.executeJavaScript(`(() => { const s = new CSSStyleSheet(); s.replaceSync(${JSON.stringify(css)}); const st = s.cssRules[0].style; return [s.cssRules.length, st.length, st.getPropertyValue('--color-32') !== '', st.getPropertyValue('--font-1')]; })()`);
      is('“Copy all as CSS”: valid, with every color and font', [css.split('\n')[1], ...parsed], ['  --color-1: #C81E1E;', 1, 37, true, '"Inter"']);
      const heard = await js('settings.sounds = false; window.__sfxLog'); check('with sounds', heard.includes('open') && heard.includes('tick') && heard.filter((x) => x === 'select').length >= 2, heard);
      check('one connection per reading, and none left', reads() - before === 2 && tidy(), [reads() - before, spy]);
      // the keyboard
      await js(`$('#sb-back').focus({ focusVisible: true }); 0`); const path = []; for (let i = 0; i < 3; i++) { await key('Down'); path.push(await js(`document.activeElement.dataset.key || document.activeElement.textContent`)); } await key('Return'); await sleep(200);
      is('the arrows reach “Refresh” and the colors, and Enter copies', [path, await clipboard.readText()], [['Refresh', ...g.colors.slice(0, 2)], g.colors[1]]);
      // the page changes, moves on, and the tab too
      await guest.executeJavaScript(`document.body.insertAdjacentHTML('afterbegin', '<p style="color:#ABCDEF">New</p>'.repeat(50)); 0`); await sleep(300); const same = (await guideNow()).colors[0]; await clickOn('[data-act=guide-refresh]'); is('“Refresh” reads the same page again', [same, await waitFor('#ABCDEF')], ['#C81E1E', '#ABCDEF']);
      await open(`${base}guide`); await waitFor('#C81E1E'); const l = await guest.executeJavaScript(`(() => { const b = document.querySelector('#go').getBoundingClientRect(); return { x: b.x + 20, y: b.y + 8 }; })()`); mouse(guest, l.x, l.y);
      await until(async () => (await guideNow()).colors.includes('#345678')); g = await guideNow(); is('a click on a link of the page keeps it open, with the colors of the next page', [g.open, [...g.colors].sort()], [true, ['#345678', '#FFCC00']]);
      const first = await js('active().id'); await js(`openInBackground(${JSON.stringify(`${base}guide`)}); 0`); await sleep(1500); await key('Tab', ['control']); is('Ctrl+Tab: the other tab’s', [await waitFor('#C81E1E'), (await guideNow()).open], ['#C81E1E', true]);
      const tabAt = await js(`(() => { const r = tabEl(tabs.find((t) => t.id === ${JSON.stringify(first)})).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); mouse(wc, tabAt.x, tabAt.y); await until(async () => (await guideNow()).colors.includes('#345678')); g = await guideNow(); is('and by a click on a tab', [g.open, g.colors.length], [true, 2]);
      await guest.executeJavaScript(`document.body.innerHTML = '<p style="color:#010203">Moved</p>'; history.pushState(0, '', '/moved'); 0`); await until(async () => (await guideNow()).colors.includes('#010203')); check('an address changed by the page itself', (await guideNow()).colors.includes('#010203'), await guideNow());
      await js(`tabs.filter((t) => t.id !== ${JSON.stringify(first)}).forEach((t) => closeTab(t.id)); 0`); await sleep(400);
      // an app: its own scroll, and a screen for each #address
      await open(`${base}guide2`); await waitFor('#345678', 3000); await guest.executeJavaScript(`document.body.innerHTML = '<main style="height:300px;overflow:auto"><p style="color:#0A0B0C">Above</p><div style="height:5000px"></div><p>End</p></main>'; document.querySelector('main').scrollTop = 5000; location.hash = '#/inbox'; 0`);
      await until(async () => (await guideNow()).colors.includes('#0A0B0C')); check('another # address is read, with what an inner scroll took out of sight', (await guideNow()).colors.includes('#0A0B0C'), await guideNow());
      await key('t', ['control']); await sleep(500); g = await guideNow(); is('Ctrl+T keeps it open', [g.open, /^No page open/.test(g.text), await js('$("[data-act=guide-css]").hidden')], [true, true, true]);
      await key('v', ['alt']); await until(() => js('ovOpen()'), 3000); const over = await js('ovOpen()'); await key('Escape'); await sleep(400); is('Esc closes the overview over it first', [over, await js('ovOpen()'), (await guideNow()).open], [true, false, true]);
      await js(`closeTab(active().id); 0`); await sleep(400); await js(`navigate(active(), ${JSON.stringify(`view-source:${base}guide`)}); 0`); await sleep(1500); g = await guideRead(); check('the source code of a page', /^Couldn’t read this page/.test(g.text), g);
      // nothing to read
      await open(`${base}a.pdf`); await sleep(1500); g = await guideRead(); check('a PDF: a message, not the colors of the viewer', /^Couldn’t read this page See why$/.test(g.text) && g.say === 'Couldn’t read this page', g); await shot('guide-fail');
      await open('http://127.0.0.1:1/'); await sleep(1000); g = await guideRead(); check('a page that didn’t open', /^Couldn’t read this page/.test(g.text), g);
      await open(base); await js(`document.querySelector('#sidebar') && newTab(); 0`); await sleep(600);
      // by ">" in the address bar, here on a new tab
      for (const c of '>style gu') { wc.sendInputEvent({ type: 'keyDown', keyCode: c }); wc.sendInputEvent({ type: 'char', keyCode: c }); wc.sendInputEvent({ type: 'keyUp', keyCode: c }); await sleep(30); } await sleep(400); await shot('guide-command'); await key('Return'); await sleep(700);
      g = await guideNow(); is('by “>” in the address bar; a new tab gets a message', [g.open, g.text], [true, 'No page open Open a site to see the colors and fonts it uses.']); await shot('guide-newtab');
      await js(`closeTab(active().id); 0`); await sleep(500);
      // a page too big: stops in time, and the page goes on working
      await open(`${base}huge`); await until(() => js('!active().loading'), 20000); await sleep(1500);
      const beat = `(ms) => new Promise((done) => { let last = performance.now(), worst = 0; const end = last + ms, f = (now) => { worst = Math.max(worst, now - last); last = now; now < end ? requestAnimationFrame(f) : done(Math.round(worst)); }; requestAnimationFrame(f); })`;
      const idle = await guest.executeJavaScript(`(${beat})(1500)`); const worst = guest.executeJavaScript(`(${beat})(4500)`); await js('leaveGuide(); renderSub(); 0'); const t0 = Date.now(); g = await guideRead(8000); const took = Date.now() - t0;
      check('a huge page: stops in 3 s with what it read, and says so', took < 3600 && g.colors.length >= 3 && g.fonts[0]?.[0] === 'Arial' && /couldn’t read the whole page/.test(g.note) && /whole page/.test(g.say), [took, g]); const slow = await worst;
      check('and the page never stops', slow < 150, { idle, worst: slow }); await shot('guide-partial');
      guest.executeJavaScript('const end = Date.now() + 6000; while (Date.now() < end); 0').catch(() => {}); await sleep(200); await js('leaveGuide(); renderSub(); 0'); const t1 = Date.now(); g = await guideRead(8000); check('a page that never answers: the message, in 3 s', Date.now() - t1 < 3600 && /^Couldn’t read this page/.test(g.text), [Date.now() - t1, g.text]); await sleep(3500);
      // looks, languages, private window
      const theme = await js('settings.theme'); await open(`${base}guide`); await waitFor('#C81E1E');
      for (const t of ['light', 'dark']) { await js(`settings.theme = '${t}'; applyTheme(true); 0`); await sleep(500); await shot(`guide-${t}`); } await js(`settings.theme = ${JSON.stringify(theme)}; applyTheme(true); 0`);
      for (const [lang, title, some] of [['pt-BR', 'Guia de estilo', 'Mostrar todas (32)'], ['es', 'Guía de estilo', 'Mostrar todos (32)']]) { await js(`setLanguage('${lang}'); openSidebarView('guide'); 0`); await guideRead(); is(`in ${lang}`, await js(`[$('#sb-subtitle').textContent, $('[data-act=guide-all]').textContent]`), [title, some]); await shot(`guide-${lang}`); }
      await js(`setLanguage('en'); toggleSidebar(false); 0`); await sleep(400);
      app.setAccessibilitySupportEnabled(true); await sleep(1000); const ears = await listen(); await guideByMenu(); await guideRead(); await sleep(900); ears.stop(); app.setAccessibilitySupportEnabled(false); check('Windows tells a screen reader', ears.said.some((x) => /32 colors, 5 fonts/.test(x)), ears.said);
      await key('Escape'); await key('Escape'); await sleep(300); check('Esc closes it', !(await js('sidebarOpen()')));
      const bad = await js('window.__errors'); check('no page errors with the Style guide', !bad, bad);
      const main = wc; wc = (await openPrivate(BrowserWindow.fromWebContents(wc))).webContents; await js(`${WATCH} settings.sounds = false; 0`);
      await open(`${base}guide`); await sleep(1000); const sent = []; guest.session.webRequest.onSendHeaders((d) => sent.push(d.url)); hits = 0; await guideByMenu(); g = await guideRead();
      is('works in a private window', [await js('library.isPrivate()'), g.colors.length, g.colors[0]], [true, 24, '#C81E1E']); check('without any request', !hits && !sent.length, sent);
      const own = BrowserWindow.fromWebContents(wc); wc = main; own.close(); await sleep(400); clipboard.writeText(kept);
    }
    /** Real sites: how long, how many, and the first ones, to compare with the screenshot. */
    async function realGuidePart() {
      for (const url of ['https://en.wikipedia.org/wiki/Mauna_Kea', 'https://github.com/electron/electron', 'https://www.bbc.com/news', 'https://stripe.com/']) {
        await js('sidebarOpen() && toggleSidebar(false); 0'); await open(url); await until(() => js('!active().loading'), 9000); await sleep(1500); await js(`openSidebarView('guide'); 0`); const g = await guideRead();
        const size = await guest.executeJavaScript(`[document.querySelectorAll('*').length, getComputedStyle(document.body).color]`), text = await js(`colorHex(cssChannels(${JSON.stringify(size[1])}))`);
        check(`Style guide of a real site: ${new URL(url).host}`, g.colors.length > 3 && g.fonts.length && !g.note, { took: g.took, elements: size[0], fonts: g.fonts, total: await js('guide.colors.length'), first: g.colors.slice(0, 8), note: g.note, bodyText: text, listed: await js(`guide.colors.includes(${JSON.stringify(text)})`) }); await shot(`real-guide-${new URL(url).host}`); await js(`$('#sg .sg-font')?.scrollIntoView({ block: 'start' }); 0`); await sleep(200); await shot(`real-guide-fonts-${new URL(url).host}`);
      }
    }

    /* ───────────── Keyboard ───────────── */
    async function keysPart() {
      const kept = await clipboard.readText(), where = () => js(`(() => { const a = document.activeElement; return a === menuEl ? 'menu' : dictEl.contains(a) ? a.dataset.copy || a.textContent : a.tagName; })()`);
      const ring = () => js(`(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; })()`);
      const goTo = async (label) => { for (let i = 0; i < 25 && (await js('ctx.items[ctx.sel]?.label')) !== label; i++) await key('Down'); };
      await open(base); await lookUp('#w1'); let s = await state();
      check('the definition still opens by itself, with the keyboard on the menu', isDef(s) && (await where()) === 'menu', s);
      await goTo('Copy'); await key('Tab'); is('Tab goes into the card', [await where(), await ring()], ['More definitions', true]);
      await key('Tab'); is('then to the chosen tab', [await where(), await ring()], ['Definition', true]);
      await key('Tab', ['shift']); await key('Tab', ['shift']); is('Shift+Tab goes back to the menu, on the same item', [await where(), await js('ctx.items[ctx.sel].label')], ['menu', 'Copy']);
      await key('Tab'); await js('window.__sfxLog = []; settings.sounds = true; 0'); await key('Right'); await sleep(900); is('→ from a button goes to “Font”, focus included', [await where(), (await state()).active, await shown()], ['Font', 'Font', ARIAL]);
      await key('Right'); await sleep(900); is('and to “Color”', [await where(), (await state()).active], ['Color', 'Color']); await key('Right'); await sleep(100); is('where it ends', await where(), 'Color');
      is('with a sound for each', (await js('settings.sounds = false; window.__sfxLog')).filter((x) => x === 'select'), ['select', 'select']); await shot('keys-tab');
      const formats = await shown(), copied = []; await key('Tab'); // around the menu
      is('Tab from the last one goes to the menu', await where(), 'menu');
      for (const f of formats) { await key('Tab'); while (!(await js('document.activeElement.dataset.copy || document.activeElement === menuEl'))) await key('Tab'); await key('Return'); await sleep(200); copied.push([await clipboard.readText(), await where(), await ring()]); }
      is('Enter copies each format, with the card open and the focus in place', copied, formats.map((f) => [f, f, true])); check('still open', (await state()).on && (await js('ctx.open'))); await shot('keys-copy');
      await key('Left'); await key('Left'); await sleep(500); is('← goes all the way back', [await where(), (await state()).active], ['Definition', 'Definition']);
      await key('Tab', ['shift']); await key('Escape'); await sleep(300); check('Esc in the card closes both and gives the keyboard back to the page', !(await js('ctx.open')) && !(await state()).on && (await where()) === 'WEBVIEW', await where());

      await open(`${base}fonts`); await rightClick('#sys'); await guest.executeJavaScript(`document.querySelector('#sys').remove(); 0`); await goTo('Identify font'); await key('Return'); await until(async () => (await shown()).length);
      const n = await js('tabs.length'); await key('Tab'); is('“See why” is reached', [await where(), await ring()], ['See why', true]); await shot('keys-why'); await key('Return'); await sleep(600);
      check('and opens the documentation', (await js('tabs.length')) === n + 1 && /FONTS\.md#why-it-can-fail$/.test(await js('tabs[tabs.indexOf(active()) + 1].url')) && !(await js('ctx.open'))); await js('closeTab(tabs[tabs.indexOf(active()) + 1].id); 0'); await sleep(300);
      await rightClick('#web'); await key('Tab'); await sleep(200); check('without a card, Tab still closes the menu', !(await js('ctx.open')));

      wc.debugger.attach('1.3'); await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] }); await sleep(200);
      await rightClick('#web'); await goTo('Identify color'); await key('Return'); await until(async () => (await shown()).length); await key('Tab'); const a = await ring(); await shot('keys-contrast-button');
      for (let i = 0; i < 12 && (await where()) !== 'Color'; i++) await key('Tab'); const look = await js(`(() => { const s = getComputedStyle(document.activeElement); return [document.activeElement.textContent, s.outlineColor !== s.backgroundColor && parseFloat(s.outlineOffset) <= -4, s.fontWeight]; })()`);
      is('high contrast: the focus shows, on the chosen tab too, which isn’t told by color alone', [a, ...look], [true, 'Color', true, '600']); await shot('keys-contrast-tab'); await esc();
      await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] }); wc.debugger.detach(); clipboard.writeText(kept);
    }

    /* ───────────── Copying from the font page, and Google Fonts ───────────── */
    async function fontCardPart() {
      const kept = await clipboard.readText();
      const buttons = () => js(`[...pageEls.font.querySelectorAll('button')].map((b) => b.textContent)`);
      const press = async (i, wait = 250) => { const p = await js(`(() => { const r = pageEls.font.querySelectorAll('button')[${i}].getBoundingClientRect(); return { x: r.x + Math.min(20, r.width / 2), y: r.y + Math.min(10, r.height / 2) }; })()`); wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x), y: Math.round(p.y) }); await sleep(60); mouse(wc, p.x, p.y); await sleep(wait); return clipboard.readText(); };
      /** What a page makes of the copied CSS. */
      const applied = (css) => guest.executeJavaScript(`(() => { const e = document.createElement('i'); e.style.cssText = ${JSON.stringify(css)}; return [e.style.fontFamily, e.style.fontWeight, e.style.fontSize, e.style.length]; })()`);
      await open(`${base}fonts`); await sleep(500);
      await rightClick('#sys'); await choose(); is('a font Google Fonts doesn’t have: no button for it', await buttons(), ['Georgia', 'Copy as CSS']); await shot('font-card-absent');
      await js('window.__sfxLog = []; settings.sounds = true; 0');
      is('a click on the name copies only the name', await press(0), 'Georgia'); const css = await press(1);
      is('“Copy as CSS” copies what the card shows', css, 'font-family: "Georgia";\nfont-weight: 600;\nfont-size: 20px;');
      is('each with the sounds', await js('settings.sounds = false; __sfxLog'), ['tick', 'select', 'tick', 'select']);
      check('nothing closes, and a screen reader is told', (await js(`ctx.open && dictEl.classList.contains('show') && $('#toast').getAttribute('role') === 'status' && $('#toast').textContent`)) === 'Copied'); await esc();
      await rightClick('#long'); await choose(); const long = await press(0), odd = await press(1), got = await applied(odd); await shot('font-card-long'); await esc();
      check('a name with spaces and quotes is still valid CSS', long.includes('"') && got[3] === 3 && JSON.parse(got[0]) === long && got[1] === '400' && got[2] === '16px', [long, odd, got]);

      const sent = [], nets = [...new Set([guest.session, session.defaultSession])]; for (const n of nets) n.webRequest.onSendHeaders((d) => sent.push(d.url)); hits = 0;
      await rightClick('#web'); is('a font Google Fonts has', await choose(), ['Inter', '650', '18.3 px']); is('has the button', await buttons(), ['Inter', 'Copy as CSS', 'Google Fonts']);
      is('and its CSS', await press(1), 'font-family: "Inter";\nfont-weight: 650;\nfont-size: 18.3px;');
      await sleep(1500); is('without any request before the click', [hits, ...sent], [0]); await shot('font-card-present');
      for (const want of ['Inter', 'Copy as CSS', 'Google Fonts']) { await key('Tab'); while ((await js('document.activeElement === menuEl'))) await key('Tab'); is('the keyboard reaches', await js('document.activeElement.textContent'), want); if (want === 'Inter') { await key('Return'); await sleep(150); is('and Enter copies', await clipboard.readText(), 'Inter'); } }
      const n = await js('tabs.length'), here = await js('active().id'); await key('Return'); await sleep(400);
      const next = 'tabs[tabs.indexOf(active()) + 1]'; is('Enter on “Google Fonts” opens its page in a background tab', [await js('tabs.length') - n, await js('active().id') === here, await js(`${next}.url`), await js('ctx.open')], [1, true, 'https://fonts.google.com/specimen/Inter', false]);
      /** What the real page says it is. */
      const real = async () => { const id = await js(`${next}.wv.getWebContentsId()`), t = webContents.fromId(id); let title = ''; await until(async () => /Google Fonts/.test(title = t.getTitle()) && /\S/.test(title.split('-')[0]), 15000); const h = await t.executeJavaScript('location.href').catch(() => ''); await js(`closeTab(${next}.id); 0`); await sleep(200); return [title, h]; };
      const inter = await real(); check('the real page is that font’s', /^Inter\b.*Google Fonts/.test(inter[0]), inter);
      for (const n of nets) n.webRequest.onSendHeaders(null);

      await open(`${base}google`); await sleep(1500);
      for (const [i, [family, weight]] of SERVED.entries()) { await rightClick(`#g${i}`); const [name] = await choose(), b = await buttons(); const url = await js(`pageEls.font.querySelector('[data-url]')?.dataset.url`); check(`${family} ${weight}, as Google serves it, has the button to its family`, name.startsWith(family) && b.length === 3 && url === `https://fonts.google.com/specimen/${family.replace(/ /g, '+')}`, [name, b, url]); if (family === 'Noto Sans JP' && b.length === 3) { await press(2, 400); const r = await real(); check('and a page with spaces in its name opens', /^Noto Sans J/.test(r[0]), r); } else await esc(); }

      await open(`${base}fonts`); const theme = await js('settings.theme');
      for (const [i, lang] of ['pt-BR', 'es'].entries()) { await js(`setLanguage('${lang}'); settings.theme = '${['light', 'dark'][i]}'; applyTheme(true); 0`); await sleep(500); await rightClick('#web'); await choose(); is(`in ${lang}`, (await buttons())[1], 'Copiar como CSS'); check('nothing painted over the glass', await clear()); await shot(`font-card-${lang}`); await esc(); }
      await js(`setLanguage('en'); settings.theme = ${JSON.stringify(theme)}; applyTheme(true); 0`); await sleep(300);
      clipboard.writeText(kept); const bad = await js('window.__errors'); check('no page errors with the font page', !bad, bad); await open(base);
    }

    /* ───────────── The failure and “See why” ───────────── */
    async function whyPart() {
      const WHY = /^https:\/\/github\.com\/ruben-acevedo\/kona\/blob\/main\/docs\/FONTS\.md#why-it-can-fail$/; // that the section exists: tests/unit/dom/panels.js
      /** Text that goes away with the menu open. */
      const fail = async (sel = '#sys') => { await rightClick(sel); await guest.executeJavaScript(`document.querySelector('${sel}').remove(); 0`); return choose(); };
      /** Clicks the card's button with the mouse: what was heard, and what is different in the tabs. */
      const press = async () => {
        const here = await js('active().id'), p = await js(`(() => { const r = dictEl.querySelector('.cd-page.on .cd-more').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        await js('window.__before = tabs.map((t) => t.id); window.__sfxLog = []; settings.sounds = true; 0');
        wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x), y: Math.round(p.y) }); await sleep(80); mouse(wc, p.x, p.y); await sleep(600);
        const got = await js(`(() => { settings.sounds = false; const fresh = tabs.filter((t) => !__before.includes(t.id)); return { heard: __sfxLog, fresh: fresh.map((t) => t.url), next: tabs.indexOf(fresh[0]) - tabs.indexOf(active()), stays: active().id === ${JSON.stringify(here)}, menu: ctx.open, card: dictEl.classList.contains('show') }; })()`);
        await js(`tabs.filter((t) => !__before.includes(t.id)).forEach((t) => closeTab(t.id)); 0`); await sleep(500);
        return got;
      };
      await open(base); await lookUp('#w2');
      const article = await press();
      await open(`${base}fonts`); is('text that is gone shows the failure', await fail(), [FAIL]);
      check('with “See why”, also told to a screen reader', (await js(`dictEl.querySelector('.cd-page.on .cd-more')?.textContent`)) === 'See why' && /identify this font\s+See why/.test(await js('dictSay.textContent')), await js('dictSay.textContent'));
      await shot('why'); const why = await press();
      check('“See why” opens the failures section in a background tab', why.fresh.length === 1 && WHY.test(why.fresh[0]) && why.stays && why.next === 1, why);
      check('and closes the menu and the card', !why.menu && !why.card, why);
      const same = ({ fresh, ...rest }) => JSON.stringify(rest);
      check('just like “Open article”, sounds included', /wikipedia/.test(article.fresh[0]) && same(why) === same(article) && `${why.heard}` === 'tick,select,tabOpen', [why, article]);

      // a part of the page closed to scripts (the layer of “Select text in image” is one)
      await open(`${base}fonts`);
      const shut = await guest.executeJavaScript(`(() => { const h = document.createElement('div'); document.body.prepend(h); const r = h.attachShadow({ mode: 'closed' }); r.innerHTML = '<span style="font:20px Georgia">Closed words here</span>'; const b = r.firstChild.getBoundingClientRect(); return { x: b.x + 30, y: b.y + b.height / 2 }; })()`);
      for (const clickCount of [1, 2]) for (const type of ['mouseDown', 'mouseUp']) guest.sendInputEvent({ type, x: Math.round(shut.x), y: Math.round(shut.y), button: 'left', clickCount });
      await sleep(400); mouse(guest, shut.x, shut.y, 'right'); await sleep(450);
      is('text in a closed shadow tree shows the failure', await choose(), [FAIL]); await esc();

      // a PDF: alone in the tab, and inside a page
      for (const inside of [false, true]) {
        const text = await openPdf(inside);
        const got = await choose();
        check(`selected text in a PDF${inside ? ' inside a page' : ''} shows the failure`, /words on line/.test(text) && `${got}` === FAIL && tidy(), { text, got }); await shot(`why-pdf${inside ? '-inside' : ''}`);
        check('with “See why”', WHY.test((await press()).fresh[0]));
      }

      // looks: themes, languages, little room
      const theme = await js('settings.theme');
      for (const t of ['light', 'dark']) { await js(`settings.theme = '${t}'; applyTheme(true); 0`); await open(`${base}fonts`); await fail(); check(`${t}: nothing painted over the glass`, await clear()); await shot(`why-${t}`); await esc(); }
      await js(`settings.theme = ${JSON.stringify(theme)}; applyTheme(true); 0`);
      for (const [lang, want] of [['pt-BR', ['Não foi possível identificar esta fonte', 'Ver por quê']], ['es', ['No se pudo identificar esta fuente', 'Ver por qué']]]) {
        await js(`setLanguage('${lang}'); 0`); await sleep(400); await open(`${base}fonts`); const [said] = await fail();
        is(`the failure in ${lang}`, [said, await js(`dictEl.querySelector('.cd-page.on .cd-more').textContent`)], want); await shot(`why-${lang}`); await esc();
      }
      await js(`setLanguage('en'); 0`); await sleep(300);
      const narrow = async (w, h) => { win.unmaximize(); win.setMinimumSize(300, 200); win.setContentSize(w, h); await sleep(700); };
      await open(`${base}fonts`); await narrow(760, 285);
      is('in a low window too', await fail('#web'), [FAIL]); const c = await cardBox(), [w, h] = await js('[innerWidth, innerHeight]');
      check('whole, with the button', c[0] >= 0 && c[1] >= 0 && c[2] <= w && c[3] <= h && await js(`(() => { const b = dictEl.querySelector('.cd-page.on .cd-more').getBoundingClientRect(), v = viewEl.getBoundingClientRect(); return b.width > 0 && b.right <= v.right && b.bottom <= v.bottom + 1; })()`), [c, w, h]); await shot('why-low'); await esc();
      win.maximize(); await sleep(900);
      await js(`window.__errors = window.__errors.replaceAll('ResizeObserver loop completed with undelivered notifications. | ', ''); 0`);

      // no internet: every request of the tab and of the interface is refused
      await open(`${base}fonts`); const nets = [...new Set([guest.session, session.defaultSession])];
      await Promise.all(nets.map(async (n) => { await n.setProxy({ proxyRules: 'http://127.0.0.1:1', proxyBypassRules: '<-loopback>' }); await n.closeAllConnections(); })); // a proxy that isn't there: the network emulation lets pages through
      const cut = await guest.executeJavaScript(`fetch('/text', { cache: 'no-store' }).then(() => false, () => true)`);
      is('without internet, a font is still read', [cut, ...(await fontOf('#sys'))], [true, 'Georgia', 'Semibold 600', '20 px']);
      is('and the failure and the button still show', [...(await fail()), await js(`dictEl.querySelector('.cd-page.on .cd-more').checkVisibility()`)], [FAIL, true]);
      const off = await press(); check('“See why” still opens its tab', off.fresh.length === 1 && WHY.test(off.fresh[0]) && off.stays, off);
      await Promise.all(nets.map((n) => n.setProxy({ mode: 'system' }))); await sleep(300);
      await open(base); // where the next part starts
    }

    if (ONLY === 'why') await whyPart();
    else if (ONLY === 'image') await imagePart();
    else if (ONLY === 'save') await savePart();
    else if (ONLY === 'real-image') await realImagePart();
    else if (ONLY === 'font-card') await fontCardPart();
    else if (ONLY === 'color') await colorPart();
    else if (ONLY === 'real') await realPart();
    else if (ONLY === 'color-card') await colorCardPart();
    else if (ONLY === 'keys') await keysPart();
    else if (ONLY === 'loupe') await loupePart();
    else if (ONLY === 'contrast') await contrastPart();
    else if (ONLY === 'guide') await guidePart();
    else if (ONLY === 'real-guide') await realGuidePart();
    else {
    if (ONLY !== 'tabs') {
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

    }

    await tabsPart();
    if (!ONLY) { await whyPart(); await fontCardPart(); await colorPart(); await colorCardPart(); await keysPart(); await loupePart(); await contrastPart(); await guidePart(); await open(base); }
    if (ONLY !== 'tabs') {
    // little room
    const calm = await js('window.__errors'); check('no page errors up to here', !calm, calm);
    win.unmaximize(); win.setMinimumSize(300, 200); await sleep(300);
    const inside = async () => { const c = await cardBox(), m = await menuBox(), [w, h] = await js('[innerWidth, innerHeight]'); return { ok: c[0] >= 0 && c[1] >= 0 && c[2] <= w && c[3] <= h && (c[0] >= m[2] || c[2] <= m[0]), c, m, window: [w, h] }; };
    win.setContentSize(760, 285); await sleep(700);
    await guest.executeJavaScript(`scrollTo(0, document.querySelector('#w1').getBoundingClientRect().top + scrollY - 50); 0`); await sleep(200);
    const tight = await lookUp('#w1');
    check('without room, the automatic definition stays away', !tight.text && (await js(`dict.cache.size`)) > 0, tight);
    const beside = await choose(); let at = await inside();
    check('but the font page opens beside the menu, in the window', beside.length === 3 && at.ok, at); await shot('font-beside');
    const tabsBeside = await state(); await key('Left'); await sleep(500); const back = await inside();
    check('with the tabs, and the definition opens there too', tabsBeside.tabs.length === 3 && (await state()).active === 'Definition' && back.ok && back.c[0] === at.c[0], { tabsBeside, back }); await shot('tabs-beside'); await esc();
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
      check(`${theme}: the same glass as the menu`, menuGlass === cardGlass && /blur/.test(cardGlass) && (await clear()), cardGlass.slice(0, 110));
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
    mainErrors = await js('window.__errors');
    wc = (await openPrivate(BrowserWindow.fromWebContents(wc))).webContents; await js(`${WATCH} 0`);
    await open(`${base}fonts`); await sleep(1000); count(guest.session); hits = 0; sent = [];
    is('works in a private window', [await js('library.isPrivate()'), ...(await fontOf('#web'))], [true, 'Inter', '650', '18.3 px']);
    check('without any request', !hits && !sent.length, sent);
    }
    }
    const err = mainErrors + await js('window.__errors');
    check('no page errors', !err, err);
  } catch (e) { check('script', false, e.stack); }
  console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  app.exit(0);
});
