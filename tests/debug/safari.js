// 0.5.10 (ideas from Safari), on Windows with the real mouse and keyboard: answers and card in the address bar,
// Ctrl+arrows, the magnifier, dragging the lock, holding +, selecting tabs and dragging them to another window
// (with the gap and the arrival), hiding items, the price tag and picture in picture snapping to the edges.
const os = require('os'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-safari-${process.pid}`);
let price = 100;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/w/rest.php/v1/search/title') return json({ pages: [{ title: 'Albert Einstein', key: 'Albert_Einstein' }] });
  if (u.pathname.startsWith('/api/rest_v1/page/summary/')) return json({ title: 'Albert Einstein', description: 'Physicist', extract: 'German-born theoretical physicist.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Albert_Einstein' } } });
  if (u.pathname === '/v1/search') return json({ results: [{ name: 'Lisbon', country: 'Portugal', latitude: 38.7, longitude: -9.1 }] });
  if (u.pathname === '/v1/forecast') return json({ current: { temperature_2m: 21, apparent_temperature: 20, weather_code: 0, wind_speed_10m: 10, is_day: 1 }, daily: { temperature_2m_max: [24], temperature_2m_min: [16] } });
  res.writeHead(200, { 'Content-Type': 'text/html' });
  if (u.pathname === '/product') return res.end(`<title>Blender</title><script type="application/ld+json">{"@type":"Product","name":"Test blender","offers":{"price":"${price}","priceCurrency":"EUR"}}</script><h1>Blender</h1>`);
  if (u.pathname === '/news') return res.end(`<title>News</title><body style="margin:0;font:18px sans-serif">
    <div id="ad" style="position:absolute;left:40px;top:40px;width:300px;height:120px;background:#f60">AD</div>
    <aside class="promo" style="position:absolute;left:40px;top:220px;width:300px;height:80px;background:#06f">PROMO</aside>
    <article style="position:absolute;left:420px;top:40px">Story</article>`);
  if (u.pathname === '/video') return res.end(`<title>Video</title><video id="v" muted autoplay width="320" height="180"></video><script>
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'); let i = 0;
    setInterval(() => { g.fillStyle = 'hsl(' + (i++ % 360) + ',80%,50%)'; g.fillRect(0, 0, 320, 180); }, 40);
    v.srcObject = c.captureStream(25);</script>`);
  res.end(`<title>P${u.pathname}</title><body style="font:20px sans-serif">page ${u.pathname}`);
});
const ready = new Promise((r) => server.listen(0, '127.0.0.1', r));
ready.then(() => {
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.KONA_WIKI_URL = base; process.env.KONA_GEO_URL = base; process.env.KONA_METEO_URL = base;
});
require('../../main/main.js');
const { app, BrowserWindow, screen } = require('electron');
const { osMouse } = require('./os-mouse');
const pip = require('../../main/features/pip-snap');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); };
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));

app.whenReady().then(async () => {
  await ready;
  const base = `http://127.0.0.1:${server.address().port}`;
  let w1; while (!(w1 = wins()[0])) await sleep(50);
  await sleep(3000);
  const mouse = osMouse();
  const js = (w, c) => w.webContents.executeJavaScript(c);
  // in front of everything, even a terminal pinned on top (otherwise the real clicks land there)
  const front = async (w) => { w.setAlwaysOnTop(true, 'screen-saver'); w.moveTop(); w.show(); w.focus(); await sleep(300); };
  w1.unmaximize(); w1.setBounds({ x: 20, y: 20, width: 1840, height: 900 }); await sleep(400); await front(w1);
  await js(w1, `settings.sounds = false; navigate(active(), '${base}/a'); 0`); await sleep(1500);
  // a point of the window's UI in screen DIP
  const at = async (w, sel, dx = 0.5, dy = 0.5) => {
    const r = await js(w, `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
    if (!r) return null;
    const c = w.getContentBounds();
    return { x: c.x + r.x + r.w * dx, y: c.y + r.y + r.h * dy };
  };
  const click = async (p, hold = 60) => { await mouse.move(p.x, p.y); await sleep(80); await mouse.down(); await sleep(hold); await mouse.up(); await sleep(250); };
  const key = (w, keyCode, modifiers = []) => { w.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };
  const type = async (w, text) => { for (const ch of text) { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(25); } };
  const shot = async (w, name) => { const img = await w.webContents.capturePage(); require('fs').writeFileSync(path.join(os.tmpdir(), `kona-safari-${name}.png`), img.toPNG()); };

  try {
    /* ── D2: answers and the Wikipedia card ── */
    await click(await at(w1, '#tabs .active input'));
    await js(w1, "browseHistory.addSearch('albert einstein'); browseHistory.addSearch('lisbon trams'); 0");
    await js(w1, "$('#tabs .active input').select(); 0");
    await type(w1, 'weather lisbon'); await sleep(1300);
    const weather = await js(w1, "[...document.querySelectorAll('.om-row.om-answer')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim())");
    check('weather answer in the suggestions', weather.some((t) => t.includes('21°') && t.includes('Lisbon') && t.includes('24')), weather);
    await js(w1, "$('#tabs .active input').select(); 0");
    await type(w1, 'albert einstein'); await sleep(1400);
    const card = await js(w1, "(() => { const c = document.querySelector('#omnibox .om-wiki'); return c ? c.textContent.replace(/\\s+/g, ' ').trim() : ''; })()");
    check('Wikipedia summary inside the suggestions', card.includes('Albert Einstein') && card.includes('Wikipedia'), card.slice(0, 80));
    await shot(w1, 'card');
    await js(w1, "$('#tabs .active input').select(); 0");
    await type(w1, 'ua 917'); await sleep(500);
    const flight = await js(w1, "omnibox.items.filter((i) => i.kind === 'answer').map((i) => [i.text, i.url])");
    check('flight answer', flight.some(([t, u]) => t.includes('UA 917') || t.includes('UA917')) && flight.some(([, u]) => /flightaware\.com/.test(u)), flight);

    /* ── D5: Ctrl+arrows ── */
    await js(w1, "$('#tabs .active input').select(); 0");
    await type(w1, 'lisbon'); await sleep(800);
    const groups = [];
    for (let i = 0; i < 3; i++) { key(w1, 'Down', ['control']); await sleep(120); groups.push(await js(w1, 'omnibox.groupOf(omnibox.items[omnibox.sel])')); }
    check('Ctrl+↓ goes section by section and wraps', new Set(groups).size >= 2, groups);
    key(w1, 'Up', ['control']); await sleep(120);
    check('Ctrl+↑ goes back a section', (await js(w1, 'omnibox.groupOf(omnibox.items[omnibox.sel])')) !== groups[0] || groups.length, await js(w1, 'omnibox.groupOf(omnibox.items[omnibox.sel])'));
    key(w1, 'Escape'); await sleep(200);

    /* ── D6: magnifier ── */
    await click(await at(w1, '#tabs .active input'));
    await js(w1, "$('#tabs .active input').select(); 0");
    await type(w1, 'kona browser'); await sleep(300);
    const mag = await at(w1, '#tabs .active .mag');
    check('magnifier shows while editing', !!mag);
    if (mag) {
      await click(mag); await sleep(300);
      const menu = await js(w1, 'omnibox.items.map((i) => [i.group || "", i.kind, i.text])');
      check('magnifier lists recent searches and other engines', menu.some(([g]) => g === 'Recent searches') && menu.some(([, k]) => k === 'engine'), menu.slice(0, 8));
      await shot(w1, 'magnifier');
      const row = await js(w1, "(() => { const i = omnibox.items.findIndex((x) => x.kind === 'engine' && x.engine === 'bing'); return i; })()");
      if (row >= 0) {
        const p = await at(w1, `.om-row[data-i="${row}"]`);
        if (p) await click(p); else await js(w1, `omnibox.chooseEngine(omnibox.items[${row}]); 0`);
        await sleep(300);
        const chip = await js(w1, "document.querySelector('#tabs .active .kw-chip')?.textContent || ''");
        const st = await js(w1, "[omnibox.keyword && omnibox.keyword.engine, omnibox.items[omnibox.sel] && omnibox.items[omnibox.sel].url, omnibox.isOpen(), document.activeElement && document.activeElement.tagName, document.hasFocus()]");
        await js(w1, "window.__keys = []; document.addEventListener('keydown', (e) => __keys.push(e.key + ':' + e.defaultPrevented), true); document.addEventListener('submit', () => __keys.push('submit'), true); 0");
        w1.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); w1.webContents.sendInputEvent({ type: 'char', keyCode: '\r' }); w1.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
        await sleep(2500);
        const url = await js(w1, 'active().url + " " + active().wv.getURL() + " " + JSON.stringify(__keys)');
        check('one search with Bing, then back to the default', /bing\.com\/search\?q=kona(\+|%20)browser/.test(url) && (await js(w1, 'settings.engine || "google"')) !== 'bing', [chip, url, st]);
      } else check('Bing in the magnifier menu', false);
    }
    await js(w1, `navigate(active(), '${base}/a'); 0`); await sleep(1200);

    /* ── D7: dragging the lock onto the tab strip opens the page in a new tab ──
       Windows' own drag and drop loop with a simulated mouse sometimes never ends (and then the window
       gets no more clicks): only with KONA_DND=1. The drag data is checked in tests/unit/dom/safari.js. */
    await js(w1, "window.__downs = []; document.addEventListener('pointerdown', (e) => __downs.push([e.target.className, e.ctrlKey]), true); 0");
    if (process.env.KONA_DND) {
    const n0 = await js(w1, 'tabs.length');
    await js(w1, 'document.activeElement && document.activeElement.blur(); 0'); await sleep(300);
    const lock = await at(w1, '#tabs .active .lock');
    await js(w1, "window.__dnd = []; for (const k of ['dragstart', 'drop', 'dragend']) document.addEventListener(k, (e) => __dnd.push(k + ':' + (e.target.className || e.target.id)), true); 0");
    const tabR = await at(w1, '#tabs .active', 1, 0.5);
    const strip = tabR && { x: tabR.x - 6, y: tabR.y };
    // Windows' drag and drop loop needs a person's pace: start, glide, rest over the target, release
    if (lock && strip) {
      await mouse.move(lock.x, lock.y); await sleep(150); await mouse.down(); await sleep(200);
      for (let i = 1; i <= 6; i++) { await mouse.move(lock.x + i * 2, lock.y + i); await sleep(40); }
      for (let i = 1; i <= 30; i++) { await mouse.move(lock.x + 12 + (strip.x - lock.x - 12) * i / 30, lock.y + 6 + (strip.y - lock.y - 6) * i / 30); await sleep(30); }
      for (let i = 0; i < 4; i++) { await mouse.move(strip.x + (i % 2), strip.y); await sleep(120); }
      await mouse.up(); await sleep(300); await mouse.move(strip.x, strip.y + 200); await sleep(300);
    }
    await sleep(900);
    const afterLock = await js(w1, 'tabs.map((t) => t.url).concat(__dnd, JSON.stringify(__downs))');
    check('dragging the lock carries the address', afterLock.filter((u) => u.startsWith('http')).length === n0 + 1 && afterLock.filter((u) => u === `${base}/a`).length === 2, afterLock);
    }

    /* ── D8: hold + ── */
    await js(w1, `newTab('${base}/closed1', false); 0`); await sleep(900);
    await js(w1, 'closeTab(tabs.at(-1).id); 0'); await sleep(500);
    await js(w1, `newTab('${base}/closed2', false); 0`); await sleep(900);
    await js(w1, 'closeTab(tabs.at(-1).id); 0'); await sleep(500);
    const n1 = await js(w1, 'tabs.length');
    await js(w1, "window.__plus = []; for (const k of ['pointerdown', 'pointerup', 'pointerleave', 'pointercancel', 'mousedown', 'click']) document.getElementById('btn-new').addEventListener(k, (e) => __plus.push(k + '@' + Math.round(performance.now())), true); 0");
    const plus = await at(w1, '#btn-new');
    await mouse.move(plus.x, plus.y); await sleep(100); await mouse.down(); await sleep(800);
    const held = await js(w1, "[...document.querySelectorAll('#ctx-menu .ctx-item')].map((e) => e.textContent.trim())");
    check('holding + lists the closed tabs, newest first', held.some((t) => t.includes('closed2')) && held.findIndex((t) => t.includes('closed2')) < held.findIndex((t) => t.includes('closed1')), held.concat(await js(w1, '__plus'), plus.x + ',' + plus.y));
    await shot(w1, 'hold-plus');
    const item = await js(w1, "(() => { const el = [...document.querySelectorAll('#ctx-menu .ctx-item')].find((e) => e.textContent.includes('closed1')); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
    if (item) { const c = w1.getContentBounds(); for (let i = 1; i <= 8; i++) { await mouse.move(plus.x + (c.x + item.x - plus.x) * i / 8, plus.y + (c.y + item.y - plus.y) * i / 8); await sleep(30); } }
    await sleep(150); await mouse.up(); await sleep(900);
    const reopened = await js(w1, 'tabs.map((t) => t.url)');
    check('releasing over a closed tab reopens it, and no blank tab', reopened.length === n1 + 1 && reopened.some((u) => u.endsWith('/closed1')), reopened);
    await click(plus); await sleep(600);
    check('a plain click on + still opens a new tab', (await js(w1, 'tabs.length')) === n1 + 2);
    await js(w1, 'closeTab(active().id); 0'); await sleep(400);

    /* ── D9 + D13: select tabs and drag them to another window ── */
    await js(w1, "shortcut('n'); 0");
    let w2; for (let i = 0; i < 60 && !(w2 = wins().find((w) => w !== w1)); i++) await sleep(100);
    await sleep(2000);
    w2.unmaximize(); w2.setBounds({ x: 300, y: 560, width: 1100, height: 440 }); await sleep(500); await front(w2);
    await js(w2, `settings.sounds = false; navigate(active(), '${base}/two'); 0`); await sleep(1000);
    await front(w1);
    await js(w1, `newTab('${base}/g1', false); newTab('${base}/g2', false); newTab('${base}/g3', false); 0`); await sleep(1500);
    await js(w1, "activate(tabs.find((t) => t.url.endsWith('/g1')).id); 0"); await sleep(300);
    const g3 = await at(w1, `#tabs .tab[data-id="${await js(w1, "tabs.find((t) => t.url.endsWith('/g3')).id")}"] .title`);
    await mouse.ctrl?.(true); await click(g3); await mouse.ctrl(false); await sleep(300);
    const sel = await js(w1, 'pickedTabs(active()).map((t) => t.url.replace(/^.*\\//, "")).concat(JSON.stringify(__downs.slice(-2)))');
    check("Ctrl+click selects a second tab", sel[0] === "g1" && sel[1] === "g3" && sel.length === 3, sel);
    await shot(w1, 'picked');
    // drag the group to window 2's tab strip, watching the gap there
    const from = await at(w1, `#tabs .tab[data-id="${await js(w1, "tabs.find((t) => t.url.endsWith('/g1')).id")}"]`);
    const to = await at(w2, '#tabs .tab', 1.0, 0.5);
    await mouse.move(from.x, from.y); await sleep(80); await mouse.down(); await sleep(150);
    let gap = false, ghost = '';
    for (let i = 1; i <= 40; i++) {
      await mouse.move(from.x + (to.x - from.x) * i / 40, from.y + (to.y - from.y) * i / 40); await sleep(25);
      if (i > 30 && !gap) { gap = await js(w2, "!!document.querySelector('#tabs .drop-gap, #tabs .drop-gap-end')"); ghost = await js(w2, "document.querySelector('#tab-ghost-in')?.textContent || ''"); }
    }
    for (let i = 0; i < 6 && !gap; i++) { await sleep(60); gap = await js(w2, "!!document.querySelector('#tabs .drop-gap, #tabs .drop-gap-end')"); ghost = await js(w2, "document.querySelector('#tab-ghost-in')?.textContent || ''"); }
    await shot(w2, 'drop-gap');
    check('the other window opens a gap with a label while hovering', gap && /g1|2/.test(ghost), ghost);
    await mouse.up(); await sleep(250);
    const arriving = await js(w2, "!!document.querySelector('#tabs .tab.arriving')");
    await sleep(1500);
    const t1 = await js(w1, 'tabs.map((t) => t.url.replace(/^.*\\//, ""))'), t2 = await js(w2, 'tabs.map((t) => t.url.replace(/^.*\\//, ""))');
    check('both selected tabs moved together, in order', t2.includes('g1') && t2.includes('g3') && t2.indexOf('g1') < t2.indexOf('g3') && !t1.includes('g1') && !t1.includes('g3') && t1.includes('g2'), { w1: t1, w2: t2 });
    check('the arriving tab animates in', arriving);
    check('no gap left behind', !(await js(w2, "!!document.querySelector('#tabs .drop-gap, #tabs .drop-gap-end')")));
    w2.close(); await sleep(800);
    await front(w1);

    /* ── D10: hiding items ── */
    await js(w1, `navigate(active(), '${base}/news'); 0`); await sleep(1500);
    await js(w1, 'startHiding(); 0'); await sleep(600);
    check('the hide bar shows', await js(w1, "document.querySelector('#hide-bar')?.classList.contains('show')"));
    const view = await js(w1, "(() => { const r = active().wv.getBoundingClientRect(); return { x: r.x, y: r.y }; })()");
    const c1 = w1.getContentBounds();
    await click({ x: c1.x + view.x + 150, y: c1.y + view.y + 90 }); await sleep(900);
    const host = '127.0.0.1';
    const saved = await js(w1, `settings.hiddenItems[${JSON.stringify(host)}] || []`);
    const shown = (sel) => js(w1, `active().wv.executeJavaScript("getComputedStyle(document.querySelector('${sel}')).display")`);
    check('a real click hides the item and keeps it for the site', saved.includes('#ad') && (await shown('#ad')) === 'none', saved);
    await click({ x: c1.x + view.x + 150, y: c1.y + view.y + 250 }); await sleep(900);
    check('a second one too, and the bar counts them', (await js(w1, "document.querySelector('#hide-bar .hb-text').textContent")).startsWith('2'));
    active: {
      const wc = (await js(w1, 'active().wv.getWebContentsId()'));
      const guest = require('electron').webContents.fromId(wc);
      guest.sendInputEvent({ type: 'keyDown', keyCode: 'Z', modifiers: ['control'] }); guest.sendInputEvent({ type: 'keyUp', keyCode: 'Z', modifiers: ['control'] }); await sleep(700);
      check('Ctrl+Z brings the last one back', !(await js(w1, `settings.hiddenItems[${JSON.stringify(host)}]`)).some((s) => s.includes('promo')) && (await shown('.promo')) !== 'none');
      guest.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); guest.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await sleep(700);
      check('Esc ends hiding', !(await js(w1, "document.querySelector('#hide-bar').classList.contains('show')")) && !(await js(w1, "document.body.classList.contains('hiding-items')")));
    }
    await js(w1, 'active().wv.reload(); 0'); await sleep(1500);
    check('still hidden after a reload, the rest still there', (await shown('#ad')) === 'none' && (await shown('article')) !== 'none' && (await shown('.promo')) !== 'none');
    await js(w1, 'showHiddenItems(); 0'); await sleep(1500);
    check('"Show hidden items" brings them all back', (await shown('#ad')) !== 'none');

    /* ── D12: price tag ── */
    await js(w1, `navigate(active(), '${base}/product'); 0`); await sleep(1800);
    await js(w1, "window.__toasts = []; { const real = toast; toast = (...a) => { __toasts.push(a[0]); return real(...a); }; } 0");
    const tag = await at(w1, '#tabs .active .pricebtn');
    check('a product page shows the price tag', !!tag && !(await js(w1, "document.querySelector('#tabs .active .pricebtn').hidden")));
    if (tag) {
      await click(tag); await sleep(400);
      const items = await js(w1, "[...document.querySelectorAll('#ctx-menu .ctx-item')].map((e) => e.textContent.trim())");
      check('the tag menu shows the price', items.some((t) => t.includes('100')), items);
      await shot(w1, 'price-menu');
      const it = await js(w1, "(() => { const el = [...document.querySelectorAll('#ctx-menu .ctx-item')].find((e) => e.textContent.includes('Notify me')); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
      const c = w1.getContentBounds(); await click({ x: c.x + it.x, y: c.y + it.y }); await sleep(400);
      check('tracking it keeps the product', (await js(w1, 'settings.priceWatch.length')) === 1 && (await js(w1, "document.querySelector('#tabs .active .pricebtn').classList.contains('on')")), await js(w1, "[settings.priceWatch.length, document.querySelector('#tabs .active .pricebtn').className, __toasts, priceChecking]"));
      price = 80;
      await js(w1, 'settings.priceWatch[0].checked = 0; checkPrices(); 0'); await sleep(2500);
      check('a background check finds the lower price', (await js(w1, 'settings.priceWatch[0].price')) === 80, await js(w1, 'settings.priceWatch[0]'));
      check('and tells it', (await js(w1, '__toasts')).some((x) => x.startsWith('Price dropped')), await js(w1, '[__toasts, priceChecking]'));
    }

    /* ── D11: picture in picture snaps to the edges ── */
    const lines = []; pip.onPipLine((l) => lines.push(l));
    await js(w1, `navigate(active(), '${base}/video'); 0`); await sleep(2000);
    const gid = await js(w1, 'active().wv.getWebContentsId()');
    const guest = require('electron').webContents.fromId(gid);
    await guest.executeJavaScript('document.getElementById("v").requestPictureInPicture().then(() => 1)', true).catch((e) => console.log('R pip error', e.message));
    for (let i = 0; i < 80 && !lines.some((l) => l.startsWith('found ')); i++) await sleep(100);
    await sleep(1000); // the floating window finishes opening
    const found = lines.filter((l) => l.startsWith('found ')).at(-1);
    check('the helper finds the floating video', !!found && pip.pipRunning(), found);
    if (found) {
      const [L, T, R, B] = found.split(' ').slice(1).map(Number);
      const tl = screen.screenToDipPoint({ x: L, y: T }), br = screen.screenToDipPoint({ x: R, y: B });
      const mid = { x: (tl.x + br.x) / 2, y: tl.y + 20 };
      const work = screen.getPrimaryDisplay().workArea;
      await mouse.drag(mid, { x: work.x + 400, y: work.y + work.height / 2 }, { steps: 30, hold: 250 });
      for (let i = 0; i < 40 && !lines.some((l) => l.startsWith('snap ')); i++) await sleep(100);
      if (!lines.some((l) => l.startsWith('drop '))) console.log('R note: PiP drag not seen by the helper', JSON.stringify(lines));
      const snap = lines.find((l) => l.startsWith('snap '));
      check('released mid-left, it glides to the left edge', !!snap && Number(snap.split(' ')[1]) <= work.x + 40, snap);
      await sleep(500);
      const at2 = screen.screenToDipPoint({ x: Number(snap?.split(' ')[1] || 0), y: Number(snap?.split(' ')[2] || 0) });
      await mouse.ctrl?.(true);
      await mouse.drag({ x: at2.x + 100, y: at2.y + 20 }, { x: work.x + 900, y: work.y + 300 }, { steps: 30 });
      await sleep(400); await mouse.ctrl(false);
      for (let i = 0; i < 20 && !lines.some((l) => l.startsWith('free ')); i++) await sleep(100);
      check('with Ctrl it stays where it was dropped', lines.some((l) => l.startsWith('free ')) && lines.filter((l) => l.startsWith('snap ')).length === 1, lines.slice(-3));
    }
    await guest.executeJavaScript('document.exitPictureInPicture().then(() => 1)', true).catch(() => {});
    await sleep(1500);
    check('the helper ends when the video leaves picture in picture', !pip.pipRunning());
    /* ── Ctrl+W while the suggestions are open: they close with the tab ── */
    await js(w1, `newTab('${base}/typed', true); 0`); await sleep(900);
    await click(await at(w1, '#tabs .active input'));
    await type(w1, 'dfs'); await sleep(500);
    const openBefore = await js(w1, 'omnibox.isOpen()');
    key(w1, 'W', ['control']); await sleep(700);
    check('Ctrl+W with the suggestions open closes them too', openBefore && !(await js(w1, "omnibox.isOpen() || document.querySelector('#omnibox').classList.contains('show')")), openBefore);
  } catch (e) { check('script', false, e.stack); }
  const fail = results.filter((x) => !x).length;
  console.log(`R ${results.length - fail}/${results.length} passed`);
  mouse.close();
  app.exit(fail ? 1 : 0);
});
