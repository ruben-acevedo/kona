'use strict';
// 0.5.10: ideas from Safari in the address bar and the tab strip.

module.exports = [
  ['Ctrl+arrows jump between the sections of the suggestions and wrap around', () => {
    browseHistory.addSearch('book club'); browseHistory.addSearch('book fair');
    browseHistory.addVisit('https://books.test/', 'Book shop');
    const t = active(), input = $('#tabs .active input');
    input.focus(); omnibox.open(input, t);
    input.value = 'book'; omnibox.update();
    const groups = omnibox.items.map(x => omnibox.groupOf(x));
    const key = k => omnibox.key(new KeyboardEvent('keydown', { key: k, ctrlKey: true, cancelable: true }));
    const at = () => omnibox.groupOf(omnibox.items[omnibox.sel]);
    const seen = [at()];
    key('ArrowDown'); seen.push(at());
    key('ArrowDown'); seen.push(at());
    key('ArrowDown'); seen.push(at(), omnibox.sel); // last section: back to the top
    key('ArrowUp'); seen.push(at()); // on the first item: previous section wraps to the last
    key('ArrowUp'); seen.push(at());
    omnibox.close();
    return [new Set(groups).size, ...seen];
  }, [3, '', 'Google Suggestions', 'Favorites and History', '', 0, 'Favorites and History', 'Google Suggestions']],
  ['The magnifier lists recent searches and searches once with another engine', async () => {
    browseHistory.addSearch('old search');
    const t = active(), input = $('#tabs .active input');
    input.focus(); omnibox.open(input, t);
    input.value = 'cats';
    const mag = $('#tabs .active .mag');
    const tabEl = $('#tabs .active');
    tabEl.classList.remove('editing');
    const idle = getComputedStyle(mag).display === 'none'; // only while editing the address
    tabEl.classList.add('editing');
    const shown = idle && getComputedStyle(mag).display !== 'none';
    mag.click();
    const rows = omnibox.items.map(x => x.kind + ':' + x.text);
    const on = mag.classList.contains('on');
    const bing = [...omnibox.el.querySelectorAll('.om-row')].find(r => r.textContent.includes('Bing'));
    bing.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    const chip = $('#tabs .active .kw-chip')?.textContent;
    const url = omnibox.choice()?.url;
    // typing closes the menu; Escape on an open menu only closes it
    omnibox.leaveKeyword(); mag.click();
    const esc = omnibox.key(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    const closed = !omnibox.menuOpen && !mag.classList.contains('on');
    omnibox.close(); input.blur();
    return [shown, rows.includes('search:old search'), rows.includes('engine:Bing'), rows.includes('engine:Google'), on, chip, input.value === '' ? 'cleared' : 'kept', url, esc, closed];
  }, [true, true, true, false, true, 'Bing', 'kept', 'https://www.bing.com/search?q=cats', true, true]],
  ['Answers get their own section under the Enter item: weather, flights and the Wikipedia summary', async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    settings.suggestions = false;
    const t = active(), input = $('#tabs .active input');
    input.focus(); omnibox.open(input, t);
    input.value = 'weather lisboa'; omnibox.update();
    await sleep(450);
    const w = omnibox.items[1];
    const enter = omnibox.choice().kind;
    input.value = 'LA 3456'; omnibox.update();
    const f = omnibox.items.find(x => x.kind === 'answer');
    input.value = 'einstein'; omnibox.update();
    await sleep(450);
    const wiki = omnibox.items.find(x => x.wiki);
    const row = omnibox.el.querySelector('.om-wiki');
    const heads = [...omnibox.el.querySelectorAll('.om-head')].map(h => h.textContent);
    const enterStays = omnibox.choice().kind;
    // private windows (or the setting off) ask nothing
    const before = fixture.calls.filter(c => c[0] === 'smartWiki').length;
    settings.smartAnswers = false;
    input.value = 'einstein physics'; omnibox.update(); await sleep(450);
    const after = fixture.calls.filter(c => c[0] === 'smartWiki').length;
    settings.smartAnswers = true;
    omnibox.close();
    return [w.kind, w.text, w.sub, enter, f.text, f.url, wiki?.url.startsWith('https://en.wikipedia.org/'), !!row && row.textContent.includes('Albert Einstein') && row.textContent.includes('Wikipedia'), heads.includes('Kona Suggestions'), enterStays, after - before];
  }, ['answer', '22°C · Lisboa, Portugal', 'Clear sky · High 24° · Low 16°', 'search', 'Track flight LA 3456', 'https://www.flightaware.com/live/flight/LA3456', true, true, true, 'search', 0]],
  ['Closing the tab whose address is being edited (Ctrl+W) closes the suggestions too', async () => {
    const t = newTab('https://one.test/', true);
    const input = $('#tabs .active input');
    input.focus(); omnibox.open(input, t); input.value = 'dfs'; omnibox.update();
    const open = omnibox.isOpen();
    closeTab(t.id);
    return [open, omnibox.isOpen(), omnibox.input];
  }, [true, false, null]],
  ['Holding the + button lists closed tabs, and releasing on one reopens it', async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const t = newTab('https://closed.test/', false); t.title = 'Closed page';
    closeTab(t.id);
    const n = tabs.length;
    const btn = $('#btn-new'), r = btn.getBoundingClientRect();
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.x + 2, clientY: r.y + 2 }));
    await sleep(520);
    const labels = ctx.items.map(x => x === '-' ? '-' : x.label);
    const item = [...document.querySelectorAll('#ctx-menu .ctx-item')].find(el => el.textContent.includes('Closed page'));
    item.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await sleep(0); // the menu runs its item right after closing
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const reopened = tabs.length === n + 1 && active().url === 'https://closed.test/';
    const extraTab = tabs.length; // the click after the hold didn't open a new tab
    btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const empty = ctx.items.map(x => x.label);
    closeMenu();
    return [labels[0], labels.includes('Closed page'), reopened, extraTab === n + 1, empty];
  }, ['Recently closed', true, true, true, ['No recently closed tabs']]],
  ['Dragging the lock carries the page link out, internal pages carry nothing', () => {
    const t = newTab('https://share.test/page', false); t.title = 'Shared page';
    activate(t.id);
    const lock = $('#tabs .active .lock');
    const dt = new DataTransfer();
    const ev = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt });
    lock.dispatchEvent(ev);
    const got = [lock.draggable, dt.getData('text/uri-list'), dt.getData('text/plain'), dt.getData('text/html')];
    t.url = 'kona://settings';
    const dt2 = new DataTransfer();
    const ev2 = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt2 });
    lock.dispatchEvent(ev2);
    return [...got, ev2.defaultPrevented];
  }, [true, 'https://share.test/page', 'https://share.test/page', '<a href="https://share.test/page">Shared page</a>', true]],
  ['Hiding items: the bar counts picks, keeps them per site, undoes one and shows them all again', async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    settings.hiddenItems = {};
    const t = newTab('https://www.news.test/a', false); activate(t.id);
    const id = t.wv.getWebContentsId();
    const labels = () => hideMenuItems(t).map(i => i.label);
    const before = labels();
    await startHiding(t);
    const bar = $('#hide-bar');
    const first = [bar.querySelector('.hb-text').textContent, bar.querySelector('.hb-undo').hidden, document.body.classList.contains('hiding-items')];
    fixture.emit('hide:picked', { id, selectors: ['#ad', '.promo'] });
    fixture.emit('hide:picked', { id, selectors: ['#ad'] });
    const saved = [...settings.hiddenItems['news.test']];
    const text = bar.querySelector('.hb-text').textContent;
    fixture.emit('hide:undo', { id, selector: '#ad' });
    const afterUndo = [...settings.hiddenItems['news.test']];
    const applied = fixture.calls.filter(c => c[0] === 'hide.apply').at(-1).slice(2)[0];
    fixture.emit('hide:done', { id });
    await sleep(0);
    const ended = [document.body.classList.contains('hiding-items'), bar.classList.contains('show')];
    const menu = labels();
    showHiddenItems(t);
    const gone = settings.hiddenItems['news.test'];
    const internal = hideMenuItems(newTab('kona://settings', false)).length;
    return [before, ...first, saved, text, afterUndo, [...applied], ...ended, menu, gone ?? null, internal];
  }, [['Hide distracting items…'], 'Click the items you want to hide on this page', true, true, ['#ad', '.promo'], '3 items hidden · click more, or Esc to finish', ['.promo'], ['.promo'], false, false, ['Hide distracting items…', 'Show hidden items (1)'], null, 0]],
  ['Private windows hide items only on the open page', async () => {
    settings.hiddenItems = {};
    const priv = library.isPrivate; library.isPrivate = () => true;
    const t = newTab('https://quiet.test/', false); activate(t.id);
    await startHiding(t);
    fixture.emit('hide:picked', { id: t.wv.getWebContentsId(), selectors: ['#x'] });
    const kept = settings.hiddenItems['quiet.test'];
    await stopHiding(false);
    library.isPrivate = priv;
    return [kept ?? null, $('#hide-bar .hb-text').textContent];
  }, [null, '1 item hidden · click more, or Esc to finish']],
  ['A product page shows the price tag, tracking keeps it and a cheaper price is told', async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    settings.priceWatch = []; settings.priceAlerts = true;
    const t = newTab('https://shop.test/blender?utm_source=x#top', false); activate(t.id);
    await detectPrice(t);
    const b = $('#tabs .active .pricebtn');
    const shown = [b.hidden, b.classList.contains('on')];
    togglePriceWatch(t);
    const w = settings.priceWatch[0];
    const saved = [settings.priceWatch.length, w.url, w.title, w.currency, w.start, b.classList.contains('on')];
    // a background check finds it cheaper: toast + Windows notification
    w.checked = 0;
    const prim = library.primary; library.primary = true;
    const realTimeout = window.setTimeout; window.setTimeout = (fn) => realTimeout(fn, 0);
    await checkPrices();
    window.setTimeout = realTimeout; library.primary = prim;
    const notified = fixture.calls.filter(c => c[0] === 'price.notify').map(c => [c[1].title, c[1].url]);
    const after = [w.price, w.low, w.start];
    // the same price again: nothing new
    const n = fixture.calls.filter(c => c[0] === 'price.notify').length;
    priceSeen(w, 149.9, true);
    const again = fixture.calls.filter(c => c[0] === 'price.notify').length - n;
    const rows = priceSettingsRows();
    togglePriceWatch(t);
    await sleep(0);
    return [...shown, ...saved, notified, after, again, rows.includes('Fixture blender') && rows.includes('↓'), settings.priceWatch.length, b.classList.contains('on')];
  }, [false, false, 1, 'https://shop.test/blender', 'Fixture blender', 'BRL', 199.9, true, [['Price dropped', 'https://shop.test/blender']], [149.9, 149.9, 199.9], 0, true, 0, false]],
  ['A written price keeps its place, is checked there, and never drops for being read another way or in another currency', async () => {
    settings.priceWatch = []; settings.priceAlerts = true;
    const t = newTab('https://shop.test/lamp', false); activate(t.id);
    const real = [defaults['price.detect'], defaults['price.check']], prim = library.primary, realTimeout = window.setTimeout;
    const visit = async (got) => { defaults['price.detect'] = got; await detectPrice(t); return [w.price, w.written?.join()]; };
    const check = async (got) => { defaults['price.check'] = got; w.checked = 0; library.primary = true; window.setTimeout = (fn) => realTimeout(fn, 0); await checkPrices(); window.setTimeout = realTimeout; library.primary = prim; return [w.price, w.checked > 0]; };
    let w;
    try {
      defaults['price.detect'] = { price: 100, currency: 'BRL', title: 'Lamp', written: ['.a'] }; await detectPrice(t); togglePriceWatch(t); w = settings.priceWatch[0];
      const early = await check({ price: 70, currency: 'BRL', title: 'Lamp', written: ['.a'] }); // the page as it comes shows another size's price
      await check({ price: 100, currency: 'BRL', title: 'Lamp', written: ['.a'] });
      const saved = [w.price, w.written.join()];
      const published = await visit({ price: 50, currency: 'BRL', title: 'Lamp' }), dollars = await visit({ price: 20, currency: 'USD', title: 'Lamp', written: ['.a'] });
      const moved = await visit({ price: 90, currency: 'BRL', title: 'Lamp', written: ['.b'] });
      const reused = [...await visit({ price: 30, currency: 'BRL', title: 'Chair', written: ['.b'] }), w.title];
      t.loading = true; const loading = await visit({ price: 30, currency: 'BRL', title: 'Lamp', written: ['.b'] }); t.loading = false;
      const another = await check({ price: 5, currency: 'BRL', title: 'Chair', written: ['.b'] }), both = await visit({ price: 50, currency: 'BRL', title: 'Lamp', text: { price: 88, currency: 'BRL', title: 'Lamp', written: ['.b'] } });
      const lost = await check(null), foreign = await check({ price: 20, currency: 'USD', written: ['.b'] }), cheaper = await check({ price: 80, currency: 'BRL', written: ['.b'] });
      const asked = fixture.calls.filter((c) => c[0] === 'price.check').map((c) => [c[1], c[2]?.join()]).at(-1);
      delete w.written; const old = [await visit({ price: 10, currency: 'BRL', title: 'Lamp', written: ['.b'] }), await visit({ price: 70, currency: 'BRL', title: 'Lamp' })];
      return { early, reused, loading, saved, published, dollars, moved, another, both, lost, foreign, cheaper, asked, old };
    } finally { [defaults['price.detect'], defaults['price.check']] = real; settings.priceWatch = []; }
  }, { early: [100, true], reused: [90, '.b', 'Lamp'], loading: [90, '.b'], saved: [100, '.a'], published: [100, '.a'], dollars: [100, '.a'], moved: [90, '.b'], another: [90, true], both: [88, '.b'], lost: [88, true], foreign: [88, true], cheaper: [80, true], asked: ['https://shop.test/lamp', '.b'], old: [[80, null], [70, null]] }],
  ['A price that couldn’t be checked is told in both lists since the last good check, until one works; being offline is no failure', async () => {
    const DAY = 864e5, url = 'https://shop.test/kettle', now = Date.now(), good = now - 3 * DAY;
    const real = [defaults['price.detect'], defaults['price.check']], prim = library.primary, realTimeout = window.setTimeout;
    const w = { url, title: 'Kettle', currency: 'BRL', start: 100, price: 100, low: 100, since: good, checked: good };
    settings.priceWatch = [w]; settings.priceAlerts = true; openSidebarView('prices');
    const date = (t) => new Date(t).toLocaleDateString('en', { dateStyle: 'medium' });
    const say = () => $('#price-say').textContent;
    const lists = () => { renderSub(); const box = document.createElement('div'); box.innerHTML = priceSettingsRows(); return [$('#sb-list [data-price]'), $('.st-price-row', box)].map((r) => [r.textContent.includes('R$100.00'), r.textContent.match(/Couldn’t check since (\w+ \d+, \d+)/)?.[1] ?? null]); };
    const check = async (got) => { defaults['price.check'] = got; w.checked = Math.min(w.checked, now - DAY); library.primary = true; window.setTimeout = (fn) => realTimeout(fn, 0); await checkPrices(); window.setTimeout = realTimeout; library.primary = prim; return lists(); };
    const told = () => fixture.calls.filter((c) => c[0] === 'price.notify').length;
    try {
      const n = told(), fresh = lists(), offline = await check({ offline: true }), quiet = say();
      const first = await check(null), heard = say() === `Kettle: Couldn’t check since ${date(good)}`, waits = Date.now() - w.checked < 6e4, asked = fixture.calls.length;
      await checkPrices(); const early = fixture.calls.length - asked;
      const second = await check(null), still = await check({ offline: true });
      const back = await check({ price: 100, currency: 'BRL' });
      await check(null); const again = lists()[0][1] === date(now - DAY);
      defaults['price.detect'] = { price: 100, currency: 'BRL', title: 'Kettle' };
      const t = newTab(url, false); activate(t.id); await detectPrice(t); const visited = lists();
      const since = [[true, date(good)], [true, date(good)]], same = (x) => JSON.stringify(x) === JSON.stringify(since);
      return { fresh, offline, quiet, first: same(first), heard, waits, early, second: same(second), still: same(still), back, again, visited, told: told() - n };
    } finally { [defaults['price.detect'], defaults['price.check']] = real; settings.priceWatch = []; closeSidebarView(); toggleSidebar(false); }
  }, { fresh: [[true, null], [true, null]], offline: [[true, null], [true, null]], quiet: '', first: true, heard: true, waits: true, early: 0, second: true, still: true, back: [[true, null], [true, null]], again: true, visited: [[true, null], [true, null]], told: 0 }],
  ['A check under way minds what happened meanwhile: a visit, a product removed, settings saved in another window, which also tells its failures', async () => {
    const url = 'https://shop.test/kettle', other = 'https://shop.test/pan', old = Date.now() - 3 * 864e5;
    const real = defaults['price.check'], prim = library.primary, realTimeout = window.setTimeout;
    const item = (url, more) => ({ url, title: 'Kettle', currency: 'BRL', start: 100, price: 100, low: 100, since: old, checked: old, ...more });
    const during = async (list, act) => { // act() runs while the first check waits for the store, which then fails
      settings.priceWatch = list; saveSettings();
      let fail; defaults['price.check'] = new Promise((r) => { fail = r; });
      library.primary = true; window.setTimeout = (fn) => realTimeout(fn, 0);
      const done = checkPrices(); act(); fail(null); await done;
      window.setTimeout = realTimeout; library.primary = prim;
      return settings.priceWatch.map((w) => [w.price, !!w.failed]);
    };
    const save = (change) => { const s = JSON.parse(localStorage.getItem(profileKey('settings'))); change(s); localStorage.setItem(profileKey('settings'), JSON.stringify(s)); library.changed('settings'); };
    try {
      const visited = await during([item(url)], () => priceSeen(settings.priceWatch[0], 95, false));
      const saved = await during([item(url), item(other)], () => save((s) => { s.sounds = false; }));
      const removed = await during([item(url), item(other)], () => { settings.priceWatch = settings.priceWatch.slice(1); });
      settings.priceWatch = [item(url)]; saveSettings(); openSidebarView('prices'); $('#price-say').textContent = '';
      save((s) => { Object.assign(s.priceWatch[0], { failed: true, goodAt: new Date(2026, 11, 3, 12).getTime() }); });
      return { visited, saved, removed, heard: $('#price-say').textContent };
    } finally { defaults['price.check'] = real; settings.priceWatch = []; saveSettings(); closeSidebarView(); toggleSidebar(false); }
  }, { visited: [[95, false]], saved: [[100, true], [100, true]], removed: [[100, true]], heard: 'Kettle: Couldn’t check since Dec 3, 2026' }],
  ['What is typed in a field of Settings, and the focus, outlast the checks and what other windows save', async () => {
    const real = defaults['price.check'], prim = library.primary, realTimeout = window.setTimeout, old = Date.now() - 3 * 864e5;
    const item = (n) => ({ url: `https://shop.test/${n}`, title: `Kettle ${n}`, currency: 'BRL', start: 100, price: 100, low: 100, since: old, checked: old });
    const settle = () => new Promise((r) => realTimeout(r, 100));
    const check = async (got) => { defaults['price.check'] = got; settings.priceWatch.forEach((w) => { w.checked = old; }); library.primary = true; window.setTimeout = (fn) => realTimeout(fn, 0); await checkPrices(); window.setTimeout = realTimeout; library.primary = prim; await settle(); };
    const save = async (change) => { const s = JSON.parse(localStorage.getItem(profileKey('settings'))); change(s); localStorage.setItem(profileKey('settings'), JSON.stringify(s)); library.changed('settings'); await settle(); };
    const now = () => [$('#keep-host').value, $('#keep-host').selectionStart, document.activeElement.id, $$('.st-price-row').map((r) => r.textContent.includes('Couldn’t check since'))];
    try {
      settings.priceWatch = [item(1), item(2)]; settings.priceAlerts = true; settings.keepActive = [];
      settings.siteRules = Object.fromEntries('abcdef'.split('').map((c) => [`${c}.test`, { js: 'block' }])); saveSettings();
      openSettings('geral'); await settle();
      $('#st-rules-q').value = 'b.test';
      const field = $('#keep-host'); field.focus(); field.value = 'web.whats'; field.setSelectionRange(3, 3);
      await check(null); const failed = now();
      await check({ price: 100, currency: 'BRL' }); const good = now();
      await save((s) => { s.priceWatch[1].failed = true; s.priceWatch[1].goodAt = old; }); const synced = now();
      const found = $$('[data-rule-row]').filter((r) => !r.hidden).map((r) => r.dataset.ruleRow);
      $('#keep-host').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await settle();
      return { failed, good, synced, found, added: [settings.keepActive, $('#keep-host').value] };
    } finally { defaults['price.check'] = real; settings.priceWatch = []; settings.siteRules = {}; settings.keepActive = []; saveSettings(); settingsPage.refresh(); }
  }, { failed: ['web.whats', 3, 'keep-host', [true, true]], good: ['web.whats', 3, 'keep-host', [false, false]], synced: ['web.whats', 3, 'keep-host', [false, true]], found: ['b.test'], added: [['web.whats'], ''] }],
  ['The page menu tracks the price already read, anywhere but in fields, and never the price of a page that is gone', async () => {
    settings.priceWatch = []; settings.priceAlerts = true;
    const t = newTab('https://shop.test/blender?utm_source=x', false); activate(t.id);
    const twin = newTab('https://shop.test/blender', false); await detectPrice(twin); activate(t.id);
    const id = t.wv.getWebContentsId(), label = 'Track price · R$199.90';
    const find = (params = {}) => { closeMenu(); fixture.emit('ctx:page', { id, params: { x: 5, y: 6, selectionText: '', pageURL: t.url, ...params } }); return ctx.items.findIndex((i) => i.label === label); };
    const has = (params) => find(params) >= 0;
    const row = () => { const el = $(`#ctx-i${find()}`); return [el.getAttribute('role'), el.getAttribute('aria-checked')]; };
    const go = (type, url) => { t.wv.getURL = () => url; t.wv.dispatchEvent(Object.assign(new Event(type), { url, isMainFrame: true })); };
    const unread = has(); await detectPrice(t);
    const asked = fixture.calls.filter((c) => c[0] === 'price.detect').length;
    const places = [has(), has({ mediaType: 'image', srcURL: t.url }), has({ selectionText: 'a long text' }), has({ linkURL: t.url }), has({ isEditable: true })];
    const before = row(); runItem(find()); await Promise.resolve();
    const on = [settings.priceWatch.length, tabEl(t).querySelector('.pricebtn').classList.contains('on'), tabEl(twin).querySelector('.pricebtn').classList.contains('on'), $('#toast').textContent.includes('notified')];
    const after = row(); runItem(find()); await Promise.resolve();
    const off = [settings.priceWatch.length, tabEl(t).querySelector('.pricebtn').classList.contains('on')];
    const waited = fixture.calls.filter((c) => c[0] === 'price.detect').length - asked;
    settings.priceAlerts = false; const alertsOff = has(); settings.priceAlerts = true;
    go('did-navigate-in-page', 'https://shop.test/blender?color=red#top'); const moved = [has(), tabEl(t).querySelector('.pricebtn').hidden]; const reads = fixture.calls.filter((c) => c[0] === 'price.detect').length;
    const reading = detectPrice(t); await new Promise((r) => setTimeout(r, 100)); const early = fixture.calls.filter((c) => c[0] === 'price.detect').length - reads; await reading; const color = has();
    const late = find(); go('did-navigate', 'https://shop.test/other'); runItem(late); await Promise.resolve();
    const gone = [settings.priceWatch.length, has(), tabEl(t).querySelector('.pricebtn').hidden];
    await detectPrice(t); const again = has(); go('did-navigate-in-page', 'https://shop.test/other?utm_source=y#top'); const same = has();
    closeMenu(); closeTab(twin.id);
    return { unread, places, before, on, after, off, waited, alertsOff, moved, early, color, gone, again, same };
  }, { unread: false, places: [true, true, true, true, false], before: ['menuitemcheckbox', 'false'], on: [1, true, true, true], after: ['menuitemcheckbox', 'true'], off: [0, false], waited: 0, alertsOff: false, moved: [false, true], early: 0, color: true, gone: [0, false, true], again: true, same: true }],
  ['A price read is never taken for another page’s: an address still loading, a download, a store slow to change its data', async () => {
    settings.priceWatch = []; settings.priceAlerts = true;
    const t = newTab('https://shop.test/a', false); activate(t.id);
    const real = defaults['price.detect'], A = { price: 199.9, currency: 'BRL', title: 'A' }, B = { price: 450, currency: 'BRL', title: 'B' };
    const give = (data) => { defaults['price.detect'] = data; };
    const go = (url) => { t.wv.getURL = () => url; t.wv.dispatchEvent(Object.assign(new Event('did-navigate-in-page'), { url, isMainFrame: true })); };
    const offered = () => priceMenuItems(t).map((i) => i.label), seen = () => settings.priceWatch[0].price;
    const track = (url, title) => { settings.priceWatch = [{ url, title, currency: 'BRL', start: 500, price: 500, low: 500, since: 0, checked: 0 }]; };
    try {
      give(A); await detectPrice(t); const first = offered();
      navigate(t, 'https://slow.test/file'); const loading = [offered(), tabEl(t).querySelector('.pricebtn').hidden];
      t.wv.getURL = () => 'https://shop.test/a'; await detectPrice(t); const download = offered(); // the address became a download: the old page stayed
      fixture.emit('safe:blocked', { wcId: t.wv.getWebContentsId(), url: 'https://bad.test/', threat: 'phishing' }); $('#safe-back').click(); await new Promise((r) => setTimeout(r, 50)); const safe = offered();
      track('https://shop.test/b', 'B'); go('https://shop.test/b'); give({ ...A, kept: true, other: true }); setTimeout(give, 1400, B);
      await detectPrice(t); const slow = [offered(), seen()];
      track('https://shop.test/c', 'C'); go('https://shop.test/c'); give({ ...B, kept: true, other: true }); await detectPrice(t); const never = [offered(), seen()];
      track('https://shop.test/c?size=2', 'C'); go('https://shop.test/c?size=2'); give({ ...B, kept: true, other: false }); await detectPrice(t); const size = [offered(), seen()];
      track('https://shop.test/d', 'D'); go('https://shop.test/d'); give(A); await detectPrice(t); const unnamed = seen();
      go('https://shop.test/e'); const early = detectPrice(t); await new Promise((r) => setTimeout(r, 50)); go('https://shop.test/a'); go('https://shop.test/e'); await early; const back = offered();
      const keys = ['reference=1', 'tagged=1', 'ref=1', 'ref_=1', 'ref_src=1', 'refRID=1', 'tag=x', 'psc=1', 'th=1', 'utm_source=x'].map((q) => new URL(priceKey(`https://shop.test/p?${q}`)).search).join();
      return { first, loading, download, safe, slow, never, size, unnamed, back, keys };
    } finally { give(real); settings.priceWatch = []; }
  }, { first: ['Track price · R$199.90'], loading: [[], true], download: [], safe: ['Track price · R$199.90'], slow: [['Track price · R$450.00'], 450], never: [[], 500], size: [['Track price · R$450.00'], 500], unnamed: 500, back: [], keys: '?reference=1,?tagged=1,,,,,,,,' }],
  ['No price tag on internal pages, in private windows or with the alerts off', async () => {
    const t = newTab('https://shop.test/x', false); activate(t.id);
    const b = () => $('#tabs .active .pricebtn').hidden;
    settings.priceAlerts = false; await detectPrice(t); const off = b();
    settings.priceAlerts = true;
    const priv = library.isPrivate; library.isPrivate = () => true; await detectPrice(t); const p = b(); library.isPrivate = priv;
    t.url = 'kona://settings'; await detectPrice(t); const internal = b();
    return [off, p, internal];
  }, [true, true, true]],
  ['A press on an inactive tab keeps the current one, the click opens it, and a Kona tab link never replaces a tab', () => {
    const a = newTab('https://a.drag.test/', false), b = newTab('https://b.drag.test/', false);
    activate(a.id);
    tabEl(b).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    const pressed = activeId === a.id;
    tabEl(b).dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    const clicked = activeId === b.id;
    const n = tabs.length;
    const drop = (own) => {
      const dataTransfer = new DataTransfer(); dataTransfer.setData('text/uri-list', 'https://dropped.test/');
      if (own) dataTransfer.setData('application/x-kona-tab', '1');
      const r = tabEl(b).getBoundingClientRect();
      for (const type of ['dragover', 'drop']) $('#toolbar').dispatchEvent(new DragEvent(type, { dataTransfer, clientX: r.left + r.width / 2, bubbles: true, cancelable: true }));
    };
    drop(true);
    const own = [tabs.length - n, b.url];
    return [pressed, clicked, ...own];
  }, [true, true, 1, 'https://b.drag.test/']],
  ['Ctrl and Shift+click pick tabs, Escape clears them and Ctrl+W closes the group', async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const ts = ['a', 'b', 'c', 'd'].map(x => newTab(`https://${x}.pick.test/`, false));
    activate(ts[0].id);
    const el = t => tabEl(t);
    const click = (t, o) => { el(t).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, ...o })); el(t).dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, ...o })); };
    click(ts[2], { ctrlKey: true });
    const ctrl = pickedTabs(active()).map(t => t.url);
    clearPicked();
    click(ts[3], { shiftKey: true });
    const range = pickedTabs(active()).map(t => t.url);
    const marked = ts.map(t => el(t).classList.contains('picked'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const cleared = picked.size;
    click(ts[1], { ctrlKey: true });
    const n = tabs.length;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', ctrlKey: true, bubbles: true }));
    await sleep(0);
    return [ctrl, range, marked, cleared, n - tabs.length, tabs.includes(ts[2]), tabs.includes(ts[3])];
  }, [['https://a.pick.test/', 'https://c.pick.test/'], ['https://a.pick.test/', 'https://b.pick.test/', 'https://c.pick.test/', 'https://d.pick.test/'], [true, true, true, true], 0, 2, true, true]],
  ['A tab dragged over this window opens a gap with a label, and an arriving tab animates in', () => {
    const r = $('#tabs').getBoundingClientRect();
    fixture.emit('tab:drag-over', { x: r.left + 5, y: r.top + 5, title: 'Incoming', url: 'https://in.test/', count: 2 });
    const ghost = $('#tab-ghost-in');
    const during = [!!$('#tabs .drop-gap, #tabs .drop-gap-end'), ghost?.textContent.includes('Incoming'), ghost?.textContent.includes('2')];
    fixture.emit('tab:drag-over', null);
    const after = [!!$('#tabs .drop-gap, #tabs .drop-gap-end'), !$('#tab-ghost-in') || $('#tab-ghost-in').hidden || !$('#tab-ghost-in').classList.contains('show')];
    const t = newTab('https://arrive.test/', false);
    const raf = window.requestAnimationFrame; window.requestAnimationFrame = fn => fn(); // headless views don't paint
    tabArrived(t);
    window.requestAnimationFrame = raf;
    return [...during, ...after, tabEl(t).classList.contains('arriving')];
  }, [true, true, true, false, true, true]],
  ['The price written on a product page is found by its place and size, in any store', () => {
    document.body.style.width = '1000px'; // the view has no size
    const read = (body, { title = 'Lamp', lang = '' } = {}) => {
      document.documentElement.lang = lang; document.title = title;
      document.body.innerHTML = body; const r = __konaWrittenPrice(document); return r && r.prices.map((p) => p.replace(/\s/g, ' ')).join(' | ');
    };
    const page = (price, more = '') => `<h1>Lamp</h1><div class="buy">${price}<button>Add to cart</button></div>${more}`;
    const big = (t) => `<div class="price" style="font-size:28px">${t}</div>`, small = (t) => `<div style="font-size:14px">${t}</div>`;
    const card = (t) => `<li><a href="/other"><img style="width:100px;height:100px"><h3>Other lamp</h3></a>${big(t)}<button>Add to cart</button></li>`;
    return {
      money: ['R$ 189,90', 'R$1.299,90', '$44.99', 'US$ 1,299.00', '49,90 €', '€ 49.90', 'EUR 49,90', '£ 20', '49€99', 'S$ 20'].map((p) => read(page(big(p)))),
      split: [read(page(big('<span>R$</span><span>599<i>,</i></span><span>01</span>'))), read(page(big('R$ 189<sup style="font-size:12px">90</sup>'))), read(page(big('<b>R$ 1.189</b><sup>90</sup>'))), read(page(big('<b>49</b><sup>99</sup> €')))],
      reader: read(page(big('<span style="position:absolute;width:1px;height:1px;overflow:hidden">$1.00</span><span aria-hidden="true">$44.99</span>'))),
      struck: [read(page(big('<s>R$ 300,00</s>') + big('R$ 200,00'))), read(page(big('<span style="text-decoration:line-through">R$ 300,00</span>') + big('R$ 200,00'))), read(page(big('De: R$ 300,00') + big('Por: R$ 200,00')))],
      payments: [read(page(big('10x de R$ 20,00') + big('R$ 200,00'))), read(page(big('$20.00/month') + big('$200.00'))), read(page(big('R$ 200,00') + small('ou 10x de R$ 20,00 sem juros')))],
      unit: [read(page(big('R$ 200,00') + big('R$ 2,00 / 100 g'))), read(page(big('$200.00') + big('($0.47 / Ounce)')))],
      extras: [read(page(big('$200.00') + big('Shipping: $12.00'))), read(page(big('R$ 200,00') + big('Garantia estendida R$ 49,00'))), read(page(big('$200.00') + big('Save $40.00'))), read(page(big('$200.00') + big('Free shipping over $35')))],
      related: read(page(big('$200.00'), `<ul>${card('$10.00')}${card('$20.00')}</ul>`)),
      doubt: [read(page(big('$200.00') + big('$210.00'))), read(page(big('$20.00 - $40.00'))), read(page(big('$200.00') + big('$200')))],
      print: read(page(big('10x de $20.00') + '<div style="font-size:11px">$649.00</div>')),
      noButton: read(`<h1>Lamp</h1>${big('$200.00')}`),
      noPrice: read(page('')), unnamed: read('<h1>Lamp</h1><div style="font-size:28px">$20</div><button>Add to cart</button>'),
      soldOut: read(`<h1>Lamp</h1>${big('$200.00')}<button style="display:none">Add to cart</button>`),
      buttons: ['Comprar', 'Comprar agora', 'Adicionar ao carrinho', 'Colocar na sacola', 'Buy now', 'Add to bag', 'Añadir al carrito', 'Agregar al carro', 'In den Warenkorb', 'Ajouter au panier', 'Aggiungi al carrello', 'Buy again', 'Comprar por categoria', 'Buying guide', 'Subscribe'].map((b) => !!read(`<h1>Lamp</h1>${big('€ 20')}<button>${b}</button>`)),
      field: read(`<h1>Lamp</h1>${big('$20')}<input type="submit" value="Add to Cart">`),
      list: [read(`<h1>Lamps</h1><ul>${card('$10.00')}${card('$20.00')}</ul>`), read(`<h1>Results for lamp</h1><ul>${card('$10.00')}</ul>`), read(`<ul>${card('$10.00')}</ul>`)],
      news: [read('<h1>The best lamp</h1><p>We found a lamp for $80 that lights a whole room and lasts for many years of use, day and night.</p><button>Buy now</button>'), read(`<h1>The best lamp</h1>${big('$80')}<a href="https://store.example/lamp">Buy now</a>`), read(`<meta property="og:type" content="article">${page(big('$80'))}`)],
      dollar: [read(page(big('$20')), { lang: 'en-US' }), read(page(big('$20')), { lang: 'en-CA' }), read(page(big('US$20')), { lang: 'en-CA' })],
      cents: [read(page(big('<span>R$ 200</span><span>15</span><span>% OFF</span>'))), read(page(big('<span>R$ 200</span> <span>45 </span><span>avaliações</span>'))), read(page('<div style="font-size:28px" class="p">R$ 1.200</div><div>12</div><div>vezes</div>')), read(page(big('49,90 € 12 Stück'))), read(page(big('<span>R$ 200</span><span id="off"></span>'))), (() => { document.body.innerHTML = page(big('$20<b id="off"></b>')); document.querySelector('#off').append('15', '% off'); return __konaWrittenPrice(document)?.prices.join(); })()],
      mixed: [read(page(big('R$ 1.299,00 ou 10x de R$ 129,90'))), read(page(big('Was $30.00 Now $20.00'))), read(page(big('$20.00 frete grátis')))],
      notIt: ['$20 biweekly', '$20 a week', 'Garantia estendida 12 meses R$ 49,00', 'Applecare+ $29.00', 'Era R$ 300,00', 'Regular $30', 'Orig. $30', 'Prix conseillé 50 €', 'R$ 2,00 a unidade', '$2.00 an ounce', 'Você economiza R$ 40,00', 'Spend $50 more for a gift', 'Total $80', '<button>Cart $55.00</button>', 'CAD $20.00', '$20.00 AUD'].map((t) => read(page(big(t)))),
      drawn: read(`<style>.old{position:relative;display:inline-block}.old::after{content:"";position:absolute;left:0;top:50%;width:100%;height:1px;background:red}</style>${page(big('<span class="old">$30.00</span>') + big('$20.00'))}`),
      labels: ['Quero comprar', 'Comprar produto', 'Comprar por R$ 20,00', 'Buy Now $20', 'Pre-order now', 'Inserisci nel carrello'].map((b) => !!read(`<h1>Lamp</h1>${big('€ 20')}<button>${b}</button>`)),
      bar: read(`<h1>Lamp</h1>${big('$20')}<div style="height:3000px"></div><div style="position:fixed;top:2500px"><button>Buy now</button></div>`),
      cards: read(['Red', 'Blue'].map((n) => `<div><h3>${n} lamp</h3>${big('$20')}<button>Add to cart</button></div>`).join('')),
      review: read(`<script type="application/ld+json">{"@type":"NewsArticle"}</script>${page(big('$80'))}`),
      wholes: ['<sup>$</sup>1,299<sup>00</sup>', '<span>$1,299</span><span>99</span>', '$1,299<sup>.99</sup>', '19<sup>€99</sup>', '1 299<span>€99</span>', '<span>19</span><span>€<sup>99</sup></span>', '<span>20 €</span><span>15 Stück</span>'].map((p) => read(page(big(p)))),
      times: [read(page(big('R$ 10,00 em 12x') + '<div style="font-size:18px">R$ 120,00</div>')), read(page(big('R$ 1.200,00 em 12x sem juros')))],
      feet: (() => { document.body.innerHTML = `<h1 style="font-size:32px">7.5 Ft Tree</h1><div>${big('$199.00')}<button>Add to cart</button></div>`; return __konaWrittenPrice(document)?.prices.join(); })(),
      names: ['Slim Jeans Regular', 'Levi’s 501 Original', 'Total War', 'Sun Protection Cream', 'Binoculars 10x'].map((n) => { document.title = n; document.body.innerHTML = `<div><h1>${n}</h1>${big('$20.00')}${small('Gift box $15.00')}<button>Add to cart</button></div>`; return __konaWrittenPrice(document)?.prices.join(); }),
      around: [read(page('<div>20% OFF</div>' + big('$80.00'))), read(page('<span>20% OFF</span>' + '<span style="font-size:28px">$80.00</span>')), read(page('<div>2 year warranty</div>' + big('$80.00'))), read(page('<div>Free shipping</div>' + big('$80.00'))), read(page('<div>Entrega amanhã</div>' + big('R$ 80,00'))), read(page(big('R$ 80,00') + '<div>Por favor, escolha o tamanho</div>')), read(page(big('$80.00') + '<div>Each lamp is handmade</div>')), read(page(big('$2.00') + '<div>per ounce</div>'))],
      smaller: [read(page('<div>Price before</div>' + big('$80.00') + '<div style="font-size:18px">Gift box $15.00</div>')), read(page(big('£200.00') + '<div style="font-size:18px">$250.00</div>')), read(page(big('CHF 200.00') + '<div style="font-size:18px">€210.00</div>')), read(page(big('$200.00') + '<div style="font-size:14px">£150.00</div>'))],
      counts: [read(page(big('<span>$20</span><svg width="9" height="9"></svg><span>24</span>'))), read(page(big('R$ 89 500 ml'))), read(page(big('$12 200 reviews'))), read(page(big('1 299,90 €'))), read(page(big('€12 200 reviews')))],
      pesos: [read(page(big('$ 1.299.900'))), read(page(big('$ 199.900'))), read(page(big('$20')), { lang: 'es' }), read(page(big('$20')), { lang: 'en_CA' }), read(page(big('$20')), { lang: 'es-US' })],
      colors: read(page(`${big('$20')}${['red', 'blue'].map((c) => `<a href="/${c}"><img style="width:100px;height:100px"></a>`).join('')}`)),
      cell: read(`<table><tr><td><h1>Lamp</h1><p>${'A long description of the lamp. '.repeat(5)}</p>${big('$20')}<button>Add 1 to cart</button></td></tr></table>`),
      titles: (() => { // more than one heading
        document.documentElement.lang = ''; document.title = 'Red lamp | Store'; document.body.innerHTML = `<h1>Follow the maker</h1>${page(big('$20')).replace('>Lamp<', '>Red lamp<')}`; return __konaWrittenPrice(document).title; })(),
    };
  }, {
    money: ['R$ 189,90', 'R$1.299,90', '$44.99', 'US$ 1,299.00', '49,90 €', '€ 49.90', 'EUR 49,90', null, '49,99€', null],
    split: ['R$ 599,01', 'R$ 189,90', 'R$ 1.189,90', '49,99€'], reader: '$44.99', struck: ['R$ 200,00', 'R$ 200,00', 'R$ 200,00'], payments: ['R$ 200,00', '$200.00', 'R$ 200,00'],
    unit: ['R$ 200,00', '$200.00'], extras: ['$200.00', 'R$ 200,00', '$200.00', '$200.00'], related: '$200.00', doubt: ['$200.00 | $210.00', '$20.00 | $40.00', '$200.00 | $200'], print: null,
    noButton: null, noPrice: null, unnamed: null, soldOut: null, buttons: [true, true, true, true, true, true, true, true, true, true, true, false, false, false, false], field: '$20',
    list: [null, null, null], news: [null, null, null], dollar: ['$20', null, 'US$20'],
    cents: [null, null, null, null, 'R$ 200', '$20'], mixed: ['R$ 1.299,00', '$20.00', '$20.00'], notIt: Array(16).fill(null), drawn: '$20.00', labels: Array(6).fill(true), bar: '$20', cards: null, review: null, titles: 'Red lamp',
    wholes: ['$ 1,299.00', '$1,299.99', '$1,299.99', '19,99€', '1 299,99€', '19,99€', '20 €'], times: ['R$ 120,00', 'R$ 1.200,00'], feet: '$199.00',
    names: Array(5).fill('$20.00'), around: ['$80.00', '$80.00', '$80.00', '$80.00', 'R$ 80,00', 'R$ 80,00', '$80.00', null], smaller: [null, null, null, '$200.00'],
    counts: ['$20', 'R$ 89', '$12', '1 299,90 €', null], pesos: [null, null, null, null, '$20'], colors: '$20', cell: '$20',
  }, 'written-price-page.js'],
  ['A fetched page is read in the place where the open page had the price', () => {
    document.body.style.width = '1000px';
    const price = (t, c = 'now') => `<span class="amount ${c}">${t}</span>`;
    const html = (box, button = '<button>Add to cart</button>') => `<h1>Lamp</h1><div id="buy" class="box">${box}${button}</div><div class="more"><span class="amount">$5.00</span></div>`;
    document.body.innerHTML = `<style>.now{font-size:28px}</style>${html(price('$50.00'))}`;
    const { path } = __konaWrittenPrice(document);
    const read = (body) => __konaWrittenPrice(new DOMParser().parseFromString(body, 'text/html'), path, 'https://fixture.test/lamp')?.prices.join(' | ') ?? null;
    // other prices in that same place: the one it was, while they are as many
    const extra = '<span class="amount now" style="font-size:14px">$10.00 gift box</span>'; document.body.innerHTML = `<style>.now{font-size:28px}</style>${html(price('$50.00') + extra)}`;
    const shared = __konaWrittenPrice(document).path, readShared = (body) => __konaWrittenPrice(new DOMParser().parseFromString(body, 'text/html'), shared, 'https://fixture.test/lamp')?.prices.join(' | ') ?? null;
    const card = (p) => `<div class="card"><a href="/other"><img><h3>Other</h3></a><div id="buy" class="box">${price(p)}<button>Add to cart</button></div></div>`;
    const hostile = [`<div>${'$<br>'.repeat(16000)}</div>`, `<div>${'<b>$5.00</b><br>'.repeat(400)}${'x<br>'.repeat(40000)}</div>`].map((more) => { const at = performance.now(); try { read(html(price('$50.00')) + more); } catch { /* out of time */ } return performance.now() - at < 2000; });
    const hidden = (name) => __konaWrittenPrice(new DOMParser().parseFromString(`<title>Lamp | Store</title><h1 class="sr">Store</h1>${html(price('$40.00'))}`, 'text/html'), path, 'https://fixture.test/lamp', name)?.title;
    const brand = (p) => `<h1>Lamp</h1><div class="buy2"><a href="/brand"><img style="width:60px;height:30px"></a>${price(p)}<button>Add to cart</button></div>`;
    document.body.innerHTML = `<style>.now{font-size:28px}</style>${brand('$50.00')}`; const branded = __konaWrittenPrice(document).path;
    return {
      brand: [branded.includes('linked'), __konaWrittenPrice(new DOMParser().parseFromString(brand('$40.00'), 'text/html'), branded, 'https://fixture.test/lamp')?.prices.join()],
      soldOut: [read(`<h1>Lamp</h1><div>Sold out</div>${card('$10.00')}`), readShared(`<h1>Lamp</h1><div>Sold out</div>${card('$10.00')}${card('$12.00')}`)], hostile, hidden: [hidden('Lamp'), hidden('Lamp | Store')],
      swatches: read(html(`${price('$50.00')}<a href="/red"><img></a><a href="/blue"><img></a>`)),
      oldBox: read(html(`<div class="price-old">${price('$50.00')}</div>${price('$40.00')}`)), onSale: read(html(price('$50.00') + price('$40.00', 'now sale'))),
      shared: [readShared(html(price('$45.00') + extra)), readShared(html(extra))],
      sale: read(html(price('$50.00', 'now was') + price('$40.00'))), item: read('<h1>Lamp</h1><ul id="buy" class="box"><li><a href="/other"><img></a><span class="amount now">$9.00</span><button>Add to cart</button></li></ul>'),
      same: read(html(price('$50.00'))), cheaper: read(html(`<em>-20%</em>${price('$50.00', 'was')}${price('$40.00')}`)), old: read(html(price('$50.00', 'was'))),
      gone: read(html('Currently unavailable', '')), other: read(html('<p class="ship">Shipping $5.00</p>')), redone: read(`<h1>Lamp</h1><section class="new"><b>$3.00</b><button>Add to cart</button></section>`),
      doubt: read(html(price('$50.00') + price('$45.00'))), robot: read('<h1>Are you a robot?</h1>'), link: read(html(price('$50.00'), '<a href="https://www.fixture.test/cart">Add to cart</a>')),
    };
  }, { brand: [true, '$40.00'], soldOut: [null, null], hostile: [true, true], hidden: ['Lamp', 'Lamp | Store'], swatches: '$50.00', oldBox: '$40.00', onSale: '$50.00 | $40.00', shared: ['$45.00', null], sale: '$40.00', item: null, same: '$50.00', cheaper: '$40.00', old: null, gone: null, other: null, redone: null, doubt: '$50.00 | $45.00', robot: null, link: '$50.00' }, 'written-price-page.js'],
];
