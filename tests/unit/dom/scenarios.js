'use strict';
// Each function runs in a fresh renderer with its own in-memory session and mocked Kona API.
module.exports = [
  ...require('./pages'),
  ...require('./panels'),
  ...require('./sweep'),
  ...require('./safari'),
  ...require('./results'),
  ['Settings renders profile, permission and download controls', () => {
    openSettings();
    return [active().url, $('#st-main').textContent.includes('Personal'), !!$('[data-perm="camera"]'), $('#st-main').textContent.includes('System Downloads folder')];
  }, ['kona://settings', true, true, true]],
  ['Bookmark folders reject cycles and preserve nested favorites when imported again', () => {
    const parent = bookmarks.addFolder('Science'), nested = bookmarks.addFolder('Maps', parent.id);
    bookmarks.add('https://maps.test', 'Map');
    const map = bookmarks.find('https://maps.test/');
    bookmarks.move(map.id, nested.id, 'inside');
    const cycle = bookmarks.move(parent.id, nested.id, 'inside');
    const count = bookmarks.importTree([{...map, id:'copy'}]);
    openSidebarView('bookmarks');
    return [cycle, count, bookmarks.get(nested.id).children[0].title, $('#sb-list').textContent.includes('Science')];
  }, [false, 0, 'Map', true]],
  ['Reading list filters read items while history remains searchable', () => {
    readingList.add('https://book.test', 'A book');
    openSidebarView('reading');
    $('#sb-list [data-act="toggle-read"]').click();
    const unread = readingList.unread();
    browseHistory.addVisit('https://book.test', 'A book');
    openSidebarView('history');
    $('#hist-q').value = 'missing';
    $('#hist-q').dispatchEvent(new Event('input', { bubbles: true }));
    return [unread, $('#sb-list').textContent.includes('A book'), browseHistory.matchVisits('book', 1)[0].title];
  }, [0, false, 'A book']],
  ['Omnibox selects a scoped site search and restores ordinary suggestions', () => {
    const t = active(), input = $('#tabs .active input');
    browseHistory.addSearch('book review');
    omnibox.open(input, t);
    input.value = 'book';
    omnibox.update();
    const seen = omnibox.items.some(x => x.query === 'book review');
    omnibox.enterKeyword(keywordFor('w'));
    input.value = 'two words';
    omnibox.update();
    const target = omnibox.choice().url;
    omnibox.leaveKeyword();
    omnibox.close();
    return [seen, target, omnibox.isOpen()];
  }, [true, 'https://en.wikipedia.org/w/index.php?search=two+words', false]],
  ['Each group brings its own tabs back, and a private window reports and saves none of its own', () => {
    const group = tabSets.createGroup('Work');
    library.switchTo(group.id);
    navigate(active(), 'https://work.test');
    library.switchTo('default');
    const ungrouped = active().url;
    library.switchTo(group.id);
    const back = active().url;
    library.private = 'kona-private-' + '0'.repeat(12);
    navigate(active(), 'https://private.test');
    library.flush();
    const snap = fixture.calls.filter(c => c[0] === 'sessionUpdate').at(-1)[1];
    return [ungrouped, back, snap.tabs.length, localStorage.getItem(profileKey('tabsets')).includes('private.test')];
  }, ['kona://start', 'https://work.test', 0, false]],
  ['A second window lists its own tabs, reloads nothing when they are picked and leaves the saved session alone', () => {
    library.switchTo(tabSets.createGroup('Work').id);
    library.primary = false; // as the window opened with Ctrl+N finds it
    const saved = localStorage.getItem(profileKey('tabsets'));
    newTab('https://second.test', false);
    const before = tabs.map(t => t.id).join();
    renderMain();
    const row = $('#sb-sets [data-set="default"]');
    row.click();
    library.flush();
    return [row.classList.contains('active'), row.textContent.includes('2 Tabs'), $$('#sb-sets .sb-tab[data-tab]').length, tabs.map(t => t.id).join() === before, localStorage.getItem(profileKey('tabsets')) === saved];
  }, [true, true, 2, true, true]],
  ['The window that takes over from a main one in a group gets its ungrouped tabs and leaves the group as it was', () => {
    const group = tabSets.createGroup('Work');
    navigate(active(), 'https://loose.test');
    library.switchTo(group.id);
    navigate(active(), 'https://work.test');
    library.saveCurrent();
    library.primary = false; // from here on, the second window
    library.openSnapshot({ tabs: [{ url: 'https://second.test' }] });
    library.promote();
    const saved = JSON.parse(localStorage.getItem(profileKey('tabsets')));
    const urls = (set) => set.tabs.map(t => t.url).join();
    return [library.primary, library.currentKey(), active().url, saved.current, urls(saved.default), urls(saved.groups[0])];
  }, [true, 'default', 'https://second.test', 'default', 'https://second.test,https://loose.test', 'https://work.test']],
  ['An app window never replaces the saved tabs, in a group or out of one', () => {
    const tab = (url) => ({ tabs: [{ url }], active: 0 });
    const saved = JSON.stringify({ current: 'g', default: tab('https://loose.test'), groups: [{ id: 'g', name: 'Work', ...tab('https://work.test') }] });
    localStorage.setItem(profileKey('tabsets'), saved);
    tabSets.load();
    library.flush();
    const group = localStorage.getItem(profileKey('tabsets')) === saved;
    tabSets.data.current = 'default';
    library.flush();
    return [active().url, group, localStorage.getItem(profileKey('tabsets')) === saved, fixture.calls.some(c => c[0] === 'sessionRecovery')];
  }, ['https://app.test/', true, true, false], undefined, { app: 'a1', url: 'https://app.test/', partition: 'persist:kona', name: 'App' }],
  ['An app window does not offer to pin its page, and never replaces the pinned tabs', () => {
    const saved = JSON.stringify([{ id: 'p1', url: 'https://mail.test', title: 'Mail' }]);
    localStorage.setItem(profileKey('pinned'), saved);
    pinnedTabs.load();
    const offered = tabItems(active()).some(i => i.label === 'Pin tab');
    library.pin(active());
    return [offered, !!active().pinned, localStorage.getItem(profileKey('pinned')) === saved];
  }, [false, false, true], undefined, { app: 'a1', url: 'https://app.test/', partition: 'persist:kona', name: 'App' }],
  ['Repainting Settings does not stop the scroll on its way to a section', () => {
    openSettings();
    const el = $('#st-scroll'), set = [];
    let now = 0;
    Object.defineProperty(el, 'scrollTop', { get: () => now, set: v => set.push(v) });
    settingsPage.refresh();
    const still = set.length;
    // the new content moved the page: it goes back to where it was
    const main = $('#st-main'), html = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    now = 300;
    Object.defineProperty(main, 'innerHTML', { set(v) { html.set.call(this, v); now = 0; } });
    settingsPage.refresh();
    return [still, set];
  }, [0, [300]]],
  ['The window that takes over reports its tabs for recovery right away', () => {
    library.primary = false;
    library.openSnapshot({ tabs: [{ url: 'https://second.test' }] });
    fixture.calls.length = 0;
    library.promote();
    return fixture.calls.filter(c => c[0] === 'sessionUpdate').map(c => c[1].tabs.map(t => t.url).join());
  }, ['https://second.test']],
  ['Restoring after a crash leaves to the main process a window that was not the main one', async () => {
    const restore = async (primary) => {
      restoreBar.data = { windows: [{ primary, set: 'default', tabs: [{ url: 'https://back.test' }], active: 0 }] };
      await restoreSession();
      return tabs.filter(t => t.url === 'https://back.test').length;
    };
    return [await restore(false), await restore(true), fixture.calls.filter(c => c[0] === 'sessionRestore').length];
  }, [0, 1, 2]],
  ['Old background tabs close on their own, and the ones in use stay', async () => {
    const DAY = 86400000, names = () => tabs.map(t => hostOf(t.url).split('.')[0]).join();
    settings.memorySaver = false; // works without the memory saver
    navigate(active(), 'https://active.test');
    const add = (name, days, props = {}) => {
      const t = makeTab('https://' + name + '.test');
      ensureWebview(t);
      Object.assign(t, { loading: false, lastSeen: Date.now() - days * DAY }, props);
      return t;
    };
    const front = tabs[0];
    add('audible', 40, { audible: true });
    add('form', 40).wv.executeJavaScript = async () => true;
    add('loading', 40, { loading: true });
    add('always', 40);
    share.active.set('s', { wcId: add('sharing', 40).wv.getWebContentsId() });
    settings.keepActive = ['always.test'];
    const pinned = add('pinned', 40);
    library.pin(pinned);
    add('recent', 0.5); add('days', 2); add('weeks', 10); add('months', 40);
    activate(front.id);
    front.lastSeen = 1;
    const left = async (choice) => { settings.autoCloseTabs = choice; await saver.tick(); return names().split(',').filter(n => /recent|days|weeks|months/.test(n)).sort().join(); };
    const out = [KONA_SETTINGS.DEFAULTS.autoCloseTabs];
    for (const c of ['never', 'month', 'week']) out.push(await left(c));
    library.private = 'kona-private-' + '0'.repeat(12);
    out.push(await left('day'));
    library.private = null;
    out.push(await left('day'));
    return [...out, names().split(',').sort().join()];
  }, ['never', 'days,months,recent,weeks', 'days,recent,weeks', 'days,recent', 'days,recent', 'recent', 'active,always,audible,form,loading,pinned,recent,sharing']],
  ['An old tab using the camera or microphone is not closed', async () => {
    const t = newTab('https://call.test', false);
    newTab();
    Object.assign(t, { loading: false, lastSeen: 1 });
    t.wv.executeJavaScript = async () => false;
    settings.autoCloseTabs = 'day';
    const kept = async (keep) => { defaults.tabSuspendInfo = { kb: 1, keep }; await saver.tick(); return tabs.includes(t); };
    return [await kept('media'), await kept('notifications')];
  }, [true, false]],
  ['A tab opened while its form is being checked is not closed', async () => {
    const t = newTab('https://late.test', false);
    newTab();
    Object.assign(t, { loading: false, lastSeen: 1 });
    t.wv.executeJavaScript = async () => { activate(t.id); return false; };
    settings.autoCloseTabs = 'day';
    await saver.tick();
    return tabs.includes(t);
  }, true],
  ['A tab restored with an old age is not suspended before it sits idle here, and a future date is dropped', async () => {
    defaults.tabSuspendInfo = { kb: 1 };
    defaults.tabStash = 'stored';
    library.openSnapshot({ tabs: [{ url: 'https://front.test' }, { url: 'https://old.test', lastSeen: 1 }, { url: 'https://ahead.test', lastSeen: Date.now() + 1e9 }] });
    const t = tabs[1], ahead = tabs[2].lastSeen;
    ensureWebview(t);
    t.loading = false;
    t.wv.executeJavaScript = async () => false;
    await saver.tick();
    const fresh = !!t.wv;
    t.created = 1;
    await saver.tick();
    return [ahead === undefined, fresh, !!t.wv];
  }, [true, true, false]],
  ['A tab that has just arrived does not get the age of the window', async () => {
    settings.autoCloseTabs = 'day';
    const now = Date.now;
    Date.now = () => now() + 3 * 86400000; // this window has been open for days
    const t = makeTab('https://arrived.test');
    await saver.tick();
    Date.now = now;
    return tabs.includes(t);
  }, true],
  ['A tab seen for a moment, or just unpinned, stays', async () => {
    settings.autoCloseTabs = 'day';
    const front = active();
    const glanced = newTab('https://glanced.test', false), pinned = newTab('https://pinned.test', false);
    library.pin(pinned);
    activate(front.id);
    glanced.lastSeen = pinned.lastSeen = 1;
    activate(glanced.id); activate(front.id);
    library.unpin(pinned);
    for (const t of [glanced, pinned]) { t.wv.executeJavaScript = async () => false; t.loading = false; }
    await saver.tick();
    return [tabs.includes(glanced), tabs.includes(pinned)];
  }, [true, true]],
  ['Opening a group or switching profile starts counting its tabs again', async () => {
    settings.autoCloseTabs = 'day';
    const old = (n) => ({ url: 'https://' + n + '.test', title: n, lastSeen: 1 });
    const g = tabSets.createGroup('Work');
    Object.assign(g, { tabs: [old('a'), old('b'), old('c')], active: 0 });
    library.switchTo(g.id);
    for (const t of tabs) t.loading = false;
    await saver.tick();
    const group = tabs.map(t => t.title).join();
    tabSets.data = { current: 'default', default: { tabs: [old('d'), old('e')], active: 0 }, groups: [] };
    tabSets.save();
    library.afterProfileSwitch();
    for (const t of tabs) t.loading = false;
    await saver.tick();
    return [group, tabs.map(t => t.title).join()];
  }, ['a,b,c', 'd,e']],
  ['The site panel offers to keep a site open when only "Close tabs" is on', async () => {
    settings.memorySaver = false;
    navigate(active(), 'https://keep.test');
    const shown = async (choice) => { settings.autoCloseTabs = choice; toggleSitePop(active(), $('#tabs .active'), true); await new Promise(r => setTimeout(r, 50)); const on = !!$('[data-si="keep"]'); toggleSitePop(null, null, false); return on; };
    return [await shown('never'), await shown('week')];
  }, [false, true]],
  ['A restored tab keeps its age, from the saved session and from recovery', () => {
    const t = newTab('https://old.test', false);
    newTab('https://now.test', false);
    t.lastSeen = 12345;
    const age = () => tabs.find(x => x.url === 'https://old.test').lastSeen;
    library.flush();
    const saved = JSON.parse(localStorage.getItem(profileKey('tabsets'))).default;
    const reported = fixture.calls.filter(c => c[0] === 'sessionUpdate').at(-1)[1];
    library.openSnapshot(saved);
    const session = age();
    library.openSnapshot(null);
    openRecoveredTabs(reported);
    const replaced = age();
    library.openSnapshot({ tabs: [{ url: 'https://x.test' }] });
    openRecoveredTabs(reported);
    return [session, replaced, age()];
  }, [12345, 12345, 12345]],
  ['Private browsing opens its own window from every entry point and leaves the tabs alone', () => {
    newTab('https://keep.test', false);
    const before = tabs.map(t => t.id).join();
    shortcut('n', true);
    konaCommands().find(c => c.en === 'Private browsing').run();
    renderMain();
    $('#sb-sets [data-set="private"]').click();
    return [fixture.calls.filter(c => c[0] === 'newPrivateWindow').length, tabs.map(t => t.id).join() === before, library.isPrivate()];
  }, [3, true, false]],
  ['Pinned tabs stay in front and are excluded from the session snapshot', () => {
    const one = newTab('https://one.test', false);
    library.pin(one);
    const two = newTab('https://two.test', false);
    const pinned = tabs[0] === one && !library.snapshot().tabs.some(x => x.url === one.url);
    library.unpin(one);
    moveTabBy(two, -1);
    closeTab(two.id);
    reopenClosedTab();
    return [pinned, active().url, pinnedTabs.list.length];
  }, [true, 'https://two.test', 0]],
  ['Moving a tab keeps pinned tabs in front and the others after them', () => {
    const a = newTab('https://a.test', false), b = newTab('https://b.test', false), p = newTab('https://p.test', false);
    library.pin(p);
    const order = () => tabs.filter((t) => [a, b, p].includes(t)).map((t) => t.url.slice(8, 9)).join('');
    const pinFirst = tabs[0] === p;
    placeTab(a, 0); // an unpinned tab can't pass the pinned one
    const afterPinned = tabs[1] === a;
    placeTab(p, 99); // nor can a pinned one leave the front
    const stays = tabs[0] === p;
    const moved = [placeTab(b, 1), order(), moveTabBy(p, 1) ?? order()];
    library.unpin(p);
    return [pinFirst, afterPinned, stays, ...moved];
  }, [true, true, true, true, 'pba', 'pba']],
  ['Replacing the bar drops the tabs that leave, their page and their recent-use place', () => {
    const a = newTab('https://a.test', true), b = newTab('https://b.test', true);
    const wv = a.wv;
    replaceTabs(tabs.filter((t) => t !== a));
    return [tabs.includes(a), !!wv?.isConnected, mru.includes(a.id), mru.includes(b.id)];
  }, [false, false, false, true]],
  ['Webview navigation updates history, title, favicon and fullscreen state', () => {
    const t = newTab('https://example.test', false);
    const event = (name, detail = {}) => t.wv.dispatchEvent(Object.assign(new Event(name), detail));
    event('did-start-loading');
    event('did-navigate', {url:'https://example.test/article'});
    event('page-title-updated', {title:'New article'});
    event('page-favicon-updated', {favicons:['data:,icon']});
    event('did-stop-loading');
    event('enter-html-full-screen');
    const full = document.body.classList.contains('page-fullscreen');
    event('leave-html-full-screen');
    return [t.url, t.title, t.favicon, t.loading, full, browseHistory.matchVisits('article', 1)[0].title];
  }, ['https://example.test/article','New article','data:,icon',false,true,'New article']],
  ['The tab icon survives opening a page with the same icon, and not a page that fails to load', async () => {
    // Chromium only announces the icon when it differs from the previous page's
    const t = newTab('https://example.test', false);
    const event = (name, detail = {}) => t.wv.dispatchEvent(Object.assign(new Event(name), detail));
    const one = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', two = one + '#two';
    const load = async (url, icon) => {
      navigate(t, url);
      event('did-start-loading');
      if (icon !== 'error') event('did-navigate', {url});
      event('did-stop-loading');
      if (icon && icon !== 'error') event('page-favicon-updated', {favicons:[icon]});
      await new Promise((r) => setTimeout(r, 150));
      return t.favicon && name[t.favicon];
    };
    const url = 'https://example.test/a', name = {[one]:'one', [two]:'two'};
    return [await load(url, one), await load(url), await load('https://example.test/b'), await load('https://other.test', two),
      await load('https://dead.test', 'error'), await load('https://other.test'), await load('file:///notes.txt')]; // only web pages have one
  }, ['one','one','one','two',null,'two',null]],
  ['A page that fails to load after leaving a slow one does not get the previous icon', async () => {
    const t = newTab('https://example.test', false), icon = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const event = (name, detail = {}) => t.wv.dispatchEvent(Object.assign(new Event(name), detail));
    event('did-navigate', {url:'https://example.test'}); event('page-favicon-updated', {favicons:[icon]});
    event('did-start-loading'); event('did-navigate', {url:'https://example.test/slow'});
    navigate(t, 'https://dead.test');
    event('did-fail-load', {isMainFrame:true, errorCode:-105}); event('did-stop-loading');
    await new Promise((r) => setTimeout(r, 150));
    return t.favicon;
  }, null],
  ['An icon that arrives after going back to the new tab is there when the page returns', () => {
    const t = newTab(START, false), icon = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    navigate(t, 'https://example.test/a');
    const wv = t.wv;
    goBack();
    wv.dispatchEvent(Object.assign(new Event('page-favicon-updated'), {favicons:[icon]}));
    const start = t.favicon;
    goForward();
    return [start, t.favicon === icon];
  }, [null,true]],
  ['A crashed tab is rebuilt at the previous address', () => {
    fixture.emit('session:restore-tabs', {tabs:[{url:'https://spring.test'}]});
    const t = active(), old = t.wv;
    fixture.emit('tab:crashed', {id:old.getWebContentsId()});
    const shown = !$('#crash-pane').hidden;
    $('#crash-reload').click();
    return [shown, $('#crash-pane').hidden, old !== t.wv, t.wv.getURL()];
  }, [true, true, true, 'https://spring.test']],
  ['Safe browsing returns to the prior page and a denied override keeps the warning', async () => {
    const t = newTab('https://previous.test', false);
    fixture.emit('safe:blocked', {wcId:t.wv.getWebContentsId(), url:'https://blocked.test/', threat:'malware'});
    $('#safe-go').click();
    await Promise.resolve();
    const label = $('#safe-title').textContent;
    $('#safe-back').click();
    return [label, t.url, t.blocked, $('#safe-pane').hidden];
  }, ['Dangerous site ahead', 'https://previous.test', null, true]],
  ['Site rules persist a cookie exception and offer to reload the page', async () => {
    defaults.siteKey = 'example.test';
    const t = newTab('https://example.test', false);
    toggleSitePop(t, $('#tabs'), true);
    await Promise.resolve();
    const select = $('#site-pop [data-kind="cookies"]');
    select.value = 'block';
    select.dispatchEvent(new Event('change', {bubbles:true}));
    return [getSiteRule('example.test','cookies'), $('#site-pop').textContent.includes('Connection is secure')];
  }, ['block',true]],
  ['Download progress and final state reach both the sidebar and persisted history', () => {
    const d = {id:7, start:10, name:'paper.pdf', url:'https://example.test/paper', path:'paper.pdf', received:0, total:2048};
    fixture.emit('download:start', d);
    openSidebarView('downloads');
    fixture.emit('download:progress', {...d, received:1024, paused:true});
    const paused = $('#sb-list').textContent.includes('Paused');
    fixture.emit('download:done', {...d, received:2048, state:'completed'});
    fixture.emit('download:start', {...d, id:8, priv:true});
    const records = JSON.parse(localStorage.getItem(profileKey('downloads')));
    return [paused, records.length, records[0].id, records[0].state, $('#btn-downloads').hidden];
  }, [true,1,null,'completed',false]],
  ['A download cut midway shows Retry, continues from where it stopped and drops its file when removed', async () => {
    const d = {id:7, start:10, name:'cut.zip', url:'https://example.test/cut.zip', path:'cut.zip', received:900, total:2048};
    const row = (act) => $(`#sb-list [data-dl-act="${act}"]`);
    const calls = (name) => fixture.calls.filter((c) => c[0] === name);
    defaults.downloadResume = true;
    fixture.emit('download:start', d);
    openSidebarView('downloads');
    fixture.emit('download:done', {...d, state:'interrupted'});
    const failed = [$('#sb-list .dl-status').textContent, !!row('retry')];
    downloadsList.load(); // as a window opened after the failure sees it: without the download's id
    row('retry').click(); await new Promise((r) => setTimeout(r));
    const again = [downloadsList.items.length, downloadsList.items[0].state, !!row('pause'), calls('downloadResume')[0][1], calls('downloadRetry').length];
    fixture.emit('download:done', {...d, state:'interrupted'});
    fixture.emit('download:progress', {...d, received:1000}); // tried again from another window
    const followed = !!row('pause');
    fixture.emit('download:done', {...d, state:'interrupted'});
    row('remove').click();
    const removed = [downloadsList.items.length, calls('downloadCancel').map((c) => c[1])];
    defaults.downloadResume = false; // nothing left to continue: downloads again from the start
    fixture.emit('download:start', {...d, id:8});
    fixture.emit('download:done', {...d, id:8, state:'interrupted'});
    row('retry').click(); await new Promise((r) => setTimeout(r));
    return [failed, again, followed, removed, calls('downloadRetry').map((c) => c[1])];
  }, [['Failed',true],[1,'progressing',true,'dl-7-10',0],true,[0,['dl-7-10']],['https://example.test/cut.zip']]],
  ['Media controls hide another private tab and target the selected player', () => {
    fixture.emit('media:list', [{wcId:1,title:'Public',url:'https://radio.test',playing:true,actions:['nexttrack']}, {wcId:2,priv:true,title:'Private'}]);
    $('#btn-media').click();
    const titles = $$('.md-title').map(e => e.textContent);
    $('#media-pop [data-act="nexttrack"]').click();
    fixture.emit('media:list', []);
    return [titles, fixture.calls.find(c => c[0] === 'mediaControl'), $('#btn-media').hidden];
  }, [['Public'],['mediaControl',1,'nexttrack'],true]],
  ['Screen picker requires a selection and sends the chosen source and audio flag', async () => {
    fixture.emit('share:pick', {id:4,origin:'https://meet.test',audio:true});
    const disabled = $('#share-go').disabled;
    fixture.emit('share:sources', {id:4,sources:[{type:'screen',id:'screen:1',name:'Main'}]});
    await Promise.resolve();
    $('#share-grid [data-src]').click();
    $('#share-audio').checked = true;
    $('#share-go').click();
    fixture.emit('share:started',{id:4,origin:'https://meet.test',wcId:1,what:'screen'});
    fixture.emit('share:ended',{id:4});
    return [disabled,fixture.calls.find(c => c[0] === 'shareChoice'),share.active.size];
  }, [true,['shareChoice',4,{source:'screen:1',audio:true}],0]],
  ['Reader preferences persist across opening and closing an article', async () => {
    defaults['reader.open'] = {active:true};
    const t = newTab('https://news.test', false);
    fixture.emit('reader:state',{id:t.wv.getWebContentsId(),available:true,active:false,host:'news.test'});
    await openReader(t);
    await openReaderPop($('#tabs'));
    await setReader({font:'georgia',theme:'sepia'});
    const selected = $('#reader-pop [data-font="georgia"]').classList.contains('on');
    await closeReader(t);
    return [selected, settings.reader.theme, t.reader.active];
  }, [true,'sepia',false]],
  ['Autofill retains the editor on invalid input and closes after a successful save', async () => {
    openAfEditor('card');
    defaults['af.saveCard'] = 'invalid';
    await saveAfEditor();
    const retained = afState.editing.kind;
    defaults['af.saveCard'] = true;
    await saveAfEditor();
    openAfEditor('address');
    $('#af-form [data-f="city"]').value = ' Town ';
    defaults['af.saveAddress'] = true;
    await saveAfEditor();
    return [retained, afState.editing, fixture.calls.find(c => c[0] === 'af.saveAddress')[1].city];
  }, ['card',null,'Town']],
  ['Passwords render saved accounts and dismiss a superseded save offer', async () => {
    defaults['pw.list'] = {entries:[{id:'a',host:'site.test',username:'Alex',origin:'https://site.test'}],never:['https://never.test'],encryption:true};
    await openPasswordSheet();
    const account = $('#pw-sheet').textContent.includes('Alex');
    for (const id of [1,2]) fixture.emit('pw:offer-save',{id,host:'site.test',username:'Alex'});
    closeBubble();
    return [account,fixture.calls.filter(c => c[0] === 'pw.answer').map(c => c.slice(1))];
  }, [true,[[1,'dismiss'],[2,'dismiss']]]],
  ['An idle background tab releases its webview and retains its restore token', async () => {
    defaults.tabSuspendInfo = {kb:8192};
    defaults.tabStash = 'stored';
    const t = newTab('https://idle.test', false);
    newTab();
    t.lastSeen = t.created = 1;
    settings.memorySaver = true;
    await saver.tick();
    const note = suspendedNote(t);
    const saved = t.restore;
    activate(t.id);
    return [note.includes('8 MB'),saved,t.wv.getAttribute('src')];
  }, [true,'stored','about:blank#kona-restore-stored']],
  ['Importing selected browser data merges history and replaces default bookmarks', async () => {
    defaults.importSources = [{id:'work',browser:'Chrome',profile:'Work'}];
    defaults.importRead = {bookmarks:[{id:'a',url:'https://atlas.test',title:'Atlas'}],bookmarkCount:1,history:{visits:[],searches:[]},addresses:[],extensions:[],errors:[]};
    await openImport();
    await runImport();
    return [imp.phase,bookmarks.all().map(b => b.title),$('#imp-body').textContent.includes('1')];
  }, ['done',['Atlas'],true]],
];
