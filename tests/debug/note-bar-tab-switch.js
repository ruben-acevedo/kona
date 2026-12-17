// The highlight bar and card leave with their tab: Ctrl+Tab and Ctrl+W close them.
//   node scripts/windows.js --run=tests/debug/note-bar-tab-switch.js
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-notebar-${process.pid}`);
require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'note-bar-tab-switch'); fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  const results = [];
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const wc = w.webContents;
    await sleep(3000);
    w.unmaximize(); w.setSize(1400, 950); w.center();
    const js = (c) => wc.executeJavaScript(c);
    const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); };
    const shot = async (name) => { await sleep(500); fs.writeFileSync(path.join(OUT, name), (await wc.capturePage()).toPNG()); console.log('R', name); };
    const shown = (sel) => js(`document.querySelector('${sel}').classList.contains('show')`);

    await sleep(1200);
    await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } 0`);
    await sleep(1500);
    await js(`document.querySelector('#imp-cancel')?.offsetParent && document.querySelector('#imp-cancel').click(); settings.sounds = false; 0`);

    // two article tabs; the bar is opened on the second one
    const openArticle = async () => { await js(`newTab('https://alohaalmanac.travel/big-island-in-seven-days'); 0`); await sleep(3500); return webContents.fromId(await js(`active().wv.getWebContentsId()`)); };
    await openArticle();
    let page = await openArticle();
    const tabCount = () => js(`tabs.length`);

    // a person's drag over a sentence
    const drag = async () => {
      await page.executeJavaScript(`getSelection().removeAllRanges()`); // a press inside a selection would drag the text
      const s = await page.executeJavaScript(`(() => { const p = [...document.querySelectorAll('p')].find((x) => x.textContent.trim().length > 120); p.scrollIntoView({ block: 'center' }); const n = [...p.childNodes].find((c) => c.nodeType === 3 && c.data.trim().length > 60);
        const r = document.createRange(); r.setStart(n, 10); r.setEnd(n, 60); const b = r.getClientRects()[0]; return { x1: Math.round(b.left + 1), x2: Math.round(b.right - 1), y: Math.round(b.top + b.height / 2) }; })()`);
      await sleep(400);
      page.focus();
      page.sendInputEvent({ type: 'mouseDown', x: s.x1, y: s.y, button: 'left', clickCount: 1 });
      for (let k = 1; k <= 8; k++) { page.sendInputEvent({ type: 'mouseMove', x: Math.round(s.x1 + (s.x2 - s.x1) * k / 8), y: s.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(30); }
      page.sendInputEvent({ type: 'mouseUp', x: s.x2, y: s.y, button: 'left', clickCount: 1 });
      await sleep(800);
      return s;
    };
    const key = async (keyCode, modifiers) => { page.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); page.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(900); };

    // 1. Ctrl+Tab
    await drag();
    check('selecting text shows the color bar', await shown('#note-bar'));
    await shot('1-bar.png');
    const before = await js(`activeId`);
    await key('Tab', ['control']);
    check('Ctrl+Tab switched tab', (await js(`activeId`)) !== before);
    check('Ctrl+Tab: the color bar is gone', !(await shown('#note-bar')));
    await shot('2-after-ctrl-tab.png');

    // 2. Ctrl+W on the tab with the bar
    await js(`activate(${JSON.stringify(before)}); 0`); await sleep(900);
    page = webContents.fromId(await js(`active().wv.getWebContentsId()`));
    await drag();
    check('the bar shows again on the article', await shown('#note-bar'));
    const n = await tabCount();
    await key('W', ['control']);
    check('Ctrl+W closed the tab', (await tabCount()) === n - 1);
    check('Ctrl+W: the color bar is gone', !(await shown('#note-bar')));
    await shot('3-after-ctrl-w.png');

    // 3. a highlight's card, with a comment being typed, then Ctrl+Tab: closes and keeps the comment
    page = webContents.fromId(await js(`active().wv.getWebContentsId()`));
    const s = await drag();
    await js(`document.querySelector('#note-bar .note-dot.c-yellow').click(); 0`); await sleep(1200);
    const mid = Math.round((s.x1 + s.x2) / 2);
    page.sendInputEvent({ type: 'mouseDown', x: mid, y: s.y, button: 'left', clickCount: 1 });
    page.sendInputEvent({ type: 'mouseUp', x: mid, y: s.y, button: 'left', clickCount: 1 });
    await sleep(900);
    check('a click on the highlight opens its card', await shown('#note-card'));
    await js(`document.querySelector('#note-card textarea').value = 'kept on tab switch'; 0`);
    const cur = await js(`activeId`);
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Tab', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Tab', modifiers: ['control'] }); await sleep(900); // typing in the card
    check('Ctrl+Tab from the card: the card is gone', (await js(`activeId`)) !== cur && !(await shown('#note-card')));
    check('…and the comment typed in it was saved', await js(`notes.items[0]?.note === 'kept on tab switch'`));
    await shot('4-card-after-switch.png');
  } catch (e) { console.log('FAIL error', e.stack || e); results.push(false); }
  console.log(results.every(Boolean) ? 'ALL OK' : 'SOME FAILED');
  app.exit(0);
});
