// N1: screen sharing — the site asks (with a click), Kona's picker appears (screens, windows, tabs),
// switching options animates the indicator, choosing a screen hands over the capture, the bar appears and "Stop
// sharing" ends it; cancelling denies without an error in the main process. Also checks the sounds played.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-share-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'share'); fs.mkdirSync(OUT, { recursive: true });
const PAGE = `<!doctype html><title>Meeting</title><body style="font:15px sans-serif;margin:40px"><button id="s" style="padding:12px 20px">Present</button><p id="out">idle</p>
<script>
document.getElementById('s').onclick = async () => {
  document.getElementById('out').textContent = 'clicked';
  try {
    const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    window._st = st;
    document.getElementById('out').textContent = 'sharing ' + st.getVideoTracks()[0].label;
    st.getVideoTracks()[0].onended = () => { document.getElementById('out').textContent = 'ended'; };
  } catch (e) { document.getElementById('out').textContent = 'error ' + e.name; }
};
</script></body>`;
const server = http.createServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(PAGE); });
let mainErrors = 0;
process.on('uncaughtException', (e) => { mainErrors++; console.log('R MAIN PROCESS ERROR:', e.message); });
app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let win; while (!(win = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = win.webContents;
  await sleep(3000);
  wc.on('console-message', (e) => { if (e.level === 'error' || /Uncaught/.test(e.message)) console.log('C error:', e.message); });
  const js = (c) => wc.executeJavaScript(c);
  const log = (...a) => console.log('R', ...a);
  const until = async (c, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(c)) return true; await sleep(200); } return false; };
  const capture = async (name) => {
    win.focus(); await sleep(600);
    const img = await Promise.race([wc.capturePage(), sleep(4000).then(() => null)]);
    if (img) fs.writeFileSync(path.join(OUT, name), img.toPNG()); else log('(screenshot didn’t respond:', `${name})`);
  };
  const sounds = async () => { const l = await js('window.__sfxLog.splice(0).join(", ")'); return l || '(none)'; };
  await js(`window.__sfxLog = []; navigate(active(), ${JSON.stringify(url)}); 0`);
  let g = null;
  for (let i = 0; i < 80 && !g; i++) { g = webContents.getAllWebContents().find((w) => w.getType() === 'webview' && w.getURL() === url); await sleep(100); }
  for (let i = 0; i < 50; i++) { if (await g.executeJavaScript('!!document.querySelector("#s")').catch(() => false)) break; await sleep(100); }
  await sleep(500);
  // the 1st simulated click only gives focus to the page: a "warm-up" click on an empty area first
  g.focus();
  g.sendInputEvent({ type: 'mouseDown', x: 600, y: 400, button: 'left', clickCount: 1 }); g.sendInputEvent({ type: 'mouseUp', x: 600, y: 400, button: 'left', clickCount: 1 });
  await sleep(300);
  const present = async () => {
    g.focus();
    const p = await g.executeJavaScript(`(() => { const r = document.querySelector('#s').getBoundingClientRect(); return { x: Math.round(r.x + 12), y: Math.round(r.y + 12) }; })()`);
    g.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 }); g.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 });
  };
  const out = () => g.executeJavaScript(`document.querySelector('#out').textContent`);

  // 1. picker, animated switching between options, cancel
  await js('window.__sfxLog.length = 0; 0');
  await present();
  // the 1st simulated click sometimes only gives focus to the page: try again once
  if (!(await until(`document.querySelector('#share-sheet').classList.contains('show')`, 3000))) await present();
  log('picker appeared:', await until(`document.querySelector('#share-sheet').classList.contains('show')`), '·', await js(`document.querySelector('#share-sub').textContent`));
  await until(`document.querySelectorAll('#share-grid .share-item').length > 0`, 15000);
  log('screens:', await js(`document.querySelectorAll('#share-grid .share-item').length`), '· sounds on opening:', await sounds());
  // hovering (without clicking) over "Window" switches the option
  const hover = async (kind) => {
    const p = await js(`(() => { const r = document.querySelector('#share-tabs [data-kind="${kind}"]').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
    wc.sendInputEvent({ type: 'mouseMove', ...p });
  };
  await sleep(700); // the window finishes opening (slides 12 px)
  const tabsTop0 = await js(`Math.round(document.querySelector('#share-tabs').getBoundingClientRect().top)`);
  // the mouse arrives from another point, as in real life (the 1st simulated move only sets the position)
  wc.sendInputEvent({ type: 'mouseMove', x: 960, y: 900 }); await sleep(100);
  await hover('window');
  await sleep(200);
  log('indicator sliding (mid-animation):', await js(`getComputedStyle(document.querySelector('#share-tabs .share-ind')).transform`));
  await sleep(700);
  log('picker doesn’t move when switching ("Window" position before → after):', JSON.stringify(tabsTop0), '→', JSON.stringify(await js(`Math.round(document.querySelector('#share-tabs').getBoundingClientRect().top)`)));
  log('windows:', await js(`document.querySelectorAll('#share-grid .share-item').length`), '· without Kona’s:', await js(`![...document.querySelectorAll('#share-grid .share-name')].some((n) => /Kona$/.test(n.textContent))`), '· sounds:', await sounds());
  // crossing quickly (screen → tab passing over window) leaves no half-done switches
  await hover('screen'); await sleep(40); await hover('window'); await sleep(40); await hover('tab'); await sleep(1300);
  log('quick pass ends on:', await js(`document.querySelector('#share-tabs button.on').dataset.kind`), '· tab grid:', await js(`document.querySelectorAll('#share-grid .share-item').length`));
  log('Kona tabs:', await js(`[...document.querySelectorAll('#share-grid .share-name')].map((n) => n.textContent).join(', ')`));
  await capture('picker.png');
  await js(`document.querySelector('#share-cancel').click(); 0`); await sleep(900);
  log('cancel → page receives:', await out(), '· sounds:', await sounds());

  // 2. share the entire screen
  await present();
  await until(`document.querySelector('#share-sheet').classList.contains('show')`);
  await until(`document.querySelectorAll('#share-grid .share-item').length > 0`, 15000);
  await sleep(500);
  await js(`window.__sfxLog.length = 0; document.querySelector('#share-grid .share-item').click(); 0`); await sleep(200);
  await js(`document.querySelector('#share-go').click(); 0`);
  await sleep(1500);
  log('sharing:', await out(), '· bar:', await js(`document.querySelector('#share-bar').classList.contains('show') ? document.querySelector('#share-bar').innerText.replace(/\\s+/g, ' ') : 'hidden'`), '· sounds:', await sounds());
  await capture('sharing.png');
  await js(`document.querySelector('#share-bar [data-stop]').click(); 0`); await sleep(1200);
  log('Stop sharing → page:', await out(), '· bar:', await js(`document.querySelector('#share-bar').classList.contains('show') ? 'visible' : 'hidden'`), '· sounds:', await sounds());
  // 3. the site stops on its own with track.stop() (as Meet does): the bar must go away; "Hide" hides it while sharing
  const shareAgain = async () => {
    await present();
    await until(`document.querySelector('#share-sheet').classList.contains('show')`);
    await until(`document.querySelectorAll('#share-grid .share-item').length > 0`, 15000);
    await sleep(500);
    await js(`document.querySelector('#share-grid .share-item').click(); 0`); await sleep(200);
    await js(`document.querySelector('#share-go').click(); 0`); await sleep(1500);
  };
  const bar = () => js(`document.querySelector('#share-bar').classList.contains('show') ? 'visible' : 'hidden'`);
  await shareAgain();
  await js('window.__sfxLog.length = 0; 0');
  await js(`document.querySelector('#share-bar [data-hide]').click(); 0`); await sleep(500);
  log('Hide → bar:', await bar(), '· sounds:', await sounds());
  await g.executeJavaScript(`window._st.getTracks().forEach((t) => t.stop()); 0`); await sleep(1200);
  await shareAgain();
  log('new share after Hide → bar:', await bar());
  await g.executeJavaScript(`const c = window._st.getVideoTracks()[0].clone(); window._st.getTracks().forEach((t) => t.stop()); window._c = c; 0`); await sleep(1200);
  log('site stopped the original but a clone lives → bar:', await bar());
  await g.executeJavaScript(`window._c.stop(); 0`); await sleep(1200);
  log('site stopped everything (track.stop) → bar:', await bar(), '· sounds:', await sounds());
  log('main process errors:', mainErrors);
  server.close();
  app.exit(0);
}).catch((e) => { console.log('R FAILED:', e?.message); app.exit(1); });
setTimeout(() => { console.log('R TIMEOUT'); process.exit(1); }, 150000).unref();
