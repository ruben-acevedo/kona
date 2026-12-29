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
];
