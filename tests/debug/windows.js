// N2: several windows — Ctrl+N, moving a tab with history (new window / another window / drop on the bar),
// real dragging (reorder and drop outside), synced favorites and the primary closing.
const os = require('os'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-windows-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, screen } = require('electron');
const { osMouse } = require('./os-mouse');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<title>P${req.url}</title><body style="font:20px sans-serif">page ${req.url}`); });
const log = (...a) => console.log('R', ...a);
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
const PATH = 'replace(/^http:\\/\\/[^/]+/, "")';
app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let w1; while (!(w1 = wins()[0])) await sleep(50);
  await sleep(3000);
  const js = (w, c) => w.webContents.executeJavaScript(c);
  const tabsOf = async (w) => js(w, `tabs.map((t) => t.url.${PATH}).join(",")`);
  const waitWins = async (n) => { for (let i = 0; i < 60 && wins().length !== n; i++) await sleep(100); await sleep(1500); return wins(); };
  await js(w1, `settings.sounds = false; navigate(active(), '${base}/a'); 0`); await sleep(1200);
  await js(w1, `active().wv.loadURL('${base}/b'); 0`); await sleep(1000);
  await js(w1, `active().wv.loadURL('${base}/c'); 0`); await sleep(1000);
  await js(w1, 'active().wv.goBack(); 0'); await sleep(1000);
  await js(w1, `newTab('${base}/x', false); newTab('${base}/y', false); 0`); await sleep(1500);
  log('window 1:', await tabsOf(w1), '· primary:', await js(w1, 'library.primary'));

  // 1) Ctrl+N
  await js(w1, "shortcut('n'); 0");
  let ws = await waitWins(2); const w2 = ws.find((w) => w !== w1);
  log('Ctrl+N → windows:', ws.length, '· window 2:', await tabsOf(w2), '· secondary:', !(await js(w2, 'library.primary')),
    '· groups hidden:', await js(w2, "getComputedStyle(document.querySelector('#sb-groups')).display === 'none'"), '· maximized:', w1.isMaximized(), w2.isMaximized());

  // 2) move to a new window, with history
  await js(w1, 'activate(tabs[0].id); moveTab(tabs[0], { newWindow: true }); 0');
  ws = await waitWins(3); const w3 = ws.find((w) => w !== w1 && w !== w2);
  await sleep(1000);
  log('move to a new window → window 1:', await tabsOf(w1), '· window 3:', await tabsOf(w3));
  log('   history in window 3: back', await js(w3, 'active().wv.canGoBack()'), '· forward', await js(w3, 'active().wv.canGoForward()'), '· address', await js(w3, `active().url.${PATH}`));
  await js(w3, 'active().wv.goForward(); 0'); await sleep(1000);
  log('   forward in window 3 →', await js(w3, `active().url.${PATH}`));

  // 3) move to another window ("Move to…" menu)
  const others = await js(w1, 'api.otherWindows()');
  log('"Move to…" in window 1 lists:', others.map((o) => o.title).join(' | '));
  await js(w1, `moveTab(tabs.find((t) => t.url.endsWith('/x')), { window: ${w2.id} }); 0`); await sleep(1500);
  log('move /x to window 2 → window 1:', await tabsOf(w1), '· window 2:', await tabsOf(w2));

  await js(w2, `newTab('${base}/w', false); 0`); await sleep(1200);
  log('   window 2 before dragging:', await tabsOf(w2));
  // 4) real dragging in window 2: reorder and drop outside
  w2.unmaximize(); w2.setBounds({ x: 80, y: 80, width: 1100, height: 760 }); w2.setAlwaysOnTop(true, 'screen-saver'); w2.moveTop(); await sleep(800);
  w2.focus(); await sleep(300);
  const rects = await js(w2, "$$('#tabs .tab:not(.leaving)').map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })");
  const wc2 = w2.webContents;
  const mv = (type, x, y) => wc2.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
  const last = rects[rects.length - 1], first = rects[0];
  mv('mouseDown', last.x, last.y);
  for (let x = last.x; x > first.x - 40; x -= 15) { mv('mouseMove', x, last.y); await sleep(16); }
  mv('mouseUp', first.x - 40, last.y); await sleep(800);
  log('drag to reorder in window 2 →', await tabsOf(w2));
  // real system mouse from here on: the drop reads the cursor where Windows has it
  const mouse = osMouse();
  log('   displays:', JSON.stringify(screen.getAllDisplays().map((d) => [d.bounds, d.scaleFactor])));
  const tabCenter = async (w, i) => { const b = w.getContentBounds(); const r = await js(w, `(() => { const el = $$('#tabs .tab:not(.leaving)')[${i}]; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); return { x: b.x + r.x, y: b.y + r.y }; };
  const before2 = await tabsOf(w2);
  let a = await tabCenter(w2, 0);
  await mouse.drag(a, { x: a.x + 40, y: a.y + 300 });
  ws = await waitWins(4); const w4 = ws.find((w) => ![w1, w2, w3].includes(w));
  const c4 = w4 && w4.getBounds();
  log('drop outside the bar → windows:', ws.length, '· window 2:', before2, '→', await tabsOf(w2), '· new window:', w4 && await tabsOf(w4),
    '· new window under the cursor:', !!c4 && Math.abs(c4.x - (a.x + 40 - 140)) < 4 && Math.abs(c4.y - (a.y + 300 - 22)) < 4);

  // 5) real drag from window 4 onto window 2's bar: the tab goes in where it was dropped
  if (w4) {
    w4.unmaximize(); w4.setBounds({ x: 300, y: 400, width: 900, height: 600 }); await sleep(500);
    await js(w4, `newTab('${base}/z', false); 0`); await sleep(1200);
    w2.setAlwaysOnTop(false); w4.setAlwaysOnTop(true, 'screen-saver'); w4.moveTop(); w4.focus(); await sleep(400);
    const into = await tabCenter(w2, 1); // between window 2's 1st and 2nd tabs: drop on the left half of the 2nd
    const z = await tabCenter(w4, 1);
    await mouse.drag(z, { x: into.x - 20, y: into.y });
    await sleep(1800);
    log('real drag /z onto window 2’s bar → window 4:', await tabsOf(w4), '· window 2:', await tabsOf(w2), '· /z index in window 2:', await js(w2, "tabs.findIndex((t) => t.url.endsWith('/z'))"), '· windows:', wins().length);
    // the last tab of a window dragged onto another bar: it moves and its window closes
    await js(w4, "while (tabs.length > 1) closeTab(tabs[0].id); 0"); await sleep(500);
    const only = await tabCenter(w4, 0); const end = await tabCenter(w2, 0);
    await mouse.drag(only, { x: end.x + 10, y: end.y });
    await sleep(1800);
    log('last tab of window 4 onto window 2 → window 4 closed:', w4.isDestroyed(), '· window 2:', await tabsOf(w2));
  }
  mouse.close();

  // 6) synced favorites
  await js(w1, `bookmarks.add('${base}/fav', 'Fav'); 0`); await sleep(600);
  log('windows before the favorites:', wins().length, '· window 2 alive:', !w2.isDestroyed());
  log('favorite from window 1 shows in window 2:', await js(w2, `!!bookmarks.find('${base}/fav')`));

  // 7) Ctrl+W on the last tab closes only the window
  for (const w of wins().filter((w) => w !== w1 && w !== w2)) await js(w, "while (tabs.length > 1) closeTab(tabs[1].id); shortcut('w'); 0").catch(() => {});
  ws = await waitWins(2);
  log('closing the last tab closes the window → windows:', ws.length);

  // 8) the primary goes into a tab group: window 2 still lists its own tabs, and picking them reloads nothing
  await js(w1, "library.switchTo(tabSets.createGroup('G').id); 0"); await sleep(800);
  await js(w2, 'toggleSidebar(true); renderMain(); 0');
  const ids = await js(w2, 'tabs.map((t) => t.id).join()');
  await js(w2, `document.querySelector('#sb-sets [data-set="default"]').click(); 0`); await sleep(300);
  log('primary in a group → window 2 lists', await js(w2, "document.querySelectorAll('#sb-sets .sb-tab[data-tab]').length"), 'of its', await js(w2, 'tabs.length'), 'tabs · kept after the click:', ids === await js(w2, 'tabs.map((t) => t.id).join()'));
  await js(w1, "library.switchTo('default'); 0"); await sleep(800);

  // 9) the primary closes: window 2 takes over and keeps the session
  w1.close(); await sleep(1500);
  log('primary closed → window 2 primary:', await js(w2, 'library.primary'), '· groups visible:', await js(w2, "getComputedStyle(document.querySelector('#sb-groups')).display !== 'none'"));
  await js(w2, `newTab('${base}/after', false); 0`); await sleep(1200);
  log('   session saved:', await js(w2, `JSON.parse(localStorage.getItem(profileKey('tabsets'))).default.tabs.map((t) => t.url.${PATH}).join(',')`));
  log('   window 2 tabs:', await tabsOf(w2));
  server.close(); app.exit(0);
});
