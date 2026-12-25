// What may touch the saved tabs, across four startups (run the same script four times):
//   1st: a group with two tabs, closed properly.
//   2nd: Kona opened from an installed app's shortcut: the group's saved tabs must stay as they were.
//   3rd: the main window closes, the second one takes over and Kona is killed before any tab change.
//   4th: "Restore tabs" brings each tab once, with its age; then the real 30 s tick closes the old ones ("Close tabs").
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
const DATA = path.join(os.tmpdir(), 'kona-session-tabs');
const PHASE = path.join(os.tmpdir(), 'kona-session-tabs.phase');
const phase = Number(fs.existsSync(PHASE) && fs.readFileSync(PHASE, 'utf8')) || 1;
const APP = 'abcdef012345';
const PORT = 47612;
const base = `http://127.0.0.1:${PORT}`;
if (phase === 1) {
  fs.rmSync(DATA, { recursive: true, force: true });
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'apps.json'), JSON.stringify([{ id: APP, name: 'Notes', startUrl: `${base}/app/`, scope: `${base}/app/`, partition: 'persist:kona' }]));
}
if (phase === 2) process.argv.push(`--kona-app=${APP}`);
fs.writeFileSync(PHASE, String(phase + 1));
process.env.KONA_USER_DATA = DATA;
require('../../main/main.js');
const { app, BrowserWindow, session } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', `[${phase}]`, ...a);
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
const js = (w, c) => w.webContents.executeJavaScript(c, true);
const strip = (w) => js(w, 'tabs.map((t) => t.url.replace(/^https?:\\/\\/[^/]+/, "")).join(" ")');
const saved = (w) => js(w, `(() => { const d = JSON.parse(localStorage.getItem(profileKey('tabsets')));
  const list = (s) => s.tabs.map((t) => t.url.replace(/^https?:\\/\\/[^/]+/, '')).join(' ');
  return 'ungrouped: ' + list(d.default) + ' · ' + d.groups.map((g) => g.name + ': ' + list(g)).join(' · '); })()`);
const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<title>P${req.url}</title><input id="q">page ${req.url}`); });

async function run() {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  let w; while (!(w = wins()[0])) await sleep(50);
  await sleep(3000);
  await js(w, 'settings.sounds = false; 0');

  if (phase === 1) {
    await js(w, `library.switchTo(tabSets.createGroup('Work').id); navigate(active(), '${base}/work1'); newTab('${base}/work2', false); 0`);
    await sleep(2000);
    log('saved →', await saved(w));
  } else if (phase === 2) {
    log('app window:', await js(w, "document.body.classList.contains('app-mode')"), '· its tabs:', await strip(w), '· windows:', wins().length);
    log('saved →', await saved(w));
  } else if (phase === 3) {
    log('group came back:', await strip(w));
    await js(w, "library.switchTo('default'); 0");
    await js(w, "shortcut('n'); 0");
    for (let i = 0; i < 60 && wins().length < 2; i++) await sleep(100);
    await sleep(2500);
    const w2 = wins().find((x) => x !== w);
    await js(w2, `navigate(active(), '${base}/x'); const y = newTab('${base}/y', false); activate(tabs[0].id); y.lastSeen = Date.now() - 2 * 86400000; 0`);
    await sleep(2500);
    await js(w2, 'library.onTabsChanged(); 0');
    await sleep(1500);
    w.close();
    await sleep(3000);
    log('main window closed → the other is the main one:', await js(w2, 'library.primary'), '· its tabs:', await strip(w2));
    log('recovery file →', JSON.stringify(JSON.parse(fs.readFileSync(path.join(DATA, 'session-recovery.json'), 'utf8')).windows.map((s) => ({ primary: s.primary, tabs: s.tabs.map((t) => t.url.replace(base, '')) }))));
    session.defaultSession.flushStorageData();
    await sleep(1000);
    log('killed');
    process.kill(process.pid, 'SIGKILL');
  } else {
    fs.rmSync(PHASE, { force: true });
    log('restore bar:', await js(w, "document.body.classList.contains('infobar-on')"));
    await js(w, "document.querySelector('#ib-yes').click(); 0");
    await sleep(5000);
    log('restored → windows:', wins().length, '·', (await Promise.all(wins().map(strip))).join(' | '));
    log('age of /y, in days:', await js(w, "(() => { const t = tabs.find((x) => x.url.endsWith('/y')); return t?.lastSeen ? ((Date.now() - t.lastSeen) / 86400000).toFixed(2) : 'lost'; })()"));

    await js(w, `for (const n of ['form', 'sound', 'pinned', 'recent', 'suspended']) newTab('${base}/' + n, false); activate(tabs[0].id); 0`);
    await sleep(3000);
    await js(w, `(async () => { const by = (n) => tabs.find((t) => t.url.endsWith('/' + n));
      await by('form').wv.executeJavaScript("document.querySelector('#q').value = 'typed'; 0");
      await by('sound').wv.executeJavaScript("(async () => { const c = new AudioContext(); const o = c.createOscillator(); const g = c.createGain(); g.gain.value = 0.01; o.connect(g).connect(c.destination); o.start(); await c.resume(); })()", true);
      library.pin(by('pinned')); await saver.suspend(by('suspended')); return 0; })()`);
    await sleep(3000);
    log('sound tab audible:', await js(w, "!!tabs.find((t) => t.url.endsWith('/sound')).audible"), '· suspended:', await js(w, "!!tabs.find((t) => t.url.endsWith('/suspended')).suspended"));
    await js(w, "for (const t of tabs) if (t !== active() && !t.url.endsWith('/recent')) t.lastSeen = Date.now() - 2 * 86400000; settings.memorySaver = false; saveSettings(); 0");
    const before = await strip(w);
    await sleep(32000);
    log('Never, after a tick → unchanged:', await strip(w) === before, '·', before);
    await js(w, "openSettings('desempenho'); 0"); await sleep(1200);
    await js(w, "(() => { const s = document.querySelector('#st-main [data-set=\"autoCloseTabs\"]'); s.value = 'day'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await sleep(500);
    log('setting:', await js(w, 'settings.autoCloseTabs'));
    await sleep(32000);
    log('After a day, after a tick →', await strip(w), '· reopen list:', await js(w, "closedTabs.map((c) => c.url.replace(/^https?:\\/\\/[^/]+/, '')).join(' ')"));
  }
  server.close();
  app.quit();
}
app.whenReady().then(run).catch((e) => { log('FAILED', e.stack || e); app.exit(1); });
