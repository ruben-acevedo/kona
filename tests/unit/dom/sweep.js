'use strict';
// Sweeps drive controls in bulk. Each one asserts the app stays usable and raises no uncaught error.
module.exports = [
  ['Keyboard shortcuts act on the active tab without raising errors', async () => {
    const errors = [];
    addEventListener('error', e => errors.push(String(e.message)));
    addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
    const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    newTab('https://one.test', false); newTab('https://two.test', false);
    const keys = ['l', 'h', 'j', 'f', 'g', '=', '+', '-', '_', '0', 'zoomin', 'zoomout', 'd', 'r', ',', '\\', 'pageup', 'pagedown', 'tab',
      '1', '2', '9', 'back', 'forward', 'f11', 'f3', 's', 'p', 'u', 'x'];
    const handled = [];
    for (const key of keys) {
      for (const shift of [false, true]) {
        try { handled.push(shortcut(key, shift)); } catch (e) { errors.push(key + ':' + e.message); }
        esc(); esc();
      }
    }
    for (const ev of [{ ctrlKey: true, shiftKey: true, key: 'I' }, { altKey: true, code: 'KeyZ', key: 'z' }, { altKey: true, code: 'KeyV', key: 'v' },
      { altKey: true, key: 'ArrowLeft' }, { altKey: true, key: 'ArrowRight' }, { key: 'F11' }, { key: 'F3' }, { ctrlKey: true, key: 't' }, { ctrlKey: true, shiftKey: true, key: 'N' }]) {
      document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...ev })); esc();
    }
    document.dispatchEvent(new MouseEvent('mouseup', { button: 3 })); document.dispatchEvent(new MouseEvent('mouseup', { button: 4 }));
    for (const key of ['t', 'w', 'zoomin', 'back']) fixture.emit('shortcut', { key, shift: false });
    fixture.emit('shortcut', { key: 'z', alt: true }); fixture.emit('shortcut', { key: 'v', alt: true });
    esc();
    return [errors, handled.includes(true), handled.includes(false), tabs.length > 0, fixture.calls.some(c => c[0] === 'toggleFullscreen')];
  }, [[], true, true, true, true]],
  ['Toolbar buttons and tab controls respond without raising errors', async () => {
    const errors = [];
    addEventListener('error', e => errors.push(String(e.message)));
    addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
    const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const t = newTab('https://tools.test', false);
    const clicked = [];
    const ids = ['btn-sidebar', 'back', 'fwd', 'btn-ext', 'btn-downloads', 'btn-media', 'btn-new', 'btn-overview', 'btn-appmenu', 'btn-max', 'btn-customize',
      'sb-extensions', 'sb-back', 'sb-subaction', 'sb-profile', 'sb-settings', 'ov-new', 'ov-done', 'ext-close', 'ext-store', 'pf-edit', 'pf-new', 'pf-close',
      'pf-cancel', 'fav-cancel', 'ask-no', 'clear-no', 'sites-close', 'imp-close', 'pw-close', 'ss-cancel', 'af-cancel', 'share-cancel', 'lic-close', 'perm-no',
      'pr-cancel', 'app-cancel', 'fb-close', 'ib-close', 'crash-reload', 'confirm-no'];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      try { el.click(); clicked.push(id); } catch (e) { errors.push(id + ':' + e.message); }
      esc(); esc();
    }
    const el = document.querySelector('#tabs .tab.active, #tabs .active');
    const sub = ['.bm', '.reload', '.zoomind', '.readerbtn', '.lock', '.appbtn', '.jsind', '.popupind', '.aabtn', '.snd', '.x'];
    for (const s of sub.filter(s => s !== '.x')) {
      const b = el.querySelector(s);
      if (b) { try { b.click(); } catch (e) { errors.push(s + ':' + e.message); } esc(); document.body.click(); }
    }
    for (const b of [0, 1, 2]) el.dispatchEvent(new MouseEvent('mousedown', { button: b, bubbles: true }));
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }));
    esc(); document.body.click();
    el.querySelector('.x').click();
    return [errors, clicked.length > 30, tabs.length > 0, !!t];
  }, [[], true, true, true]],
  ['Sidebar views list seeded data and every control responds', async () => {
    bookmarks.add('https://a.test', 'A'); bookmarks.add('https://b.test', 'B');
    const folder = bookmarks.addFolder('Folder'); bookmarks.move(bookmarks.find('https://b.test/').id, folder.id, 'inside');
    readingList.add('https://r.test', 'Read me'); readingList.add('https://s.test', 'Second');
    browseHistory.addVisit('https://h.test', 'Hist'); browseHistory.addVisit('https://i.test', 'Hist two');
    defaults.dlExists = [true];
    let swept = 0;
    for (const view of ['bookmarks', 'reading', 'downloads', 'history']) {
      openSidebarView(view);
      for (const [name, data] of [['download:start', { id: 'd1', name: 'f.zip', url: 'https://x.test/f.zip', total: 10, partition: 'persist:kona' }],
        ['download:progress', { id: 'd1', received: 5, total: 10 }], ['download:done', { id: 'd1', state: 'completed', path: '/tmp/f.zip' }]]) fixture.emit(name, data);
      swept += sweep($('#sidebar'));
    }
    swept += sweep(document.body);
    return [__errors, swept > 20, tabs.length > 0];
  }, [[], true, true]],
  ['Settings sections render and every control responds', async () => {
    defaults.extList = [{ id: 'abc', name: 'Ext', options: 'o.html' }];
    defaults.sitesList = [{ site: 'a.test', count: 2 }];
    openSettings();
    let swept = sweep($('#st-nav')) + sweep($('#st-main'));
    for (const id of ['general', 'appearance', 'privacy', 'downloads', 'profiles', 'search', 'about']) { try { settingsPage.scrollTo(id); } catch {} }
    swept += sweep($('#st-main'), 3);
    return [__errors, swept > 20, !!$('#st-main')];
  }, [[], true, true]],
  ['Sheets and popovers open from their entry points and every control responds', async () => {
    defaults['pw.list'] = { entries: [{ id: 'p1', origin: 'https://a.test', host: 'a.test', username: 'u', created: 1, updated: 1, used: 0 }], never: ['https://n.test'], encryption: true };
    defaults['af.list'] = { addresses: [{ id: 'a1', name: 'Ana', street: 'Rua', city: 'Rio' }], cards: [{ id: 'c1', label: 'Visa ••4242', exp: '12/30' }], encryption: true };
    defaults.sitesList = [{ site: 'a.test', count: 2 }];
    defaults.importSources = [{ id: 'chrome:Default', browser: 'Chrome', profile: 'Default' }];
    defaults.importRead = { bookmarks: [], bookmarkCount: 0, history: { visits: [], searches: [] }, extensions: [], addresses: [], errors: [] };
    const t = newTab('https://sheet.test', false);
    const openers = [() => openClearSheet(), () => openSitesSheet(), () => openPasswordSheet(), () => openLicenses(), () => openImport(),
      () => openSiteSearchSheet(), () => openFavSheet(), () => openExtensions(), () => openProfileSheet('new'), () => toggleProfilePop(true),
      () => toggleCustomize(true), () => toggleMediaPop(), () => openFolderPop && 0, () => openOverview(), () => openPrint(t), () => openAfEditor && 0,
      () => toggleSitePop(t, $('#tabs .active .lock')), () => toggleReaderPop($('#tabs .active .aabtn')), () => showInfobar && 0];
    let swept = 0, opened = 0;
    for (const open of openers) {
      try { await open(); opened++; } catch (e) { __errors.push(String(open).slice(0, 40) + ' ' + e.message); }
      swept += sweep(document.body, 1);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      library.openSnapshot(null); // each sweep opens tabs: left to pile up, the next ones take ever longer
    }
    return [__errors, opened === openers.length, swept > 50];
  }, [[], true, true]],
  ['Every context menu variant navigates by keyboard and runs each of its items', async () => {
    const tick = () => new Promise(r => setTimeout(r, 0));
    const t = newTab('https://menu.test', false), id = t.wv.getWebContentsId();
    bookmarks.add('https://fav.test', 'Fav');
    const key = k => menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    const pageMenu = params => () => fixture.emit('ctx:page', { id, params: { x: 5, y: 6, selectionText: '', pageURL: t.url, ...params } });
    const variants = [
      () => tabMenu(t, 5, 5, null), () => tabMenu(t, 5, 5, $('#tabs .active input')),
      pageMenu({}), pageMenu({ selectionText: 'some selected words here', isEditable: true, editFlags: { canCut: true, canCopy: true, canPaste: true, canSelectAll: true } }),
      pageMenu({ linkURL: 'https://link.test', linkText: 'Link' }), pageMenu({ mediaType: 'image', srcURL: 'https://i.test/a.png' }),
      pageMenu({ mediaType: 'video', srcURL: 'https://i.test/v.mp4', mediaFlags: { isPaused: false, isMuted: true, canToggleControls: true, canLoop: true } }),
      pageMenu({ mediaType: 'audio', srcURL: 'https://i.test/a.mp3', mediaFlags: { isPaused: true } }),
      pageMenu({ isEditable: true, misspelledWord: 'teh', dictionarySuggestions: ['the', 'ten'] }),
      pageMenu({ frameURL: 'https://frame.test', selectionText: 'x', linkURL: 'mailto:a@b.test' }),
      pageMenu({ pageURL: 'view-source:https://menu.test' }), pageMenu({ pageURL: 'file:///tmp/x.pdf', mediaType: 'none' }),
    ];
    let ran = 0;
    for (const open of variants) {
      open(); await tick();
      for (const k of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'End', 'Home', ' ']) key(k);
      const n = ctx.items.length;
      for (let i = 0; i < n; i++) {
        open(); await tick();
        try { runItem(i); ran++; await tick(); } catch (e) { __errors.push(e.message); }
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        $$('.sheet.show').forEach(sh => sh.classList.remove('show'));
      }
      open(); await tick(); key('Escape'); open(); await tick(); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    }
    sidebarRowMenu: {
      openSidebarView('bookmarks');
      for (const row of $$('#sb-list [data-id], #sb-list .sb-row')) { row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 4, clientY: 4 })); await tick(); for (let i = 0; i < ctx.items.length; i++) { row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); runItem(i); await tick(); } closeMenu(); }
    }
    menuEl.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })); menuEl.dispatchEvent(new MouseEvent('mouseleave'));
    document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); dispatchEvent(new Event('resize'));
    fixture.emit('page:mousedown'); fixture.emit('win:state', { focused: false });
    return [__errors, ran > 25];
  }, [[], true]],
  ['The address bar suggests, navigates by keyboard, enters site search and forgets history', async () => {
    const tick = () => new Promise(r => setTimeout(r, 0));
    bookmarks.add('https://wiki.test/page', 'Wiki page');
    for (const q of ['wiki cats', 'wiki dogs']) browseHistory.addSearch(q);
    browseHistory.addVisit('https://wiki.test/a', 'Wiki A'); browseHistory.addVisit('https://wiki.test/b', 'Wiki B');
    defaults.otherTabs = [{ winId: 2, id: 3, url: 'https://tab.test/', title: 'Wiki tab' }];
    defaults.suggest = ['wiki suggestion', 'wiki two'];
    const t = active(), input = $('#tabs .active input');
    const press = (k, extra = {}) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }); input.dispatchEvent(e); return e.defaultPrevented; };
    const type = v => { input.focus(); if (!omnibox.isOpen()) omnibox.open(input, t); input.value = v; input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', bubbles: true })); input.dispatchEvent(new Event('input', { bubbles: true })); };
    const handled = [];
    for (const text of ['wiki', 'wiki ', '@tabs ', 'w ', '2+2*3', 'https://typed.test', 'about:blank', 'two words here', '', 'wi']) {
      type(text); await tick(); await tick();
      for (const k of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'Tab', 'Backspace', 'Escape']) handled.push(press(k));
      press('Delete', { shiftKey: true });
      type(text); await tick();
      for (const row of omnibox.isOpen() ? $$('.om-row', omnibox.el) : []) {
        row.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
        const x = row.querySelector('.om-x'); if (x) { x.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); break; }
      }
      type(text); await tick();
      const row = omnibox.isOpen() && $('.om-row', omnibox.el); if (row) row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      dispatchEvent(new Event('resize'));
    }
    type('wiki'); await tick(); input.form.dispatchEvent(new Event('submit', { cancelable: true }));
    input.blur();
    omnibox.close();
    return [__errors, handled.includes(true), omnibox.isOpen(), !!t];
  }, [[], true, false, true]],
];

module.exports.push(['Library lists, groups, pinned tabs and cross-window sync keep their stored state consistent', async () => {
  const out = {};
  const f = bookmarks.addFolder('Dir'); bookmarks.add('https://x.test', 'X');
  const bm = bookmarks.find('https://x.test/');
  bookmarks.rename(bm.id, '  Renamed '); bookmarks.rename(bm.id, '   ');
  out.title = bookmarks.get(bm.id).title;
  bookmarks.remove(f.id); bookmarks.remove('missing');
  downloadsList.add({ id: 1, name: 'a', start: 5, state: 'progressing' }, false);
  downloadsList.add({ id: 2, name: 'p', start: 6, state: 'completed' }, true);
  downloadsList.update({ id: 1, state: 'completed' }); out.noUpdate = String(downloadsList.update({ id: 99 }));
  downloadsList.reloadShared(); downloadsList.clear();
  out.afterClear = downloadsList.items.length;
  downloadsList.dropPrivate(); downloadsList.remove('none');
  readingList.add('https://r.test', 'R'); readingList.add('https://r.test', 'R again');
  const rid = readingList.items[0].id;
  readingList.setRead(rid, true); readingList.setRead('none', true);
  out.unread = readingList.unread(); readingList.remove(rid);
  const g = tabSets.createGroup('  Work  '); tabSets.createGroup('   ');
  tabSets.renameGroup(g.id, ' Renamed '); tabSets.renameGroup(g.id, ''); tabSets.renameGroup('missing', 'x');
  out.group = tabSets.group(g.id).name; out.fallback = tabSets.data.groups[1].name;
  tabSets.removeGroup(g.id);
  const t = newTab('https://pin.test', false);
  library.pin(t); library.pin(t); out.pinned = pinnedTabs.list.length;
  t.url = 'https://pin.test/next'; t.title = 'Next';
  library.pinnedNavigated(t); library.pinnedNavigated({ pinId: 'none', url: 'https://z.test' });
  library.savePinned(); out.pinUrl = pinnedTabs.list[0].url;
  library.syncPinned(); library.unpin(t);
  library.saveCurrent(); library.onTabsChanged();
  library.primary = false; library.saveCurrent(); library.reportSession();
  out.own = !!library.ownTabs;
  library.promote(); out.primary = library.primary; library.promote();
  library.flush();
  for (const key of [PROFILES.KEY, profileKey('bookmarks'), profileKey('reading'), profileKey('downloads'), profileKey('tabsets'), profileKey('history'), profileKey('pinned'), profileKey('settings'), 'other']) library.syncFromStorage(key);
  await library.beforeProfileSwitch(); library.afterProfileSwitch();
  await library.switchTo('private'); await library.beforeProfileSwitch(); await library.switchTo('default');
  return [out, __errors];
}, [{ title: 'Renamed', noUpdate: 'undefined', afterClear: 0, unread: 0, group: 'Renamed', fallback: 'Untitled group', pinned: 1, pinUrl: 'https://pin.test/next', own: true, primary: true }, []]]);

module.exports.push(['Sidebar edits groups and folders inline, confirms deletions, reorders favorites and clears history by period', async () => {
  const tick = () => new Promise(r => setTimeout(r, 0));
  const out = {};
  const q = sel => { const e = $(sel); if (!e) throw new Error('missing ' + sel); return e; };
  toggleSidebar(true); renderMain();
  const edit = async (value, k = 'Enter') => { const input = $('.sb-edit'); input.value = value; input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await tick(); };
  q('#sidebar [data-act="new-group"]').click(); await edit('Team');
  out.group = tabSets.data.groups.map(g => g.name);
  q('#sidebar [data-act="new-group"]').click(); await edit('', 'Escape');
  q('#sidebar [data-act="new-group"]').click(); $('.sb-edit').value = 'Blur'; $('.sb-edit').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await tick();
  await library.switchTo('default');
  const gid = tabSets.data.groups[0].id;
  q('#sidebar [data-act="rename-group"]').click(); await edit('Crew');
  out.renamed = tabSets.group(gid).name;
  let pending = deleteGroup(gid); await tick(); answerAsk(true); await pending;
  pending = deleteGroup(tabSets.data.groups[0].id); await tick(); answerAsk(false); await pending;
  out.groupsLeft = tabSets.data.groups.length;
  openSidebarView('bookmarks');
  bookmarks.add('https://one.test', 'One'); bookmarks.add('https://two.test', 'Two');
  q('#sb-tools [data-act="new-folder"]').click(); await edit('Box');
  const box = bookmarks.list.find(b => b.folder && b.title === 'Box');
  bookmarks.move(bookmarks.find('https://two.test/').id, box.id, 'inside'); renderSub();
  const rows = () => $$('#sb-list .sb-row[data-bm]');
  const fire = (el, type, y) => { const dt = new DataTransfer(); el.getBoundingClientRect = () => ({ top: 0, height: 100 }); el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientY: y, relatedTarget: document.body })); };
  const [a, b] = rows();
  fire(a, 'dragstart', 0);
  for (const y of [5, 50, 95]) { fire(b, 'dragover', y); }
  fire(a, 'dragover', 50);
  const end = $('#sb-list [data-bm-end]'); if (end) fire(end, 'dragover', 0);
  fire(b, 'dragleave', 0);
  fire(b, 'drop', 95);
  fire(a, 'dragstart', 0); fire(a, 'dragend', 0);
  fire(a, 'drop', 0);
  pending = deleteFolder(box.id); await tick(); answerAsk(true); await pending;
  const empty = bookmarks.addFolder('Empty'); await deleteFolder(empty.id); await deleteFolder('missing');
  out.folders = bookmarks.list.filter(b => b.folder).map(b => b.title);
  for (const period of ['hour', 'today', '2days', 'all']) {
    browseHistory.addVisit('https://old.test', 'Old');
    openClearSheet({ historyOnly: true });
    const radio = $$('#clear-period input').find(i => i.value === period); if (radio) radio.checked = true;
    $('#clear-yes').click(); await tick();
  }
  openClearSheet(); $$('#clear-data input').forEach(c => { c.checked = true; }); $('#clear-yes').click(); await tick();
  out.cleared = fixture.calls.some(c => c[0] === 'clearBrowsingData' && c[2].cookies && c[2].cache);
  $('#sb-subfoot [data-act="clear-downloads"]') ? 0 : openSidebarView('downloads');
  q('#sb-subfoot [data-act="clear-downloads"]').click();
  return [out, __errors];
}, [{ group: ['Team'], renamed: 'Crew', groupsLeft: 1, folders: [], cleared: true }, []]]);

// One fresh renderer per container: every control in it is activated even while the container is closed or empty,
// so destructive paths stay isolated. Pages must not hang and no uncaught error may escape.
// `tolerate`: the only uncaught errors accepted (a forced click after the container closed itself); everything else fails
const forced = (id, setup = '', tolerate = '') => [`Forced sweep of ${id} keeps the page responsive`, new Function(`return async () => {
  defaults['pw.list'] = { entries: [{ id: 'p1', origin: 'https://a.test', host: 'a.test', username: 'u', created: 1, updated: 1, used: 0 }], never: ['https://n.test'], encryption: true };
  defaults['af.list'] = { addresses: [{ id: 'a1', name: 'Ana', street: 'Rua', city: 'Rio' }], cards: [{ id: 'c1', name: 'Ana', brand: 'Visa', last4: '4242', expMonth: 12, expYear: 2030 }], encryption: true };
  defaults.sitesList = [{ site: 'a.test', count: 2 }];
  defaults.importSources = [{ id: 'chrome:Default', browser: 'Chrome', profile: 'Default' }];
  defaults.importRead = { id: 'chrome:Default', bookmarks: [{ id: 'b1', title: 'B', url: 'https://b.test' }, { id: 'f1', title: 'F', folder: true, children: [{ id: 'b2', title: 'C', url: 'https://c.test' }] }], bookmarkCount: 2,
    history: { visits: [{ url: 'https://h.test', title: 'H', t: 1, n: 1 }], searches: [{ q: 'cats', t: 1 }] }, extensions: [{ id: 'a'.repeat(32), name: 'Ext', icon: null, enabled: true, available: true }],
    addresses: [{ name: 'Ana', street: 'Rua', city: 'Rio' }], errors: [] };
  ${setup}
  const root = document.querySelector(${JSON.stringify(id)});
  const swept = sweep(root, 2, true);
  await new Promise(r => setTimeout(r, 20));
  return [swept >= 0, tabs.length > 0, __errors.filter(e => !/ViewTransition/.test(e) && !(${JSON.stringify(tolerate)} && new RegExp(${JSON.stringify(tolerate)}).test(e)))];
}`)(), [true, true, []]];
module.exports.push(...[
  ['#af-sheet', 'openAfEditor && 0;'], ['#app-sheet'], ['#ask-sheet'], ['#clear-sheet'], ['#confirm-sheet'], ['#custom-pop', 'toggleCustomize(true);'],
  ['#ext-pop', 'defaults.extList = [{ id: "abc", name: "Ext", options: "o.html" }]; defaults.extActionState = { actions: [{ id: "abc", text: "4", title: "Four" }] }; openExtPop();'], ['#ext-sheet', 'openExtensions();'], ['#fav-sheet', 'openFavSheet();'], ['#find-bar', 'findBar.open();'], ['#folder-pop', 'const f = bookmarks.addFolder("Dir"); bookmarks.add("https://in.test", "In"); bookmarks.move(bookmarks.find("https://in.test/").id, f.id, "inside"); bookmarks.addFolder("Sub", f.id); openFolderPop(f.id, $("#toolbar"));'],
  ['#import-sheet', 'await openImport();'], ['#infobar'], ['#lic-sheet', 'openLicenses();'], ['#media-pop', 'defaults.mediaList = [{ id: 1, title: "Song", host: "a.test", playing: true, actions: ["play", "pause", "next"], artwork: "", priv: false }, { id: 2, title: "Two", host: "b.test", playing: false, actions: [], priv: true }]; toggleMediaPop(true);'], ['#perm-sheet'], ['#print-sheet', 'openPrint(newTab("https://p.test", false));'],
  ['#profile-pop', 'toggleProfilePop(true);'], ['#profile-sheet', 'openProfileSheet("new");', 'Cannot (read|set) properties of null .*@profiles-ui\\.js'], ['#pw-sheet', 'openPasswordSheet();'], ['#reader-pop', 'newTab("https://r.test", false); toggleReaderPop($("#tabs .active .aabtn"));'],
  ['#share-bar', 'fixture.emit("share:started", { id: 1, name: "Screen" });'], ['#share-sheet'], ['#site-pop', 'toggleSitePop(newTab("https://s.test", false), $("#tabs .active .lock"));'], ['#sites-sheet', 'openSitesSheet();'], ['#ss-sheet', 'openSiteSearchSheet();'], ['#toolbar'],
].map(([id, setup, tolerate]) => forced(id, setup, tolerate)));

// What was typed in the address bar stays with its tab only when leaving for another tab (R1 in the field bugs)
module.exports.push(['Address bar text stays with its tab when switching away (or to another app), and is not kept after a click on the page', () => {
  // the test window never has the system focus: it is given one, as the window someone is typing in
  const hasFocus = document.hasFocus;
  let windowFocused = true;
  document.hasFocus = () => windowFocused;
  // a window without focus doesn't fire focus/blur: send the event only when the browser didn't
  const fire = (el, type) => { let n = 0; const c = () => n++; el.addEventListener(type, c); el[type](); el.removeEventListener(type, c); if (!n) { el.dispatchEvent(new FocusEvent(type)); el.dispatchEvent(new FocusEvent(type === 'focus' ? 'focusin' : 'focusout', { bubbles: true })); } };
  const type = (text) => { const el = $('#tabs .tab.active input'); fire(el, 'focus'); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); return el; };
  const first = newTab('https://one.test', false);
  const typed = type('half a sea');
  const second = newTab('https://two.test', false);
  fire(typed, 'blur'); // leaving for another tab
  const kept = first.draft;
  activate(first.id);
  const back = $('#tabs .tab.active input');
  fire(back, 'focus');
  const restored = back.value;
  fire(back, 'blur'); // still the active tab (a click on the page): reverts, keeps nothing
  const afterClick = [first.draft, back.value];
  // Alt+Tab to another app while typing: the text waits for the return
  type('still typing');
  windowFocused = false;
  fire($('#tabs .tab.active input'), 'blur');
  const away = first.draft;
  document.hasFocus = hasFocus;
  return [kept, restored, afterClick[0], afterClick[1], second.draft, away];
}, ['half a sea', 'half a sea', null, 'one.test', null, 'still typing']]);

// The context menu stays at the click, opens to the other side near an edge, and slides only when neither side fits (R2)
module.exports.push(['Context menu placement stays beside the click and inside the window', () => [
  fitMenu(100, 200, 800),   // fits: at the click
  fitMenu(700, 200, 800),   // near the right edge: the other side of the click
  fitMenu(150, 300, 400),   // fits on neither side: slides, never far from the click
  fitMenu(5, 500, 400),     // taller than the room: stays at the margin
], [100, 500, 92, 8]]);

// Switching by keyboard to an empty tab puts the cursor in its address bar (as a new tab does); a page tab keeps the focus
module.exports.push(['Ctrl+Tab, Ctrl+PgDn and Ctrl+number focus the address bar of an empty tab only', () => {
  const page = newTab('https://page.test', false), blank = newTab(START, false); // tabs: initial empty, page, blank
  const focusedIs = (t) => document.activeElement === tabEl(t).querySelector('input');
  const from = (t) => { activate(t.id); document.activeElement?.blur(); };
  from(page); shortcut('tab', false);
  const viaTab = focusedIs(blank);
  shortcut('tab', true);                   // Ctrl+Shift+Tab → back to the page tab: the page keeps the focus
  const toPage = [active() === page, focusedIs(page)];
  from(page); shortcut('3', false);
  const viaNumber = focusedIs(blank);
  from(page); shortcut('pagedown', false);
  return [viaTab, toPage, viaNumber, focusedIs(blank)];
}, [true, [true, false], true, true]]);

// A later retry of the focus must not pull the address bar of a page tab we already moved on to
module.exports.push(['Quickly passing through an empty tab does not leave the focus in the next tab address bar', async () => {
  const page = newTab('https://page.test', false), blank = newTab(START, false);
  activate(page.id); document.activeElement?.blur();
  shortcut('tab', false);                  // → empty tab, retries scheduled
  shortcut('tab', true);                   // → straight back to the page tab
  document.activeElement?.blur();
  await new Promise((r) => setTimeout(r, 400));
  return [active() === page, document.activeElement === tabEl(page).querySelector('input'), blank.id !== page.id];
}, [true, false, true]]);
