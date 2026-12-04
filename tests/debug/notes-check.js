// Highlights and notes, end to end on Windows.
//   node scripts/windows.js --run=tests/debug/notes-check.js
// On a made-up article: selects a sentence with the mouse and highlights it from the floating bar, reloads (it
// comes back painted), writes a comment in the highlight's card, opens the list with Alt+N, checks the page
// menu's items and removes the highlight.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-notes-${process.pid}`);
require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'notes'); fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3000);
  w.unmaximize(); w.setSize(1400, 950); w.center();
  const js = (c) => wc.executeJavaScript(c);
  const results = [];
  const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); };
  const shot = async (name) => { await sleep(600); fs.writeFileSync(path.join(OUT, name), (await wc.capturePage()).toPNG()); console.log('R', name); };

  await sleep(1200);
  await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } 0`);
  await sleep(1500);
  await js(`document.querySelector('#imp-cancel')?.offsetParent && document.querySelector('#imp-cancel').click(); settings.sounds = false; newTab('https://alohaalmanac.travel/big-island-in-seven-days'); 0`);
  await sleep(3500);
  const id = await js(`active().wv.getWebContentsId()`);
  const page = webContents.fromId(id);
  // selects the second sentence-sized piece of the first long paragraph, as a person would with the mouse
  const select = () => page.executeJavaScript(`(() => { const p = [...document.querySelectorAll('p')].find((x) => x.textContent.trim().length > 120); const n = [...p.childNodes].find((c) => c.nodeType === 3 && c.data.trim().length > 60);
    const r = document.createRange(); r.setStart(n, 10); r.setEnd(n, 60); const s = getSelection(); s.removeAllRanges(); s.addRange(r); p.scrollIntoView({ block: 'center' });
    const b = r.getBoundingClientRect(); return { text: r.toString(), x: Math.round(b.left + 20), y: Math.round(b.top + b.height / 2) }; })()`);
  const has = (name) => page.executeJavaScript(`CSS.highlights.has('kona-note-${name}')`);

  // a person's drag over a sentence: the floating bar shows up over it
  const spot = await page.executeJavaScript(`(() => { const p = [...document.querySelectorAll('p')].find((x) => x.textContent.trim().length > 120); p.scrollIntoView({ block: 'center' }); const n = [...p.childNodes].find((c) => c.nodeType === 3 && c.data.trim().length > 60);
    const r = document.createRange(); r.setStart(n, 10); r.setEnd(n, 60); const b = r.getClientRects()[0]; return { x1: Math.round(b.left + 1), x2: Math.round(b.right - 1), y: Math.round(b.top + b.height / 2) }; })()`);
  await sleep(500);
  page.sendInputEvent({ type: 'mouseDown', x: spot.x1, y: spot.y, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 8; k++) { page.sendInputEvent({ type: 'mouseMove', x: Math.round(spot.x1 + (spot.x2 - spot.x1) * k / 8), y: spot.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(30); }
  page.sendInputEvent({ type: 'mouseUp', x: spot.x2, y: spot.y, button: 'left', clickCount: 1 });
  await sleep(700);
  check('selecting text shows the floating bar', await js(`document.querySelector('#note-bar').classList.contains('show')`));
  await shot('bar.png');
  await js(`document.querySelector('#note-bar .note-dot.c-yellow').click(); 0`);
  await sleep(1200);
  const n1 = await js(`JSON.stringify(notes.items)`);
  check('a click on a color saves the passage with its neighbours', JSON.parse(n1).length === 1 && JSON.parse(n1)[0].text.length > 20 && JSON.parse(n1)[0].before.length > 0 && !(await js(`document.querySelector('#note-bar').classList.contains('show')`)), n1.slice(0, 160));
  check('the page paints it', await has('yellow'));
  await shot('highlighted.png');

  await js(`active().wv.reload(); 0`);
  await sleep(3500);
  check('after a reload it is painted again', await has('yellow'));

  // a click on the highlight opens its card
  const noteId = JSON.parse(n1)[0].id;
  const mid = Math.round((spot.x1 + spot.x2) / 2);
  page.sendInputEvent({ type: 'mouseDown', x: mid, y: spot.y, button: 'left', clickCount: 1 });
  page.sendInputEvent({ type: 'mouseUp', x: mid, y: spot.y, button: 'left', clickCount: 1 });
  await sleep(900);
  check('a click on the highlight opens its card', await js(`document.querySelector('#note-card').classList.contains('show') && document.activeElement?.matches('#note-card textarea')`));
  await js(`document.querySelector('#note-card textarea').value = 'Book the volcano tour early'; document.querySelector('#note-card .note-dot.c-pink').click(); 0`);
  await sleep(500);
  await shot('card.png');
  check('a color in the card keeps what is being typed', await js(`document.querySelector('#note-card textarea')?.value === 'Book the volcano tour early' && notes.items[0].color === 'pink'`));
  await js(`document.querySelector('#note-card textarea').focus(); 0`);
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
  await sleep(900);
  check('Enter saves the comment and closes the card', await js(`notes.items[0].note === 'Book the volcano tour early' && !document.querySelector('#note-card').classList.contains('show')`));
  check('the page shows the new color and that something is written', await has('pink') && await has('written') && !(await has('yellow')));

  w.focus(); wc.focus();
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'N', modifiers: ['alt'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'N', modifiers: ['alt'] });
  await sleep(900);
  check('Alt+N opens the sidebar on Highlights', await js(`sidebarOpen() && sb.view === 'notes' && !!document.querySelector('#sb-list .sb-row.note')`));
  await shot('list.png');

  // the page menu: over the highlight, and over a fresh selection
  // a simulated click lands where it's sent, but the menu is told a place counted from the window's top (a real
  // click isn't): to ask about a point of the page, the click goes that much higher
  const top = Math.round(await js(`active().wv.getBoundingClientRect().top`));
  const menu = async (x, y0, ask = false) => { const y = ask ? y0 - top : y0; page.sendInputEvent({ type: 'mouseDown', x, y, button: 'right', clickCount: 1 }); page.sendInputEvent({ type: 'mouseUp', x, y, button: 'right', clickCount: 1 }); await sleep(900);
    const l = await js(`[...document.querySelectorAll('#ctx-menu.show .ctx-label')].map((e) => e.textContent)`); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await sleep(400); return l; };
  await js(`toggleSidebar(false); 0`); await sleep(600);
  const pos = await page.executeJavaScript(`(() => { const p = [...document.querySelectorAll('p')].find((x) => x.textContent.trim().length > 120); const n = [...p.childNodes].find((c) => c.nodeType === 3 && c.data.trim().length > 60);
    const r = document.createRange(); r.setStart(n, 20); r.setEnd(n, 30); const b = r.getBoundingClientRect(); return { x: Math.round(b.left + 4), y: Math.round(b.top + b.height / 2) }; })()`);
  console.log('   at:', JSON.stringify(pos), await js(`api.notes.at(${id}, ${pos.x}, ${pos.y})`), await page.executeJavaScriptInIsolatedWorld(1996, [{ code: `(() => { const p = document.caretPositionFromPoint(${pos.x}, ${pos.y}); return JSON.stringify({ node: p?.offsetNode?.nodeName, off: p?.offset, text: p?.offsetNode?.data?.slice(0, 40) }); })()` }]));
  const onNote = await menu(pos.x, pos.y, true);
  console.log('   ctx:', await js(`JSON.stringify(window.__ctx)`));
  check('right-click on the highlight offers to edit or remove it', onNote.includes('Edit comment…') && onNote.includes('Remove highlight'), onNote.join(' | '));
  const sel2 = await page.executeJavaScript(`(() => { const ps = [...document.querySelectorAll('p')].filter((x) => x.textContent.trim().length > 120); const n = [...ps[1].childNodes].find((c) => c.nodeType === 3 && c.data.trim().length > 40);
    const r = document.createRange(); r.setStart(n, 5); r.setEnd(n, 35); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ps[1].scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return { x: Math.round(b.left + 20), y: Math.round(b.top + b.height / 2) }; })()`);
  await sleep(400);
  const onSel = await menu(sel2.x, sel2.y);
  check('right-click on a selection offers Highlight and Add note…', onSel.includes('Highlight') && onSel.includes('Add comment…'), onSel.join(' | '));

  await js(`notes.remove(${JSON.stringify(noteId)}); 0`);
  await sleep(900);
  check('removing it clears the page', !(await has('pink')) && !(await has('written')));

  // Ctrl+Z on the page takes back the highlight just made
  await select(); await sleep(300);
  await js(`highlightSelection(); 0`); await sleep(1200);
  check('a new highlight is painted', (await js(`notes.items.length`)) === 1 && await has('pink'));
  page.focus();
  page.sendInputEvent({ type: 'keyDown', keyCode: 'Z', modifiers: ['control'] }); page.sendInputEvent({ type: 'keyUp', keyCode: 'Z', modifiers: ['control'] });
  await sleep(1200);
  check('Ctrl+Z takes back the highlight just made', (await js(`notes.items.length`)) === 0 && !(await has('pink')));

  // selecting a highlighted passage: the bar offers to remove it
  await select(); await sleep(300);
  await js(`highlightSelection(); 0`); await sleep(1200);
  const again = await page.executeJavaScript(`(() => { const p = [...document.querySelectorAll('p')].find((x) => x.textContent.trim().length > 120); p.scrollIntoView({ block: 'center' }); const n = [...p.childNodes].find((c) => c.nodeType === 3 && c.data.trim().length > 60);
    const r = document.createRange(); r.setStart(n, 10); r.setEnd(n, 60); const b = r.getClientRects()[0]; return { x1: Math.round(b.left + 1), x2: Math.round(b.right - 1), y: Math.round(b.top + b.height / 2) }; })()`);
  await sleep(500);
  page.sendInputEvent({ type: 'mouseDown', x: again.x1, y: again.y, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 8; k++) { page.sendInputEvent({ type: 'mouseMove', x: Math.round(again.x1 + (again.x2 - again.x1) * k / 8), y: again.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(30); }
  page.sendInputEvent({ type: 'mouseUp', x: again.x2, y: again.y, button: 'left', clickCount: 1 });
  await sleep(900);
  check('selecting a highlighted passage shows Remove on the bar', await js(`document.querySelector('#note-bar').classList.contains('show') && !!document.querySelector('#note-bar [data-remove]')`));
  await shot('bar-remove.png');
  await js(`document.querySelector('#note-bar [data-remove]')?.click(); 0`); await sleep(1200);
  check('the bar removes the highlight', (await js(`notes.items.length`)) === 0 && !(await has('pink')) && !(await js(`document.querySelector('#note-bar').classList.contains('show')`)));
  console.log(`\n${results.filter(Boolean).length}/${results.length} ok`);
  app.exit(0);
});
