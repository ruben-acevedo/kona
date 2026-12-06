// Tracked prices in the sidebar: the menu item and its count, the list, removing one, and Settings showing
// products tracked after it was first built.  Run: node scripts/windows.js --run=tests/debug/price-sidebar.js
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-price-sb-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows'); fs.mkdirSync(OUT, { recursive: true });

app.whenReady().then(async () => {
  let ok = true;
  const check = (name, pass, got) => { if (!pass) ok = false; console.log('R', pass ? 'ok  ' : 'FAIL', name, got === undefined ? '' : JSON.stringify(got)); };
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const wc = w.webContents; await sleep(3000);
    const js = (c) => wc.executeJavaScript(c, true);
    await js(`if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } settings.sounds = false; 0`);
    const item = (url, title, start, price) => ({ url, title, currency: 'BRL', start, price, low: price, since: Date.now(), checked: Date.now() });
    // Settings built first, with nothing tracked
    await js(`openSettings('geral'); 0`); await sleep(800);
    check('settings starts empty', await js(`!!$('#st-geral .st-empty')`));
    await js(`settings.priceWatch = [${JSON.stringify(item('https://shop.example/a', 'Air fryer', 526.21, 526.21))}, ${JSON.stringify(item('https://shop.example/b', 'Coffee', 49, 39))}];
      saveSettings(); priceListsChanged(); 0`);
    await sleep(300);
    await js(`openSettings('geral'); 0`); await sleep(800);
    check('settings lists them after reopening', await js(`$$('#st-geral .st-price-row').length`) === 2, await js(`$$('#st-geral .st-price-row').length`));
    // the sidebar: item with count, then the list
    await js(`newTab(); 0`); await sleep(1200);
    await js(`toggleSidebar(true); 0`); await sleep(1200);
    check('sidebar count', await js(`$('#sb-price-count').textContent`) === '2', await js(`$('#sb-price-count').textContent`));
    await js(`$('#sidebar [data-view="prices"]').click(); 0`); await sleep(700);
    check('title', await js(`$('#sb-subtitle').textContent`) === 'Tracked prices', await js(`$('#sb-subtitle').textContent`));
    const rows = await js(`$$('#sb-list [data-price]').map((r) => r.textContent.replace(/\\s+/g, ' ').trim())`);
    check('two rows, newest first, drop shown', rows.length === 2 && /Coffee/.test(rows[0]) && /↓/.test(rows[0]), rows);
    fs.writeFileSync(path.join(OUT, 'price-sidebar.png'), (await wc.capturePage()).toPNG());
    await js(`$('#sb-list [data-price] [data-act="remove-price"]').click(); 0`); await sleep(1000);
    check('one left after remove', await js(`$$('#sb-list [data-price]').length`) === 1 && await js(`settings.priceWatch.length`) === 1);
    check('count follows', await js(`$('#sb-price-count').textContent`) === '1');
    await js(`$('#sb-list [data-price] [data-act="remove-price"]').click(); 0`); await sleep(1000);
    check('empty state', await js(`!!$('#sb-list .sb-empty')`));
    // the price tag menu opens the sidebar list
    await js(`toggleSidebar(false); 0`); await sleep(400);
    await js(`openSidebarView('prices'); 0`); await sleep(1000);
    check('menu path opens the view', await js(`$('#sidebar').classList.contains('sub-open') && sb.view === 'prices'`));
  } catch (e) { ok = false; console.log('R FAIL', e.stack); }
  console.log('R', ok ? 'ALL OK' : 'SOME FAILED');
  app.exit(0);
});
