// Ctrl+Shift+N opens private browsing in its own window: the tabs of the window it came from stay open and
// alive (what was typed in the page is still there), and closing the private window wipes its session.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-private-window-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, session, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'seen=1; Max-Age=3600' });
  res.end(`<title>${req.url}</title><input id="i">`);
});
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
const js = (w, c) => w.webContents.executeJavaScript(c);
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log('R', ok ? 'PASS' : 'FAIL', name, '·', JSON.stringify(detail)); };
const urls = (w) => js(w, 'tabs.map((t) => t.url.replace(/^https?:\\/\\/[^/]+/, ""))');
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (!(await Promise.resolve().then(fn).catch(() => false)) && Date.now() < end) await sleep(50); };
// n windows open, each with its UI ready (a moment more, so a wrong tab change would show)
const waitWins = async (n) => { await until(async () => wins().length === n && (await Promise.all(wins().map((w) => js(w, 'document.readyState === "complete" && !!active()')))).every(Boolean)); await sleep(400); };
const loaded = (w, title) => until(() => js(w, `active().title === '${title}' && !active().loading`));

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let w1; while (!(w1 = wins()[0])) await sleep(50);
  await waitWins(1);
  await js(w1, `settings.sounds = false; saveSettings(); navigate(active(), '${base}/one'); newTab('${base}/two'); 0`); await loaded(w1, '/two');
  await js(w1, `active().wv.executeJavaScript("document.querySelector('#i').value = 'half-written'; 0")`);

  // the real key, with the focus inside the page
  const guest = webContents.fromId(await js(w1, 'active().wv.getWebContentsId()'));
  for (const type of ['keyDown', 'keyUp']) guest.sendInputEvent({ type, keyCode: 'N', modifiers: ['control', 'shift'] });
  await waitWins(2);
  const after = await urls(w1);
  check('the normal window keeps its tabs', after.join() === '/one,/two' && !(await js(w1, 'library.isPrivate()')), after);
  const typed = await js(w1, `active().wv ? active().wv.executeJavaScript("document.querySelector('#i')?.value ?? null") : null`);
  check('its page was not reloaded', typed === 'half-written', typed);
  const w2 = wins().find((w) => w !== w1);
  check('private browsing opened in a second window', !!w2 && await js(w2, "library.isPrivate() && document.body.classList.contains('private')"), wins().length);
  if (!w2) return;
  await until(() => js(w2, "document.body.classList.contains('ready')")); await sleep(1200); // the opening animation ends
  for (const [name, w] of [['normal', w1], ['private', w2]]) {
    const file = path.join(os.tmpdir(), `kona-private-window-${name}.png`);
    fs.writeFileSync(file, (await w.webContents.capturePage()).toPNG());
    console.log('R screenshot', file);
  }

  await js(w2, `navigate(active(), '${base}/secret'); 0`); await loaded(w2, '/secret');
  const part = await js(w2, 'active().partition');
  const cookies = () => session.fromPartition(part).cookies.get({});
  check('the private tab uses an in-memory session', /^kona-private-/.test(part) && (await cookies()).length === 1, part);
  await js(w2, 'toggleSidebar(true); 0'); await sleep(200);
  const rows = await js(w2, `[...document.querySelectorAll('#sb-sets [data-set]')].map((x) => x.dataset.set)`);
  check('its sidebar offers only Private', rows.join() === 'private', rows);
  await js(w2, 'toggleSidebar(false); 0');

  await js(w1, 'toggleSidebar(true); 0'); await sleep(200);
  await js(w1, `document.querySelector('#sb-sets [data-set="private"]').click(); 0`); await waitWins(3);
  const w3 = wins().find((w) => w !== w1 && w !== w2);
  check('the sidebar row opens a separate private session', !!w3 && await js(w3, 'active().partition') !== part, wins().length);
  w3?.close(); await waitWins(2);

  w2.close(); await waitWins(1);
  check('closing it deletes its cookies', (await cookies()).length === 0, (await cookies()).length);
  check('the normal window is still intact', (await urls(w1)).join() === '/one,/two', await urls(w1));

  // the normal window closes first: the private one must not take over the saved session
  await js(w1, "shortcut('n', true); 0"); await waitWins(2);
  const w4 = wins().find((w) => w !== w1);
  await js(w4, `navigate(active(), '${base}/secret2'); 0`); await loaded(w4, '/secret2');
  w1.close(); await waitWins(1);
  const saved = await js(w4, "localStorage.getItem(profileKey('tabsets'))");
  check('left alone, it stays private and out of the saved session', await js(w4, 'library.isPrivate() && !library.primary') && saved.includes('/two') && !saved.includes('secret'), JSON.parse(saved).default.tabs.length);
  await js(w4, "shortcut('n'); 0"); await waitWins(2);
  const w5 = wins().find((w) => w !== w4);
  check('Ctrl+N from it opens a normal primary window', !!w5 && await js(w5, '!library.isPrivate() && library.primary'), wins().length);

  // a link clicked in another program goes to the normal window, even with the private one used last
  const external = (url) => app.emit('second-instance', {}, ['Kona.exe', '--', url]);
  w4.focus(); await sleep(300);
  external(`${base}/ext1`); await until(async () => (await urls(w5)).includes('/ext1'));
  check('an outside link goes to the normal window, not to the private one used last', (await urls(w5)).includes('/ext1') && !(await urls(w4)).includes('/ext1'), [await urls(w5), await urls(w4)]);
  w5.close(); await waitWins(1);
  external(`${base}/ext2`); await waitWins(2);
  const w6 = wins().find((w) => w !== w4);
  await until(async () => (await urls(w6)).includes('/ext2'));
  check('with only the private window open, it opens a normal one', (await urls(w6)).includes('/ext2') && !(await urls(w4)).includes('/ext2'), [await urls(w6), await urls(w4)]);
  w6.close(); await waitWins(1);

  // The cursor is in the address bar of a new window, private or not, while the background photo is still
  // downloading (it holds the UI's "load" event for as long as it takes)
  await js(w4, `settings.wallpaper = 'curation'; settings.curation = [{ file: 'slow.webp', tone: 'dark', author: '', link: '' }]; saveSettings(); 0`);
  const held = [];
  const now = (w, c) => w.webContents.mainFrame.executeJavaScript(c); // webContents.executeJavaScript waits for the load that is being held
  w4.webContents.session.webRequest.onBeforeRequest({ urls: ['https://ruben-acevedo.github.io/*'] }, (_d, cb) => held.push(cb));
  for (const [name, shift] of [['private window', true], ['new window', false]]) {
    const before = new Set(wins());
    await js(w4, `shortcut('n', ${shift}); 0`);
    let w; await until(() => (w = wins().find((x) => !before.has(x))));
    await until(() => w.isFocused() && now(w, 'document.readyState !== "loading" && !!active()')); await sleep(60); // right away: the window is still warming up
    w.webContents.sendInputEvent({ type: 'char', keyCode: 'k' }); await sleep(200);
    await sleep(700);
    const look = await now(w, `({ ready: document.body.classList.contains('ready'), list: document.querySelector('#omnibox').classList.contains('show'), ms: Math.round(performance.now()) })`);
    check(`the bar and its suggestions are on screen, without waiting for the 2.5 s safety net (${name})`, look.ready && look.list && look.ms < 2400, look);
    const st = await now(w, `({ photoPending: document.readyState === 'interactive', typed: document.querySelector('#tabs .tab.active input').value, focus: document.activeElement.tagName })`);
    check(`typing right after opening goes to the address bar (${name})`, st.photoPending && st.typed === 'k', st);
    held.splice(0).forEach((cb) => cb({ cancel: true }));
    w.close(); await until(() => w.isDestroyed()); await sleep(300);
  }
}).catch((e) => { failed += 1; console.log('R FAIL', e); }).finally(() => { console.log('R', failed ? `${failed} FAILED` : 'ALL PASSED'); server.close(); app.exit(failed ? 1 : 0); });
