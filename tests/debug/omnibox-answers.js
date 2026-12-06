// The address bar's newer answers against the real services (Frankfurter, Open-Meteo, Wiktionary, units)
// and the ">" commands. Needs internet. Screenshots go to the temp folder (kona-oa-*.png).
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-oa-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); };
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));

app.whenReady().then(async () => {
  let w; while (!(w = wins()[0])) await sleep(50);
  await sleep(3000); w.focus(); w.webContents.focus();
  w.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) console.log('R console', msg.slice(0, 300)); });
  const js = (c) => w.webContents.executeJavaScript(c);
  const shot = async (name) => { const img = await w.webContents.capturePage(); require('fs').writeFileSync(path.join(os.tmpdir(), `kona-oa-${name}.png`), img.toPNG()); };
  const type = async (text) => {
    await js("(() => { const i = document.querySelector('#tabs .active input'); i.focus(); i.select(); return 0; })()");
    for (const ch of text) { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(30); }
  };
  const key = (k, modifiers = []) => { w.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers }); };
  const rows = () => js("[...document.querySelectorAll('#omnibox .om-row')].map((r) => r.className.replace('om-row', '').trim() + ': ' + r.textContent.replace(/\\s+/g, ' ').trim())");
  try {
    await js("settings.sounds = false; window.__errors = ''; addEventListener('error', (e) => { window.__errors += e.message + ' | '; }); 0");
    const cases = [
      ['100 usd em brl', /om-answer.*\$.*R\$/], ['dólar hoje', /om-answer.*R\$/], ['50 euros to dollars', /om-answer.*€.*\$/],
      ['10 km em milhas', /om-calc.*= 6,21 milhas|om-calc.*= 6.21 milhas/], ['70 f to c', /om-calc.*°C/],
      ['hora em Tóquio', /om-answer.*\d\d:\d\d.* · T[óo]quio, Ja/i], ['tokyo time', /om-answer.*\d\d:\d\d/],
      ['define saudade', /om-answer.*saudade/], ['o que significa serendipity', /om-answer.*serendipity/],
    ];
    for (const [q, re] of cases) {
      await type(q); await sleep(2500);
      const r = await rows();
      if (!r.length || !r[0].includes(q.split(' ')[0])) console.log('R value', await js("document.querySelector('#tabs .active input').value + ' | open=' + omnibox.isOpen() + ' | focus=' + (document.activeElement?.tagName)"));
      check(`"${q}"`, r.some((x) => re.test(x)), r.slice(0, 3));
      if (q === 'define saudade') { check('a meaning brings no Wikipedia article along', !r.some((x) => /om-wiki/.test(x)), r); key('Down'); await sleep(400); await shot('define'); }
      if (q === '100 usd em brl') await shot('fx');
    }
    // "first time" is not a clock
    await type('first time'); await sleep(2500);
    check('"first time" has no clock', !(await rows()).some((x) => /om-answer.*\d\d:\d\d/.test(x)));
    // the side panel only with a Wikipedia summary
    await type('albert einstein'); await sleep(2500);
    check('panel with a Wikipedia summary', await js("document.getElementById('omnibox').classList.contains('om-wide')"));
    key('Down'); key('Down'); await sleep(1200);
    check('the panel stays on a suggestion without an article', await js("document.getElementById('omnibox').classList.contains('om-wide') && !!document.querySelector('.om-pv .pv-title')"));
    await type('100 usd em brl'); await sleep(1500);
    check('no panel without one', !(await js("document.getElementById('omnibox').classList.contains('om-wide')")));
    await shot('narrow');
    // a rate or a clock never keeps (or brings) a Wikipedia panel, even when the search engine completes the text
    await type('kona coffee'); await sleep(2500);
    await type('100 dollars in euros'); await sleep(3000);
    check('a rate after a summary drops the panel', !(await js("document.getElementById('omnibox').classList.contains('om-wide')")));
    await type('time in tokyo'); await sleep(3000);
    check('"time in tokyo" brings no Wikipedia panel', !(await js("document.getElementById('omnibox').classList.contains('om-wide')")), await js("document.querySelector('.om-pv .pv-title')?.textContent || ''"));
    // half typed: the search engine's first suggestion says who is meant
    await type('abel fer'); await sleep(3500);
    const half = await js("document.getElementById('omnibox').classList.contains('om-wide') ? document.querySelector('.om-pv .pv-title')?.textContent : null");
    check('"abel fer" opens the panel for a person', !!half, half);
    await shot('half');
    // commands
    await type('>tab'); await sleep(500);
    const cr = await rows();
    console.log('R typed', await js("document.querySelector('#tabs .active input').value"));
    check('">tab" lists tab commands', cr.length >= 2 && cr.every((x) => /om-command/.test(x)) && cr.some((x) => /New tab/.test(x)), cr);
    await shot('commands');
    await type('>settings'); await sleep(400); key('Return'); await sleep(1200);
    check('">settings" + Enter opens Settings', await js("tabs.some((t) => t.url === SETTINGS) && active().url === SETTINGS"));
    const err = await js("window.__errors || ''");
    check('no page errors', !err, err);
  } catch (e) { check('script', false, e.stack); }
  console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  app.exit(0);
});
