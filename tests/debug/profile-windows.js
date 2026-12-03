// O7: one profile per window. Opening another profile opens a window of it (or brings the existing one); each
// window keeps its profile (favorites, primary, title); tabs only move between windows of the same
// profile; deleting a profile open in another window is refused; a window alone and empty switches in place.
// Q1b: downloads only show up in the owning profile's windows. Q1c: deleting a profile deletes passwords,
// addresses/cards, per-site settings and everything the UI keeps for it.
const os = require('os'); const path = require('path'); const fs = require('fs'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-pw-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html') && !w.webContents.getURL().includes('app='));
let fails = 0;
const check = (ok, msg) => { console.log(ok ? 'OK  ' : 'FAIL ', msg); if (!ok) fails++; };
const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="work-report.txt"' }); res.end('ok'); });
app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  let w1; while (!(w1 = wins()[0])) await sleep(50);
  await sleep(3000);
  const js = (w, c) => w.webContents.executeJavaScript(c);
  const waitWins = async (n) => { for (let i = 0; i < 80 && wins().length !== n; i++) await sleep(100); await sleep(2000); return wins(); };

  await js(w1, `settings.sounds = false; window.__B = PROFILES.create({ name: 'Work', avatar: { type: 'preset', id: AVATARS[5].id } }).id; renderProfileUI(); 0`);
  await js(w1, `newTab('about:blank', false); 0`); await sleep(500);
  const A = await js(w1, 'PROFILES.current');
  const B = await js(w1, 'window.__B');

  // 1) opening another profile with tabs open → a new window of it
  await js(w1, `switchProfile(window.__B); 0`);
  let ws = await waitWins(2); const w2 = ws.find((w) => w !== w1);
  check(ws.length === 2, `opens a new window (${ws.length} windows)`);
  check(await js(w1, 'PROFILES.current') === A && await js(w2, 'PROFILES.current') === B, 'window 1 stays in profile 1; window 2 in the new profile');
  check(await js(w1, 'library.primary') && await js(w2, 'library.primary'), 'each window is its profile’s primary');
  check(await js(w2, 'library.partition()') !== await js(w1, 'library.partition()'), `different sessions (${await js(w2, 'library.partition()')})`);
  check(/\(Work\)/.test(w2.getTitle()) && !/\(Work\)/.test(w1.getTitle()), `titles with the profile: "${w1.getTitle()}" | "${w2.getTitle()}"`);

  // 2) again → only brings the existing window
  await js(w1, `switchProfile(window.__B); 0`);
  ws = await waitWins(2);
  check(ws.length === 2, 'profile already open: doesn’t open another window');

  // 3) separate favorites
  await js(w2, `bookmarks.add('https://example.com/work', 'Work site'); 0`); await sleep(800);
  check(!(await js(w1, `JSON.stringify(bookmarks.list).includes('example.com/work')`)), 'profile 2’s favorite doesn’t show in profile 1’s window');

  // 4) tabs only between windows of the same profile
  const others1 = await js(w1, `window.kona.otherWindows()`);
  console.log('others1', JSON.stringify(others1));
  await js(w2, `shortcut('n'); 0`);
  ws = await waitWins(3); const w3 = ws.find((w) => w !== w1 && w !== w2);
  check(await js(w3, 'PROFILES.current') === B && !(await js(w3, 'library.primary')), 'Ctrl+N in profile 2’s window → profile 2 secondary window');
  const others3 = await js(w3, `window.kona.otherWindows()`);
  console.log('others3', JSON.stringify(others3));
  check(others1.length === 0 && others3.length === 1, '"Move to window" only lists windows of the same profile');

  // 4b) download in profile 2: only its windows receive it (Q1b)
  // found by address: the file lands in the real Downloads folder, where earlier runs make it "work-report (n).txt"
  const fileUrl = `http://127.0.0.1:${server.address().port}/file`;
  const mine = `downloadsList.items.find((x) => x.url === ${JSON.stringify(fileUrl)})`;
  await js(w2, `newTab(${JSON.stringify(fileUrl)}, true); 0`);
  let got2 = null; for (let i = 0; i < 50 && !got2?.path; i++) { await sleep(200); got2 = await js(w2, mine); }
  await sleep(800);
  const got1 = await js(w1, `!!${mine}`);
  check(!!got2 && !got1, `profile 2’s download only in its window (profile 2: ${!!got2}, profile 1: ${got1})`);
  if (got2?.path) fs.rmSync(got2.path, { force: true });

  // 5) deleting profile 2 with windows open: refused
  const r = await js(w1, `window.kona.profileForget(PROFILES.byId(window.__B).partition)`);
  check(r === false, 'deleting a profile with an open window is refused');

  // 6) close profile 2’s windows; a window alone and empty switches in place
  w3.close(); w2.close(); ws = await waitWins(1);
  await js(w1, `for (const t of [...tabs]) if (t.url !== START) closeTab(t.id, { force: true }); 0`); await sleep(800);
  await js(w1, `switchProfile(window.__B); 0`); await sleep(2500);
  check(wins().length === 1 && await js(w1, 'PROFILES.current') === B, 'window alone and empty: switches in place');
  check(await js(w1, 'JSON.stringify(bookmarks.list).includes("example.com/work")'), 'and shows profile 2’s favorites');

  // 7) deleting profile 1 (no window): passwords, addresses/cards, per-site settings and local keys go away (Q1c)
  const PA = await js(w1, `PROFILES.byId(${JSON.stringify(A)}).partition`);
  const ud = process.env.KONA_USER_DATA;
  const file = (kind) => path.join(ud, kind, `${PA.replace(/[^a-z0-9-]/gi, '_')}.json`);
  for (const kind of ['passwords', 'autofill']) { fs.mkdirSync(path.dirname(file(kind)), { recursive: true }); fs.writeFileSync(file(kind), '{}'); }
  await js(w1, `localStorage.setItem('kona:downloads:${A}', '[]'); localStorage.setItem('kona:pinned:${A}', '[]'); 0`);
  const forgot = await js(w1, `window.kona.profileForget(${JSON.stringify(PA)})`);
  await js(w1, `PROFILES.remove(${JSON.stringify(A)}); 0`); await sleep(1000);
  const leftKeys = await js(w1, `Object.keys(localStorage).filter((k) => k.endsWith(':${A}'))`);
  let prefs = {}; try { prefs = JSON.parse(fs.readFileSync(path.join(ud, 'site-prefs.json'), 'utf8')); } catch { /* no file */ }
  check(forgot === true && !fs.existsSync(file('passwords')) && !fs.existsSync(file('autofill')), 'deleting a profile deletes passwords and addresses/cards from disk');
  check(!(PA in prefs), 'and its per-site settings');
  check(leftKeys.length === 0, `and the UI’s local keys (${JSON.stringify(leftKeys)})`);
  console.log(fails ? `${fails} failure(s)` : 'all good');
  app.exit(fails ? 1 : 0);
});
