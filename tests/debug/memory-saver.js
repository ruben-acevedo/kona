// O1: memory saver — idle tab is suspended (memory freed, dimmed icon), restores at the same
// address with history (back works); exceptions: filled form, "always active" site,
// playing audio, site with notifications allowed. Shortened timeouts: 1 "minute" = 200 ms.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-saver-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const OUT = path.join(os.tmpdir(), 'kona-saver-shots');
fs.mkdirSync(OUT, { recursive: true });

const big = 'x'.repeat(2e6); // pages with some weight so freed memory shows up
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  const form = req.url.startsWith('/form') ? '<input id="q" value="">' : '';
  res.end(`<title>Page ${req.url}</title><h1>${req.url}</h1>${form}<script>window.blob = ${JSON.stringify(big)}.split('');</script>`);
});
const appMem = () => app.getAppMetrics().reduce((s, m) => s + (m.memory?.workingSetSize || 0), 0);

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const A = `http://127.0.0.1:${port}`, L = `http://localhost:${port}`;
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  await sleep(3000);
  const wc = w.webContents; wc.setAudioMuted(true);
  const js = (c) => wc.executeJavaScript(c);
  await js(`settings.sounds = false; setLanguage('pt-BR'); settings.memorySaver = false; navigate(active(), '${A}/current'); 0`); await sleep(1200);

  // tabs: B (with history b1 → b2), C (filled form), D (localhost = "always active"),
  // E (marked playing audio), F (site with notifications allowed)
  await js(`window.T = {};
    T.b = newTab('${A}/b1', false); T.c = newTab('${A}/form', false); T.d = newTab('${L}/always', false);
    T.e = newTab('${A}/sound', false); T.f = newTab('${A}/notif', false); activate(tabs[0].id); 0`); await sleep(2500);
  await js(`navigate(T.b, '${A}/b2'); 0`); await sleep(1500);
  await js(`T.c.wv.executeJavaScript("document.getElementById('q').value = 'typed text'; 0"); T.e.audible = true;
    settings.keepActive = ['localhost']; settings.sites['${A}'] = { notifications: 'allow' }; saveSettings(); 0`);
  await sleep(500);
  // tab F is on the same site (127.0.0.1) as B: for the test, notifications apply only to it
  await js(`settings.sites = {}; saveSettings(); 0`);
  const before = appMem();
  const webviews = () => js("document.querySelectorAll('#views webview').length");
  log('before: webviews', await webviews(), '· Kona memory', Math.round(before / 1024), 'MB');

  await js(`settings.memorySaverTestMs = 200; settings.memorySaverMode = 'maximum'; settings.memorySaver = true; saver.schedule(); 0`);
  await sleep(6500);
  const st = () => js(`Object.fromEntries(Object.entries(T).map(([k, t]) => [k, t.suspended ? 'suspended ' + Math.round(t.suspended.kb / 1024) + ' MB' : (t.wv ? 'active' : 'no page') + (t.keepAlive ? ' (' + t.keepAlive + ')' : '')]))`);
  log('after 3 s idle (maximum mode):', JSON.stringify(await st()));
  await sleep(1500);
  const after = appMem();
  log('webviews', await webviews(), '· Kona memory', Math.round(after / 1024), 'MB · freed', Math.round((before - after) / 1024), 'MB');
  log('suspended tab: class', await js("tabEl(T.b).classList.contains('suspended')"), '· tooltip:', JSON.stringify(await js('tabEl(T.b).title')));
  await js('toggleSidebar(true); 0'); await sleep(700);
  log('sidebar marks suspended tab:', await js("!!document.querySelector('.sb-tab.suspended')"));
  fs.writeFileSync(path.join(OUT, 'suspended.png'), (await wc.capturePage()).toPNG());
  await js('toggleSidebar(false); 0');

  // switch back to B: restores at /b2 with history (back → /b1)
  await js('activate(T.b.id); 0'); await sleep(2500);
  log('activate B → address:', await js('T.b.url'), '· can go back:', await js('T.b.canBack'), '· suspended:', await js('!!T.b.suspended'));
  await js('T.b.wv.goBack(); 0'); await sleep(1500);
  log('go back →', await js('T.b.url'));

  // site with notifications allowed (decided by the main process)
  await js(`settings.sites['${A}'] = { notifications: 'allow' }; saveSettings(); T.g = newTab('${A}/notif2', false); activate(tabs[0].id); 0`); await sleep(5500);
  log('new tab for site with notifications allowed, idle 5 s:', JSON.stringify((await st()).g));
  log('   diagnostics G:', JSON.stringify(await js("({ cand: saver.candidate(T.g), loading: T.g.loading, idle: Date.now() - T.g.lastSeen, wv: !!T.g.wv, url: T.g.url, keep: T.g.keepAlive })")));
  log('Settings › Performance:', await js("openSettings('desempenho'); 0").then(() => sleep(900)).then(() => js("[...document.querySelectorAll('#st-desempenho .st-row b')].map((b) => b.textContent).join(' | ')")));
  fs.writeFileSync(path.join(OUT, 'settings.png'), (await wc.capturePage()).toPNG());
  log('screenshots in:', OUT);
  server.close(); app.exit(0);
});
