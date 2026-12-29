// The price of a product page, on Windows: the tag in the address bar, "Track price" in the page's right-click menu,
// the drop found by a background check, and where none of it is offered.
// Run: node scripts/windows.js --run=tests/debug/price-tag.js
const os = require('os'); const path = require('path'); const fs = require('fs'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-price-tag-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const openPrivate = require('../fixtures/private-window');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'price-tag'); fs.mkdirSync(OUT, { recursive: true });

let price = 100;
const server = http.createServer((req, res) => {
  if (req.url === '/slow') return void setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<title>Slow</title>'); }, 2500);
  if (req.url === '/file') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="kona-price-tag.bin"' }); return res.end('x'); }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  if (req.url === '/product') return res.end(`<title>Blender</title><script type="application/ld+json">{"@type":"Product","name":"Test blender","offers":{"price":"${price}","priceCurrency":"EUR"}}</script><h1>Blender</h1><p id="text">A blender for the kitchen</p>
    <p><img id="photo" width="200" height="120" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='120'%3E%3Crect width='200' height='120' fill='teal'/%3E%3C/svg%3E"></p><p><input id="field" value="1"></p><div id="blank" style="height:120px"></div>`);
  res.end('<title>News</title><article>A blender for € 80</article>');
});

app.whenReady().then(async () => {
  let failed = 0;
  const check = (name, ok, detail = '') => { if (!ok) failed++; console.log('R', ok ? 'ok  ' : 'FAIL', name, detail === '' ? '' : JSON.stringify(detail)); };
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    let w1; while (!(w1 = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    const js = (w, c) => w.webContents.executeJavaScript(c, true);
    const shot = async (w, name) => fs.writeFileSync(path.join(OUT, `${name}.png`), (await w.webContents.capturePage()).toPNG());
    const items = "[...document.querySelectorAll('#ctx-menu.show .ctx-item')].map((e) => (e.getAttribute('aria-checked') === 'true' ? '✓ ' : '') + e.querySelector('.ctx-label').textContent)";
    await js(w1, `if ($('#profile-sheet').classList.contains('show')) { closeSheet('#profile-sheet'); draft = null; profileSetupDone(); } settings.sounds = false; navigate(active(), '${base}/product'); 0`); await sleep(1800);
    await js(w1, "window.__toasts = []; { const real = toast; toast = (...a) => { __toasts.push(a[0]); return real(...a); }; } 0");

    /* the tag */
    check('a product page shows the price tag', !(await js(w1, "document.querySelector('#tabs .active .pricebtn').hidden")));
    await js(w1, "document.querySelector('#tabs .active .pricebtn').click(); 0"); await sleep(400);
    const own = await js(w1, items);
    check('the tag menu shows the price', own.some((t) => t.includes('€100.00')), own); await shot(w1, 'tag-menu');
    await js(w1, "[...document.querySelectorAll('#ctx-menu .ctx-item')].find((e) => e.textContent.includes('Notify me')).click(); 0"); await sleep(400);
    check('tracking it keeps the product', (await js(w1, 'settings.priceWatch.length')) === 1 && (await js(w1, "document.querySelector('#tabs .active .pricebtn').classList.contains('on')")));
    price = 80;
    await js(w1, 'settings.priceWatch[0].checked = 0; checkPrices(); 0'); await sleep(2500);
    check('a background check finds the lower price', (await js(w1, 'settings.priceWatch[0].price')) === 80);
    check('and tells it', (await js(w1, '__toasts')).some((x) => x.startsWith('Price dropped')), await js(w1, '__toasts'));

    /* the same in the page's right-click menu */
    const pageMenu = async (w, sel, at) => { // `at`: a point already measured, since executeJavaScript waits for a loading page
      const page = webContents.fromId(await js(w, 'active().wv.getWebContentsId()'));
      const p = at || await page.executeJavaScript(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + Math.min(r.width / 2, 30)), y: Math.round(r.y + r.height / 2) }; })()`);
      for (const type of ['mouseDown', 'mouseUp']) page.sendInputEvent({ type, ...p, button: 'right', clickCount: 1 });
      await sleep(500);
      return js(w, items);
    };
    const close = (w) => js(w, 'closeMenu(); 0');
    const state = async () => { // a click on the page closes the sidebar, which is drawn when it opens
      await js(w1, "openSidebarView('prices'); 0"); await sleep(900);
      return js(w1, "[settings.priceWatch.length, document.querySelector('#tabs .active .pricebtn').classList.contains('on'), $('#sb-price-count').textContent, $$('#sb-list [data-price]').length]");
    };
    const choose = async (name) => { await js(w1, `[...document.querySelectorAll('#ctx-menu .ctx-item')].find((e) => e.textContent.includes(${JSON.stringify(name)})).click(); 0`); await sleep(500); };
    await js(w1, `navigate(active(), '${base}/product'); 0`); await sleep(1800); // the new price, read by the visit
    const tracked = await pageMenu(w1, '#text');
    check('the page menu shows the tracked product marked', tracked.includes('✓ Track price · €80.00'), tracked);
    await shot(w1, 'price-page-menu');
    await choose('Track price');
    const stopped = await state();
    check('choosing it stops: tag, list and count follow', JSON.stringify(stopped) === '[0,false,"",0]', stopped);
    const seen = {};
    for (const sel of ['#photo', '#text', '#blank', '#field']) { seen[sel] = (await pageMenu(w1, sel)).filter((x) => x.includes('Track price')); await close(w1); }
    check('offered on the photo, the text and an empty area, not in a field', ['#photo', '#text', '#blank'].every((k) => seen[k][0] === 'Track price · €80.00') && !seen['#field'].length, seen);
    await js(w1, '__toasts.length = 0; window.__sfxLog = []; settings.sounds = true; 0'); // the log takes the sounds; the test window is mute
    await pageMenu(w1, '#photo'); await choose('Track price');
    const [told, sounds] = await js(w1, '[__toasts, __sfxLog]');
    check('it is told and has its sound', told.includes('You’ll be notified when the price drops') && sounds.includes('select'), [told, sounds]);
    const started = await state();
    check('choosing it tracks: tag, list and count follow', JSON.stringify(started) === '[1,true,"1",1]', started);
    await js(w1, 'settings.sounds = false; toggleSidebar(false); 0'); await sleep(500);
    for (const [lang, label] of [['pt-BR', '✓ Acompanhar preço · €\u00a080,00'], ['es', '✓ Seguir precio · 80,00\u00a0€']]) {
      await js(w1, `setLanguage('${lang}'); 0`); await sleep(400);
      const got = await pageMenu(w1, '#blank'); await shot(w1, `price-page-menu-${lang}`); await close(w1);
      check(`in ${lang}, with the price in its format`, got.includes(label), got);
    }
    await js(w1, "setLanguage('en'); settings.priceAlerts = false; 0"); await sleep(300);
    const none = async (w, sel) => { const got = await pageMenu(w, sel); await close(w); return got.length > 0 && !got.some((x) => x.includes('Track price')); };
    check('not offered with the alerts off', await none(w1, '#blank'));
    await js(w1, `settings.priceAlerts = true; navigate(active(), '${base}/news'); 0`); await sleep(1500);
    check('not offered on an article', await none(w1, 'article'));
    // a store that opens its pages without loading: the data of the next product comes a moment after its address
    await js(w1, `navigate(active(), '${base}/product'); 0`); await sleep(1800);
    const page = webContents.fromId(await js(w1, 'active().wv.getWebContentsId()'));
    const open = (path, data) => page.executeJavaScript(`history.pushState(0, '', '${path}'); setTimeout(() => { document.querySelector('script[type="application/ld+json"]').textContent = ${JSON.stringify(JSON.stringify(data))}; }, 300); 0`, true);
    await open('/product?id=2', { '@type': 'Product', name: 'Other blender', offers: { price: '35', priceCurrency: 'EUR' } }); await sleep(150);
    const between = await none(w1, '#blank'); await sleep(1500);
    const next = await pageMenu(w1, '#blank'); await close(w1);
    check('the next product opened without loading: its own price, never the last one’s', between && next.includes('Track price · €35.00'), next);
    await open('/home', {}); await sleep(1700);
    check('and nothing once the store goes to a page with no product', await none(w1, '#blank'));
    // a store slow to change its data, or that never does: no other product's price, no false drop
    await js(w1, `settings.priceWatch = []; navigate(active(), '${base}/product'); 0`); await sleep(1800);
    await js(w1, `settings.priceWatch = [{ url: '${base}/other', title: 'Other', currency: 'EUR', start: 500, price: 500, low: 500, since: 0, checked: 0 }]; __toasts.length = 0; 0`);
    await page.executeJavaScript("history.pushState(0, '', '/other'); document.title = 'Other blender'; 0", true); await sleep(4000);
    const left = [await none(w1, '#blank'), await js(w1, 'settings.priceWatch[0].price'), await js(w1, '__toasts')];
    check('data left behind by the last product: not offered, no false drop', left[0] && left[1] === 500 && !left[2].length, left);
    await js(w1, 'settings.priceWatch = []; 0');
    await page.executeJavaScript("history.pushState(0, '', '/product'); document.title = 'Blender'; 0", true); await sleep(3500);
    await page.executeJavaScript("history.pushState(0, '', '/product?size=2'); 0", true); await sleep(3500);
    const size = await pageMenu(w1, '#blank'); await close(w1);
    check('another size of the same product, with the same data: still offered', size.includes('Track price · €80.00'), size);
    await page.executeJavaScript("history.replaceState(0, '', '/product/blender'); 0", true); await sleep(3500);
    const tidy = await pageMenu(w1, '#blank'); await close(w1);
    check('nor is it lost when the page tidies its own address', tidy.includes('Track price · €80.00'), tidy);
    await js(w1, `navigate(active(), '${base}/news'); 0`); await sleep(1500);
    await js(w1, `settings.priceWatch = [{ url: '${base}/other', title: 'Other', currency: 'EUR', start: 500, price: 500, low: 500, since: 0, checked: 0 }]; __toasts.length = 0; 0`);
    await page.executeJavaScript(`{ const s = document.createElement('script'); s.type = 'application/ld+json'; s.textContent = '{"@type":"Product","name":"Late","offers":{"price":"9","priceCurrency":"EUR"}}'; document.head.append(s); setTimeout(() => history.pushState(0, '', '/other'), 200); } 0`, true); await sleep(4200);
    const late = [await none(w1, 'article'), await js(w1, 'settings.priceWatch[0].price'), await js(w1, '__toasts')];
    check('nor when that data had come after the last read', late[0] && late[1] === 500 && !late[2].length, late);
    await js(w1, 'settings.priceWatch = []; 0');
    // an address typed over a product, while it loads and when it becomes a download
    await js(w1, `navigate(active(), '${base}/product'); 0`); await sleep(1800);
    const offered = (got) => got.some((x) => x.includes('Track price')), at = { x: 30, y: 60 };
    const before = await pageMenu(w1, '', at); await close(w1);
    await js(w1, `navigate(active(), '${base}/slow'); 0`); await sleep(500);
    const loading = await pageMenu(w1, '', at); await close(w1);
    check('not offered while another address loads over the product', offered(before) && loading.length && !offered(loading), loading); await sleep(2800);
    await js(w1, `navigate(active(), '${base}/product'); 0`); await sleep(1800);
    require('electron').session.fromPartition('persist:kona').once('will-download', (e) => e.preventDefault());
    await js(w1, `navigate(active(), '${base}/file'); 0`); await sleep(1800);
    check('nor when the address becomes a download and the product stays', await none(w1, '#blank'));
    const priv = await openPrivate(w1); await sleep(1200);
    await js(priv, `settings.sounds = false; navigate(active(), '${base}/product'); 0`); await sleep(1800);
    check('not offered in a private window', await none(priv, '#blank'));
    priv.close(); await sleep(600);
  } catch (e) { failed++; console.log('R FAIL', e.stack); }
  console.log(failed ? `R ${failed} FAILED` : 'R ALL OK');
  app.exit(failed ? 1 : 0);
});
