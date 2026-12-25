// N16: global media control — ♪ button appears when a tab plays, panel with title/artist
// (mediaSession), play/pause and next track via the site's own buttons, go to tab, appears
// in another window, private tab only in its own window, disappears on leaving the page. Saves a screenshot of the panel.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-media-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const openPrivate = require('../fixtures/private-window');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// page with generated audio (low looping tone) and media buttons registered
const PLAYER = `<!doctype html><title>Player page</title><body style="font:16px sans-serif">player <span id="st"></span><script>
const rate = 8000, n = rate; const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(i / 8) * 300, true);
const a = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))); a.loop = true; a.volume = 0.05; window.a = a;
let track = 1; window.events = [];
const meta = () => { navigator.mediaSession.metadata = new MediaMetadata({ title: 'Song ' + track, artist: 'Test Artist', artwork: [{ src: location.origin + '/art.svg', sizes: '96x96' }] }); };
meta();
navigator.mediaSession.setActionHandler('play', () => { events.push('play'); a.play(); });
navigator.mediaSession.setActionHandler('pause', () => { events.push('pause'); a.pause(); });
navigator.mediaSession.setActionHandler('nexttrack', () => { events.push('next'); track++; meta(); });
navigator.mediaSession.setActionHandler('previoustrack', () => { events.push('prev'); track = Math.max(1, track - 1); meta(); });
a.play();
</script>`;
const ART = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#7c5cff"/><circle cx="48" cy="48" r="20" fill="#fff"/></svg>';
const server = http.createServer((req, res) => {
  if (req.url === '/art.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end(ART); return; }
  res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(req.url.startsWith('/player') ? PLAYER : '<title>Other</title>other');
});
const log = (...a) => console.log('R', ...a);
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let w1; while (!(w1 = wins()[0])) await sleep(50);
  await sleep(3000);
  const js = (w, c) => w.webContents.executeJavaScript(c);
  log('before playing, ♪ button visible:', await js(w1, "!document.querySelector('#btn-media').hidden"));
  await js(w1, `settings.sounds = false; navigate(active(), '${base}/player'); newTab('${base}/other', false); 0`); await sleep(3500);
  const player = webContents.getAllWebContents().find((c) => c.getType() === 'webview' && c.getURL().endsWith('/player'));
  log('playing:', await player.executeJavaScript('!a.paused'), '· ♪ button visible:', await js(w1, "!document.querySelector('#btn-media').hidden"), '· highlighted:', await js(w1, "document.querySelector('#btn-media').classList.contains('playing')"));
  log('setActionHandler looks native:', await player.executeJavaScript('MediaSession.prototype.setActionHandler.toString()'), '·', await player.executeJavaScript('Function.prototype.toString.toString()'));
  await js(w1, 'toggleMediaPop(true); 0'); await sleep(800);
  log('panel:', await js(w1, "[...document.querySelectorAll('#media-pop .md-row')].map((r) => r.innerText.replace(/\\s+/g, ' ').trim()).join(' | ')"),
    '· buttons:', await js(w1, "[...document.querySelectorAll('#media-pop [data-act]')].map((b) => b.dataset.act).join(',')"));
  const r = await js(w1, "(() => { const b = document.querySelector('#media-pop').getBoundingClientRect(); return { x: Math.round(b.x) - 20, y: 0, width: Math.round(b.width) + 40, height: Math.round(b.bottom) + 20 }; })()");
  fs.writeFileSync(path.join(os.tmpdir(), 'kona-media-pop.png'), (await w1.webContents.capturePage(r)).toPNG());
  log('screenshot:', path.join(os.tmpdir(), 'kona-media-pop.png'));
  const press = (act) => js(w1, `document.querySelector('#media-pop [data-act="${act}"]').click(); 0`);
  await press('toggle'); await sleep(1200);
  log('pause via panel → paused:', await player.executeJavaScript('a.paused'), '· events:', await player.executeJavaScript('events.join(",")'), '· button highlighted:', await js(w1, "document.querySelector('#btn-media').classList.contains('playing')"));
  await press('nexttrack'); await sleep(1200);
  log('next track → title in panel:', await js(w1, "document.querySelector('#media-pop .md-title').textContent"));
  await press('toggle'); await sleep(1200);
  log('play again → playing:', !(await player.executeJavaScript('a.paused')));
  // go to tab
  log('active tab before:', await js(w1, 'active().url.slice(-7)'));
  await press('focus'); await sleep(600);
  log('"go to tab" → active tab:', await js(w1, 'active().url.slice(-7)'), '· panel closed:', !(await js(w1, 'media.open')));
  // another window
  await js(w1, "shortcut('n'); 0");
  for (let i = 0; i < 60 && wins().length < 2; i++) await sleep(100);
  await sleep(2500);
  const w2 = wins().find((w) => w !== w1);
  log('window 2 sees window 1 media:', await js(w2, "!document.querySelector('#btn-media').hidden"));
  // private: its media does not appear in window 1
  const w3 = await openPrivate(w1);
  await js(w3, `settings.sounds = false; navigate(active(), '${base}/player?p'); 0`); await sleep(3500);
  log('private window playing → its panel:', await js(w3, 'visibleMedia().length'), '· window 1:', await js(w1, 'visibleMedia().length'));
  // leave page
  await js(w1, `navigate(tabs.find((t) => t.url.endsWith('/player')), '${base}/other2'); 0`); await sleep(1500);
  log('window 1 left page → items in window 1:', await js(w1, 'visibleMedia().length'), '· button visible:', await js(w1, "!document.querySelector('#btn-media').hidden"));
  server.close(); app.exit(0);
});
