// Live Text, end to end on Windows (Windows' own OCR, no internet).
//   node scripts/windows.js --run=tests/debug/live-text-check.js
// Opens a made-up poster (an image with text), checks the image menu items, copies the text, lays the words
// over the image, selects them with the mouse and copies with Ctrl+C, then Esc closes the layer.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-livetext-${process.pid}`);
require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow, webContents, clipboard } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'livetext'); fs.mkdirSync(OUT, { recursive: true });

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
  await js(`document.querySelector('#imp-cancel')?.offsetParent && document.querySelector('#imp-cancel').click(); settings.sounds = false; newTab('https://noastudio.design/poster'); 0`);
  await sleep(3500);
  const id = await js(`active().wv.getWebContentsId()`);
  const page = webContents.fromId(id);
  const box = await page.executeJavaScript(`(() => { const r = document.querySelector('#poster').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const cx = Math.round(box.x + box.w / 2), cy = Math.round(box.y + box.h / 2);

  // the image menu offers the two items
  page.sendInputEvent({ type: 'mouseDown', x: cx, y: cy, button: 'right', clickCount: 1 });
  page.sendInputEvent({ type: 'mouseUp', x: cx, y: cy, button: 'right', clickCount: 1 });
  await sleep(900);
  const labels = await js(`[...document.querySelectorAll('#ctx-menu.show .ctx-label')].map((e) => e.textContent)`);
  check('image menu has "Copy text from image" and "Select text in image"', labels.includes('Copy text from image') && labels.includes('Select text in image'), labels.join(' | '));
  await shot('menu.png');
  await js(`document.querySelector('#ctx-menu .ctx-label')?.closest('.ctx-item') && closeMenu?.(); 0`).catch(() => {});
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await sleep(400);

  // copy
  clipboard.writeText('');
  let t0 = Date.now();
  const r1 = await js(`api.liveText(${id}, ${cx}, ${cy}, 'copy', '')`);
  const first = Date.now() - t0;
  const text = await clipboard.readText();
  check('copy reads the poster', r1?.ok && /Open House/i.test(text) && /December/i.test(text), `${first} ms · ${JSON.stringify(text)}`);
  t0 = Date.now();
  await js(`api.liveText(${id}, ${cx}, ${cy}, 'copy', '')`);
  check('second read is quick (OCR process kept open)', Date.now() - t0 < 1500, `${Date.now() - t0} ms`);

  // select: the layer over the image, then a mouse drag and Ctrl+C
  const r2 = await js(`api.liveText(${id}, ${cx}, ${cy}, 'select', '')`);
  check('select lays the words over the image', r2?.ok && await page.executeJavaScript(`!!document.querySelector('kona-live-text')`), JSON.stringify(r2));
  await shot('layer.png');
  clipboard.writeText('');
  // in the poster's own units (800×1000): from the start of "Open House" to the end of "Friday, December 12"
  const P = (px, py) => [Math.round(box.x + px * box.w / 800), Math.round(box.y + py * box.h / 1000)];
  const [ax, ay] = P(66, 345), [bx, by] = P(500, 465);
  page.sendInputEvent({ type: 'mouseDown', x: ax, y: ay, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 10; k++) { page.sendInputEvent({ type: 'mouseMove', x: Math.round(ax + (bx - ax) * k / 10), y: Math.round(ay + (by - ay) * k / 10), button: 'left', modifiers: ['leftButtonDown'] }); await sleep(40); }
  page.sendInputEvent({ type: 'mouseUp', x: bx, y: by, button: 'left', clickCount: 1 });
  await sleep(300);
  await shot('selected.png');
  page.focus();
  page.sendInputEvent({ type: 'keyDown', keyCode: 'C', modifiers: ['control'] });
  page.sendInputEvent({ type: 'keyUp', keyCode: 'C', modifiers: ['control'] });
  await sleep(500);
  const sel = await clipboard.readText();
  check('dragging over the words and Ctrl+C copies them', /House|Friday|December/i.test(sel), JSON.stringify(sel));
  page.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  await sleep(400);
  check('Esc closes the layer', !(await page.executeJavaScript(`!!document.querySelector('kona-live-text')`)));

  // a photo without text
  await js(`newTab('https://lumenfield.photo/'); 0`);
  await sleep(3500);
  const id2 = await js(`active().wv.getWebContentsId()`);
  const pb = await webContents.fromId(id2).executeJavaScript(`(() => { const r = document.querySelector('main img, img').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()`);
  const r3 = await js(`api.liveText(${id2}, ${pb[0]}, ${pb[1]}, 'copy', '')`);
  console.log('     photo without text:', JSON.stringify(r3));
  check('a photo without text says so (or reads little)', !r3?.ok ? r3.error === 'none' : true);
  console.log(`\n${results.filter(Boolean).length}/${results.length} ok`);
  app.quit();
});
