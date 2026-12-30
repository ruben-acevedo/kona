// The price of a product page, on Windows: the tag in the address bar, "Track price" in the page's right-click menu,
// the drop found by a background check, the warning when a check fails, and where none of it is offered.
// Run: node scripts/windows.js --run=tests/debug/price-tag.js
const os = require('os'); const path = require('path'); const fs = require('fs'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-price-tag-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const openPrivate = require('../fixtures/private-window');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'price-tag'); fs.mkdirSync(OUT, { recursive: true });

let price = 100;
// stores that publish no price: it's only in the text, in the format of Amazon (the cents apart, a copy for screen readers)
const amount = (sign, whole, cents, sep) => `<span class="a-price now"><span class="sr">${sign}${whole}${sep}${cents}</span><span aria-hidden="true"><span>${sign}</span><span>${whole}<i>${sep}</i></span><span class="cents">${cents}</span></span></span>`;
const store = (h1, box, more = '') => `<title>${h1} | Store</title><style>body{font:14px Arial}.now{font-size:28px}.cents{font-size:13px;vertical-align:super}.sr{position:absolute;width:1px;height:1px;overflow:hidden}.big{font-size:28px}.card img{width:120px;height:120px}</style>
  <h1>${h1}</h1><div id="buy">${box}</div>${more}<p id="text">A lamp for the desk</p><div id="blank" style="height:80px"></div>`;
const cart = '<form><input type="submit" value="Add to cart"></form>';
const card = (n, p) => `<li class="card"><a href="/other-${n}"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"><h3>Lamp ${n}</h3></a><div class="big">${p}</div><button>Add to cart</button></li>`;
let lamp = '189', lampGone = false, robot = false;
const WRITTEN = {
  '/real': () => store('Lamp', lampGone ? `<p>Currently unavailable</p><div class="card"><a href="/other"><img src="data:,"><h3>Another lamp</h3></a>${amount('R$', '10', '90', ',')}${cart}</div>` : `<div>De: <s>R$ 219,90</s></div>${amount('R$', lamp, '90', ',')}<div>em até 10x de R$ 18,99 sem juros</div><div>Frete: R$ 12,00</div>${cart}`),
  '/dollar': () => store('Lamp', `${amount('$', '44', '99', '.')}<div>($0.47 / Ounce)</div><div class="big">Shipping: $12.00</div><div class="big">2-year warranty $9.99</div>${cart}`),
  '/euro': () => store('Lámpara', '<div class="big">1.299,90 €</div><button>Añadir al carrito</button>'),
  '/related': () => store('Lamp', `<div class="big">$20.00</div>${cart}`, `<ul>${card(1, '$10.00')}${card(2, '$15.00')}</ul>`),
  '/named': () => `<title>Slim Jeans Original | Store</title><style>.big{font-size:28px}</style><div><h1>Slim Jeans Original</h1><div>20% OFF</div><div class="big">$80.00</div><div style="font-size:18px">Gift box $15.00</div>${cart}</div>`,
  '/pounds': () => store('Lamp', `<div class="big">£200.00</div><div style="font-size:18px">Approx. $250.00</div>${cart}`),
  '/pesos': () => store('Lamp', `<div class="big">$ 199.900</div>${cart}`),
  '/tie': () => store('Lamp', `<div class="big">$20.00</div><div class="big">$25.00</div>${cart}`),
  '/no-button': () => store('Lamp', '<div class="big">$20.00</div>'),
  '/list': () => store('Lamps', '', `<ul>${card(1, '$10.00')}${card(2, '$15.00')}</ul>`),
  '/search': () => store('Results for lamp', '', `<ul>${card(1, '$10.00')}</ul>`),
  '/story': () => store('The best lamp', '<p>We found a lamp for $80 that lights the whole room and lasts for many years of daily use, by day and by night.</p><a href="https://store.example/lamp">Buy now</a>'),
};
const server = http.createServer((req, res) => {
  if (req.url === '/slow') return void setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<title>Slow</title>'); }, 2500);
  if (req.url === '/file') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="kona-price-tag.bin"' }); return res.end('x'); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  if (robot && req.url === '/real') return res.end('<title>Store</title><h1>Type the characters you see</h1>');
  if (WRITTEN[req.url]) return res.end(WRITTEN[req.url]());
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
    /* stores that publish no price */
    const want = {
      '/real': ['R$189.90', 'reais, not the old price, a payment or the shipping'], '/dollar': ['$44.99', 'dollars, not a unit’s price, the shipping or a warranty'], '/euro': ['€1,299.90', 'euros'],
      '/related': ['$20.00', 'not the related products'], '/tie': [null, 'two prices the same size'],
      '/named': ['$80.00', 'under a discount, a product with a name like an old price’s'], '/pounds': [null, 'a currency that isn’t read, with its conversion'], '/pesos': [null, 'pesos are no dollars'], '/no-button': [null, 'no buy button'], '/list': [null, 'a list of products'],
      '/search': [null, 'a search with one result'], '/story': [null, 'an article with a price and a link to a store'],
    };
    const first = await js(w1, 'activeId'); // all at once, each in a tab behind this one
    const opened = await js(w1, `${JSON.stringify(Object.keys(want))}.map((path) => { const t = makeTab('${base}' + path); ensureWebview(t); return [path, t.id]; })`); await sleep(3500);
    for (const [path, id] of opened) {
      const got = await js(w1, `(() => { const t = tabs.find((x) => x.id === ${id}); return [t.loading, priceMenuItems(t)[0]?.label.replace('Track price · ', '') ?? null, !tabEl(t).querySelector('.pricebtn').hidden]; })()`);
      check(`written price: ${want[path][1]}`, !got[0] && got[1] === want[path][0] && got[2] === !!want[path][0], got);
    }
    await js(w1, `tabs.filter((t) => ${JSON.stringify(opened.map((x) => x[1]))}.includes(t.id)).forEach((t) => closeTab(t.id)); activate(${first}); navigate(active(), '${base}/real'); 0`); await sleep(1500); await shot(w1, 'written');
    const onPage = await pageMenu(w1, '#text'); await shot(w1, 'written-menu'); await choose('Track price');
    check('and in the page menu', onPage.includes('Track price · R$189.90'), onPage);
    const lampWas = await js(w1, '[settings.priceWatch.length, settings.priceWatch[0]?.price, settings.priceWatch[0]?.title, (settings.priceWatch[0]?.written || []).length > 0]');
    check('tracking it keeps where the price is', lampWas[0] === 1 && lampWas[1] === 189.9 && lampWas[2] === 'Lamp' && lampWas[3], lampWas);
    await js(w1, `navigate(active(), '${base}/news'); __toasts.length = 0; 0`); await sleep(1200);
    const recheck = async () => { await js(w1, 'settings.priceWatch[0].checked = 0; checkPrices(); 0'); await sleep(1500); const r = await js(w1, '[settings.priceWatch[0].price, settings.priceWatch[0].checked > 0, __toasts.filter((x) => x.startsWith("Price dropped")).length]'); return JSON.stringify(r); };
    // what each list on screen shows of the product: the open sidebar, then Settings
    const row = (sel) => js(w1, `document.querySelector('${sel}')?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
    const good = new Date(2026, 11, 3, 12).getTime(); // the last good check
    await js(w1, `settings.priceWatch[0].since = ${good}; openSidebarView('prices'); 0`); await sleep(900);
    lampGone = true; const lost = await recheck();
    check('sold out, with another product in its place: no drop', lost === '[189.9,true,0]', lost);
    const warned = await row('#sb-list [data-price]'), said = await js(w1, "$('#price-say').textContent");
    check('the open list tells since when it couldn’t check, with the last price', warned?.includes('R$189.90') && warned.includes('Couldn’t check since Dec 3, 2026'), warned);
    check('and a screen reader hears it', said === 'Lamp: Couldn’t check since Dec 3, 2026', said); await shot(w1, 'failed-sidebar');
    for (const [lang, text] of [['pt-BR', 'Não deu para conferir desde 3 de dez. de 2026'], ['es', 'No se pudo comprobar desde el 3 dic 2026']]) {
      await js(w1, `setLanguage('${lang}'); 0`); await sleep(500);
      const got = await row('#sb-list [data-price]'); await shot(w1, `failed-sidebar-${lang}`);
      const whole = await js(w1, "(() => { const el = $('#sb-list .sb-price-warn'); return el.scrollWidth <= el.clientWidth; })()");
      check(`in ${lang}, not cut`, got?.includes(text) && whole, got);
    }
    await js(w1, "setLanguage('en'); toggleSidebar(false); openSettings('geral'); 0"); await sleep(1200);
    const inSettings = await row('.st-price-row');
    await js(w1, "document.querySelector('.st-price-row').scrollIntoView({ block: 'center' }); 0"); await sleep(400); await shot(w1, 'failed-settings');
    check('and so does Settings', inSettings?.includes('R$189.90') && inSettings.includes('Couldn’t check since Dec 3, 2026'), inSettings);
    await sleep(2000); // checkPrices rests after each product
    lampGone = false; lamp = '149'; const found = await recheck();
    check('and one that does tells the drop', found === '[149.9,true,1]', found);
    const cleared = await row('.st-price-row');
    check('and takes the warning away, in Settings still open', cleared?.includes('R$149.90') && !cleared.includes('Couldn’t check'), cleared);
    const profile = require('electron').session.fromPartition('persist:kona');
    await sleep(3000); await profile.setProxy({ proxyRules: 'http://127.0.0.1:1', proxyBypassRules: '<-loopback>' }); // nothing gets out (enableNetworkEmulation doesn't reach the background check)
    const cut = await js(w1, `api.price.check('${base}/real')`);
    const offline = await recheck(), calm = await row('.st-price-row'); await profile.setProxy({ mode: 'direct' });
    check('without internet the product isn’t marked', cut?.offline && offline === '[149.9,true,1]' && calm && !calm.includes('Couldn’t check'), [cut, offline, calm]);
    await sleep(3000); robot = true; await recheck(); robot = false;
    const robotRow = await row('.st-price-row');
    await js(w1, `navigate(newTab(), '${base}/real'); 0`); await sleep(1800);
    await js(w1, "openSidebarView('prices'); 0"); await sleep(900);
    const visited = await row('#sb-list [data-price]');
    check('a robot check marks it, and a visit to the page clears it', robotRow?.includes('Couldn’t check since') && visited?.includes('R$149.90') && !visited.includes('Couldn’t check'), [robotRow, visited]);
    await js(w1, 'toggleSidebar(false); 0'); await sleep(500);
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
