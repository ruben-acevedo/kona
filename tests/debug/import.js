// G2: import from another browser — first-run offer, sheet, bookmarks with folders, history, and
// one extension (installed in a temporary profile; the source browser is not modified).
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-import-${process.pid}`);
process.env.KONA_WELCOME = '1'; // this test checks the first-run offer
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'import'); fs.mkdirSync(OUT, { recursive: true });
app.whenReady().then(async () => {
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  wc.on('console-message', (e) => { if (e.level === 'error' || /Uncaught/.test(e.message)) console.log('C error:', e.message); });
  const js = (c) => wc.executeJavaScript(c);
  const log = (...a) => console.log('R', ...a);
  const shot = async (name) => { await sleep(500); fs.writeFileSync(path.join(OUT, name), (await wc.capturePage()).toPNG()); };
  const until = async (c, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(c)) return true; await sleep(200); } return false; };
  const click = async (sel) => {
    const p = await js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`);
    wc.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 }); wc.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 }); await sleep(400);
  };
  // first run: "Create your profile" comes first; after creating it, the import offer appears on its own
  await until(`document.querySelector('#profile-sheet').classList.contains('show')`, 20000);
  await js("document.getElementById('pf-name').focus(); 0");
  wc.insertText('Test'); await sleep(200);
  await js("document.querySelector('#pf-save').click(); 0");
  const offered = await until(`document.querySelector('#import-sheet').classList.contains('show') && !!document.querySelector('#imp-body .imp-list')`, 20000);
  log('first-run offer:', offered, '·', await js(`document.querySelector('#imp-title').textContent + ' / ' + document.querySelector('#imp-cancel').textContent`));
  await js(`settings.sounds = false; 0`);
  log('sources:', await js(`imp.sources.map((s) => s.browser + ' — ' + s.profile).join(' | ')`));
  log('options:', await js(`[...document.querySelectorAll('#imp-body .imp-list > label')].map((l) => l.innerText.replace(/\\s+/g, ' ').trim()).join(' || ')`));
  log('checked extensions:', await js(`[...document.querySelectorAll('#imp-body [data-ext]')].map((c) => c.closest('label').querySelector('.imp-ename').textContent + (c.checked ? ' ✓' : ' ✗') + (c.closest('label').querySelector('small')?.textContent ? ' (' + c.closest('label').querySelector('small').textContent + ')' : '')).join(', ')`));
  await shot('sheet.png');
  // leave only one extension checked (the first), to keep the test fast
  await js(`(() => { const on = [...document.querySelectorAll('#imp-body [data-ext]')].filter((c) => c.checked); on.slice(1).forEach((c) => c.click()); return 0; })()`);
  await click('#imp-go');
  await sleep(300);
  log('during import, buttons:', await js(`['#imp-go', '#imp-cancel', '#imp-close'].map((s) => s.slice(5) + (document.querySelector(s).hidden ? ' hidden' : ' VISIBLE')).join(', ') + ' · ' + document.querySelector('#imp-hint').textContent`));
  const finished = await until(`imp.phase === 'done'`, 90000);
  log('finished:', finished, '·', await js(`document.querySelector('.imp-done p')?.textContent`));
  log('failure warning:', await js(`document.querySelector('.imp-done .imp-warn')?.textContent || 'none'`));
  await shot('done.png');
  log('bookmarks:', await js(`bookmarks.count()`), '· top level:', await js(`bookmarks.list.map((b) => b.folder ? '[' + b.title + ' ' + b.children.length + ']' : b.title).join(', ')`));
  log('history:', await js(`browseHistory.data.visits.length + ' sites · ' + browseHistory.data.searches.length + ' searches'`));
  await sleep(1500);
  log('extensions in Kona:', await js(`extensions.map((e) => e.name).join(', ')`));
  await click('#imp-go');
  log('sheet closed:', await js(`!document.querySelector('#import-sheet').classList.contains('show')`));
  log('new tab:', await js(`[...document.querySelectorAll('#fav-grid .fav-item')].map((b) => b.querySelector('.label').textContent).join(', ')`));
  log('frequent:', await js(`[...document.querySelectorAll('#freq-grid .freq b')].map((b) => b.textContent).join(', ')`));
  await shot('newtab.png');
  // reopen via settings: the already-installed extension appears as "Already in Kona"
  await js(`openImport(); 0`);
  await until(`!!document.querySelector('#imp-body .imp-list')`);
  log('reopening:', await js(`[...document.querySelectorAll('#imp-body .imp-ext.have .imp-ename')].map((x) => x.textContent).join(', ') || 'none marked as installed'`), '·', await js(`document.querySelector('#imp-body [data-pick="bookmarks"]').closest('label').innerText.replace(/\\s+/g, ' ')`));
  app.exit(0);
});
