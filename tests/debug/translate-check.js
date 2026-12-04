// Page translation, end to end on Windows (needs the internet: it calls Google Translate).
//   node scripts/windows.js --run=tests/debug/translate-check.js
// Opens a made-up recipe page in Spanish, checks the icon, translates it to English from the panel,
// checks the text and that the link inside the sentence still works, then goes back to the original.
const os = require('os'); const fs = require('fs'); const path = require('path');
require('../demo-sites/serve.js')();
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'translate');
fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3000);
  w.unmaximize(); w.setSize(1600, 1000); w.center();
  const js = (c) => wc.executeJavaScript(c);
  const results = [];
  const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); };
  const shot = async (name) => { await sleep(700); fs.writeFileSync(path.join(OUT, name), (await wc.capturePage()).toPNG()); console.log('R', name); };
  const page = (c) => js(`active().wv.executeJavaScript(${JSON.stringify(c)})`);

  await sleep(1200);
  await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } 0`); // first launch of the test profile
  await sleep(1500);
  await js(`document.querySelector('#imp-cancel')?.offsetParent && document.querySelector('#imp-cancel').click(); 0`); // and its import offer
  await js(`settings.sounds = false; settings.translate = { target: 'en', always: {}, never: {} }; newTab('https://saltandember.kitchen/es'); 0`);
  await sleep(3500);
  check('icon shows for a Spanish page', await js(`!document.querySelector('.tab.active .trbtn').hidden`));
  await js(`document.querySelector('.tab.active .trbtn').click(); 0`);
  await sleep(600);
  check('panel opens with Spanish → English', await js(`document.querySelector('#translate-pop.show .tp-from')?.textContent + ' → ' + document.querySelector('#translate-pop .tp-to').value`).then((s) => { console.log('    ', s); return /→ en$/.test(s); }));
  await shot('panel.png');
  await js(`document.querySelector('#translate-pop [data-act="translate"]').click(); 0`);
  let on = false;
  for (let i = 0; i < 40 && !on; i++) { await sleep(500); on = await js(`!!active().tr?.active`); }
  check('page translated', on);
  const h1 = await page(`document.querySelector('h1').textContent`);
  check('title in English', /butter|sage|pappardelle/i.test(h1) && !/mantequilla/i.test(h1), h1);
  const lead = await page(`(() => { const p = document.querySelector('.lead'), a = p.querySelector('a'); return [p.textContent, a && a.getAttribute('href'), a && a.textContent]; })()`);
  check('link kept inside the translated sentence', lead[1] === '/es/fiestas' && !!lead[2], JSON.stringify(lead));
  check('tab title translated', !/Comida lenta/.test(await js(`active().title`)), await js(`active().title`));
  check('icon turned blue', await js(`document.querySelector('.tab.active .trbtn').classList.contains('on')`));
  await shot('translated.png');
  await js(`document.querySelector('#translate-pop [data-act="original"]').click(); 0`);
  await sleep(1200);
  const back = await page(`document.querySelector('h1').textContent`);
  check('Show original brings the Spanish back', /mantequilla/.test(back), back);
  check('menu offers "Translate to English"', await js(`translateMenuItems(active())[0]?.label`).then((l) => { console.log('    ', l); return /English|inglés|inglês/i.test(l); }));
  await js(`closeTranslatePop(); 0`);
  // an English page in an English UI: no icon
  await js(`settings.translate.target = null; newTab('https://saltandember.kitchen/'); 0`);
  await sleep(3000);
  const ui = await js('i18n.lang');
  check(`no icon for a page already in the UI's language (${ui})`, ui !== 'en' || await js(`document.querySelector('.tab.active .trbtn').hidden`));
  console.log(`\n${results.filter(Boolean).length}/${results.length} ok`);
  app.quit();
});
