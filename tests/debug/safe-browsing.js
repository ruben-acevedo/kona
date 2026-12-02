// O2: phishing and malware protection. Test entries (no real dangerous sites):
// phishing site → warning over the tab; "Back to safety"; "Open anyway"; download from
// malware address blocked. Then downloads the real lists and measures size and time.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-safe-${process.pid}`);
require('../../main/main.js');
const safe = require('../../main/security/safe-browsing');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/bad/')) { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="instalador.exe"' }); res.end('MZ'); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<title>Page ${req.url}</title><h1>${req.url}</h1>`);
});

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const A = `http://127.0.0.1:${port}`, L = `http://localhost:${port}`;
  safe._inject([`${L}/golpe/login`], 'phishing');
  safe._inject([`${A}/bad/`], 'malware');
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  await sleep(3000);
  const wc = w.webContents; wc.setAudioMuted(true);
  const js = (c) => wc.executeJavaScript(c);
  const st = () => js("({ warning: !document.querySelector('#safe-pane').hidden, title: document.querySelector('#safe-title').textContent, text: document.querySelector('#safe-text').textContent.slice(0, 60), tab: active().url, focus: document.activeElement.id })");
  await js(`settings.sounds = true; settings.httpsFirst = false; saveSettings(); setLanguage('pt-BR'); navigate(active(), '${A}/inicio'); window.__sfxLog = []; 0`); await sleep(1500);

  await js(`navigate(active(), '${L}/golpe/login?x=1'); 0`); await sleep(1500);
  log('phishing site →', JSON.stringify(await st()), '· sounds:', await js("__sfxLog.join(' ')"));
  log('   did the dangerous page open underneath?', await js("active().wv.getURL()"));
  fs.writeFileSync(path.join(os.tmpdir(), 'kona-safe.png'), (await wc.capturePage()).toPNG());
  await js("document.querySelector('#safe-back').click(); 0"); await sleep(600);
  log('Back to safety →', JSON.stringify(await st()));

  await js(`navigate(active(), '${L}/golpe/login'); 0`); await sleep(1500);
  await js("document.querySelector('#safe-go').click(); 0"); await sleep(1800);
  log('Open anyway →', JSON.stringify(await st()), '· title:', await js('active().title'));

  await js(`newTab('${L}/golpe/login', false); 0`); await sleep(1500);
  log('new tab directly on site (already allowed this session) →', JSON.stringify(await st()));

  await js(`navigate(active(), '${A}/bad/instalador.exe'); 0`); await sleep(1500);
  log('file from malware address →', JSON.stringify(await st()), '· notice:', await js("document.querySelector('#toast').textContent"));
  await js("document.querySelector('#safe-back').click(); 0"); await sleep(500);
  // download via link (without opening the page): file doesn't even start
  await js(`navigate(active(), '${A}/inicio'); 0`); await sleep(1200);
  await js(`active().wv.downloadURL('${A}/bad/outro.exe'); 0`); await sleep(1500);
  log('direct download from malware address → notice:', await js("document.querySelector('#toast').textContent"));

  // real lists
  const t0 = Date.now();
  await safe.update({ force: true });
  const s = safe.status();
  const t1 = performance.now(); for (let i = 0; i < 1000; i++) safe.check(`https://www.exemplo${i}.com.br/caminho/pagina.html?q=${i}`);
  log('real lists:', s.entries, 'sites · download + build:', Date.now() - t0, 'ms · check one address:', ((performance.now() - t1) / 1000).toFixed(3), 'ms');
  log('   common sites blocked by mistake?', ['https://www.google.com/', 'https://docs.google.com/document/d/1', 'https://github.com/', 'https://www.youtube.com/', 'https://web.whatsapp.com/', 'https://www.mercadolivre.com.br/', 'https://pt.wikipedia.org/wiki/Brasil'].filter((u) => safe.check(u)).join(', ') || 'none');
  const dir = path.join(app.getPath('userData'), 'safe-browsing');
  log('   files:', fs.readdirSync(dir).map((f) => `${f} ${Math.round(fs.statSync(path.join(dir, f)).size / 1024)} KB`).join(' · '));
  await js("openSettings('privacidade'); 0"); await sleep(1200);
  log('Settings:', await js("[...document.querySelectorAll('#st-privacidade .st-row')].slice(0, 2).map((r) => r.textContent.replace(/\\s+/g, ' ').trim().slice(0, 140)).join(' || ')"));
  server.close(); app.exit(0);
});
