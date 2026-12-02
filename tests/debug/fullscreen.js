// L5: fullscreen — page requesting fullscreen (like the YouTube button) and F11; sound: tab playing audio and muting.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-fs-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'fullscreen'); fs.mkdirSync(OUT, { recursive: true });
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Player</title><style>body{margin:0;font:15px sans-serif}#player{width:480px;height:270px;background:linear-gradient(135deg,#f7a823,#8b5cf6);display:grid;place-items:center;color:#fff;font-size:28px}</style></head>
<body><div id="player">VIDEO</div><button id="fs" onclick="document.getElementById('player').requestFullscreen()">Fullscreen</button>
<script>
function beep(){ const ctx = new AudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain(); g.gain.value = 0.02; o.connect(g).connect(ctx.destination); o.start(); window._ctx = ctx; }
</script></body></html>`;
const server = http.createServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(PAGE); });
app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let win; while (!(win = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = win.webContents;
  await sleep(3500);
  wc.on('console-message', (e) => { if (e.level === 'error' || /Uncaught/.test(e.message)) console.log('C error:', e.message); });
  const js = (c) => wc.executeJavaScript(c);
  const log = (...a) => console.log('R', ...a);
  await js(`settings.sounds = false; navigate(active(), ${JSON.stringify(url)}); 0`);
  let g; for (let i = 0; i < 60 && !g; i++) { g = webContents.getAllWebContents().find((w) => w.getType() === 'webview' && w.getURL() === url); await sleep(100); }
  await sleep(1200);
  const state = async () => ({
    window: win.isFullScreen(),
    toolbar: await js(`(() => { const t = document.querySelector('#toolbar'); const r = t.getBoundingClientRect(); return getComputedStyle(t).display !== 'none' && r.bottom > 1; })()`),
    page: await js(`(() => { const r = active().wv.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(','); })()`),
    screen: win.getBounds().width + 'x' + win.getBounds().height,
  });
  log('before:', JSON.stringify(await state()));
  // real click on the button (fullscreen request requires user gesture)
  const p = await g.executeJavaScript(`(() => { const r = document.querySelector('#fs').getBoundingClientRect(); return { x: Math.round(r.x + 10), y: Math.round(r.y + 8) }; })()`);
  g.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 }); g.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 });
  await sleep(1500);
  log('video in fullscreen:', JSON.stringify(await state()), '· element:', await g.executeJavaScript(`document.fullscreenElement?.id || 'none'`));
  fs.writeFileSync(path.join(OUT, 'video-fullscreen.png'), (await wc.capturePage()).toPNG());
  g.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); g.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await sleep(1500);
  log('Esc:', JSON.stringify(await state()));
  // F11
  g.focus(); g.sendInputEvent({ type: 'keyDown', keyCode: 'F11' }); g.sendInputEvent({ type: 'keyUp', keyCode: 'F11' });
  await sleep(1500);
  log('F11:', JSON.stringify(await state()));
  wc.sendInputEvent({ type: 'mouseMove', x: 600, y: 2 }); await sleep(700);
  log('F11, mouse at top → toolbar appears:', await js(`document.body.classList.contains('peek') && document.querySelector('#toolbar').getBoundingClientRect().top >= 0`));
  wc.sendInputEvent({ type: 'mouseMove', x: 600, y: 600 }); await sleep(900);
  log('mouse leaves → toolbar hides:', await js(`!document.body.classList.contains('peek')`));
  fs.writeFileSync(path.join(OUT, 'f11.png'), (await wc.capturePage()).toPNG());
  g.sendInputEvent({ type: 'keyDown', keyCode: 'F11' }); g.sendInputEvent({ type: 'keyUp', keyCode: 'F11' });
  await sleep(1500);
  log('F11 again:', JSON.stringify(await state()));
  // sound
  const b = await g.executeJavaScript(`(() => { const r = document.querySelector('#player').getBoundingClientRect(); return { x: Math.round(r.x + 20), y: Math.round(r.y + 20) }; })()`);
  g.sendInputEvent({ type: 'mouseDown', ...b, button: 'left', clickCount: 1 }); g.sendInputEvent({ type: 'mouseUp', ...b, button: 'left', clickCount: 1 });
  await g.executeJavaScript(`beep(); 0`, true);
  await sleep(2500);
  log('playing sound:', g.isCurrentlyAudible(), '· tab shows:', await js(`(() => { const el = document.querySelector('#tabs .tab.active'); return (el.classList.contains('audible') ? 'sound' : 'none') + ' · button: ' + (el.querySelector('.snd').hidden ? 'hidden' : el.querySelector('.snd').title); })()`));
  await js(`document.querySelector('#tabs .tab.active .snd').click(); 0`); await sleep(500);
  log('click mutes:', g.isAudioMuted(), '· tab:', await js(`document.querySelector('#tabs .tab.active').classList.contains('muted') ? 'muted' : '?'`), '· button:', await js(`document.querySelector('#tabs .tab.active .snd').title`));
  fs.writeFileSync(path.join(OUT, 'muted.png'), (await wc.capturePage()).toPNG());
  await js(`document.querySelector('#tabs .tab.active .snd').click(); 0`); await sleep(300);
  log('click again unmutes:', !g.isAudioMuted());
  server.close();
  app.exit(0);
});
