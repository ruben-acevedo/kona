// C3: new default favorites, old list migration, "+" button, and add sheet.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-fav-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows'); fs.mkdirSync(OUT, { recursive: true });
app.whenReady().then(async () => {
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  await sleep(4000);
  wc.on('console-message', (e) => { if (e.level === 'error' || /Uncaught/.test(e.message)) console.log('C error:', e.message); });
  const js = (c) => wc.executeJavaScript(c);
  const log = (...a) => console.log('R', ...a);
  const labels = () => js(`[...document.querySelectorAll('#fav-grid .fav-item')].map((b) => b.querySelector('.label').textContent).join(', ')`);
  log('default:', await labels());
  fs.writeFileSync(path.join(OUT, 'favorites.png'), (await wc.capturePage()).toPNG());

  // untouched old list → becomes the new one
  await js(`localStorage.setItem(profileKey('bookmarks'), JSON.stringify(['https://pt.wikipedia.org','https://github.com','https://www.youtube.com','https://developer.mozilla.org','https://www.figma.com','https://news.ycombinator.com','https://www.electronjs.org','https://www.openstreetmap.org'].map((url, i) => ({ id: 'x' + i, title: 't' + i, url })))); bookmarks.load(); renderStartContent(); 0`);
  log('old list migration:', (await labels()).split(', ').slice(0, 3).join(', '), '…');
  // custom list → kept
  await js(`localStorage.setItem(profileKey('bookmarks'), JSON.stringify([{ id: 'a', title: 'My site', url: 'https://example.com' }])); bookmarks.load(); renderStartContent(); 0`);
  log('custom list kept:', await labels());

  const click = async (sel) => { const p = await js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`); wc.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 }); wc.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 }); await sleep(500); };
  const type = async (text) => { for (const ch of text) { wc.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(15); } };
  const enter = async () => { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); await sleep(500); };

  await click('#fav-add');
  log('sheet open:', await js(`document.querySelector('#fav-sheet').classList.contains('show') && document.activeElement.id`));
  await type('hello world'); await enter();
  log('invalid address → error visible:', await js(`!document.querySelector('#fav-error').hidden`));
  fs.writeFileSync(path.join(OUT, 'favorites-sheet.png'), (await wc.capturePage()).toPNG());
  await js(`document.querySelector('#fav-url').value = ''; 0`);
  await type('github.com'); await enter();
  log('after adding github.com:', await labels(), '· sheet closed:', await js(`!document.querySelector('#fav-sheet').classList.contains('show')`));
  await click('#fav-add'); await type('https://example.com/'); await enter();
  log('duplicate → notice:', await js(`document.querySelector('#toast')?.textContent || ''`));
  app.exit(0);
});
