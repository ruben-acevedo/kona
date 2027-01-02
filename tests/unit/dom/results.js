'use strict';
// The page side of hidden sites (preload/page-results.js), on a page of results of fixture.test (page-fixture.js).
module.exports = [
  ['A hidden site leaves the results before they are painted, also the ones that arrive later, and comes back at once', async () => {
    const res = (id, url) => `<div class="res" id="${id}"><div class="title"><a href="${url}">${id}</a></div></div>`;
    const seen = () => [...document.querySelectorAll('.res')].filter(e => e.checkVisibility()).map(e => e.id);
    const box = document.body.appendChild(document.createElement('main'));
    box.innerHTML = res('a', 'https://a.test/?u=https://pin.test/') + res('b', 'https://br.pin.test/x') + res('c', 'https://notpin.test/');
    await 0; // the observer's turn comes before any painting
    const first = seen();
    box.insertAdjacentHTML('beforeend', res('d', 'https://pin.test/') + res('e', 'https://e.test/')); await 0;
    const later = seen();
    document.querySelector('#e a').href = 'https://pin.test/late'; await 0;
    const changed = seen();
    fixture.hidden = []; fixture.receive('results:changed');
    const undone = [seen(), [...document.querySelectorAll('.res')].every(e => e.getAttributeNames().join() === 'class,id')];
    fixture.hidden = ['a.test']; fixture.receive('results:changed');
    return [first, later, changed, undone, seen()];
  }, [['a', 'c'], ['a', 'c', 'e'], ['a', 'c'], [['a', 'b', 'c', 'd', 'e'], true], ['b', 'c', 'd', 'e']], 'page-results.js'],
  ['The site of a result is read through the engine’s own redirects and from the address written on it', async () => {
    const box = document.body.appendChild(document.createElement('main'));
    box.innerHTML = `<div class="res" id="redirect"><div class="title"><a href="/url?sa=t&url=https%3A%2F%2Fpin.test%2Fx">x</a></div></div>
      <div class="res" id="cite"><div class="title"><a href="#">x</a></div><cite>https://www.pin.test › ideas</cite></div>
      <div class="res" id="name"><div class="title"><a href="#">x</a></div><cite>Pin · 3 days ago</cite></div>
      <div class="res" id="idn"><div class="title"><a href="/goto?url=CAES">x</a></div><cite>https://www.pín.test › a</cite></div>
      <div class="thumb" id="picture"><a href="/imgres?q=a&imgurl=https://cdn.test/a.jpg&imgrefurl=https://pin.test/a">x</a></div>
      <div class="res" id="none"></div>`;
    fixture.hidden = ['pin.test', 'xn--pn-nja.test']; fixture.receive('results:changed');
    await 0;
    return [...document.querySelectorAll('.res, .thumb')].filter(e => e.checkVisibility()).map(e => e.id);
  }, ['name', 'none'], 'page-results.js'],
  ['A hidden result goes whole, and what only holds results goes when all of them do', async () => {
    const thumb = (id, host) => `<div class="thumb" id="${id}"><a href="https://${host}/">x</a></div>`;
    document.body.appendChild(document.createElement('main')).innerHTML = `
      <div class="res" id="whole"><div class="title"><a href="https://pin.test/">x</a></div>${thumb('w1', 'b.test')}</div>
      <div class="res" id="other"><div class="title"><a href="https://b.test/">x</a></div>${thumb('o1', 'pin.test')}</div>
      <div class="res" id="outer"><div class="res" id="in1"><div class="title"><a href="https://pin.test/">x</a></div></div><div class="res" id="in2"><div class="title"><a href="https://b.test/">x</a></div></div></div>
      <div class="res" id="shell"><div class="res" id="in3"><div class="title"><a href="https://pin.test/">x</a></div></div></div>
      <div class="group" id="unknown">Images${thumb('u1', 'pin.test')}<div class="new"><a href="https://b.test/">x</a></div></div>
      <div class="group" id="own">Images${thumb('n1', 'pin.test')}<a href="https://support.fixture.test/">About</a><a href="/?q=more">More</a></div>
      <div class="group" id="mixed">Images${thumb('m1', 'pin.test')}${thumb('m2', 'b.test')}</div><div class="group" id="all">Images${thumb('a1', 'pin.test')}</div><div class="group" id="none">Text</div>`;
    await 0;
    return [...document.querySelectorAll('.res, .thumb, .group')].filter(e => e.checkVisibility()).map(e => e.id);
  }, ['other', 'outer', 'in2', 'unknown', 'mixed', 'm2', 'none'], 'page-results.js'],
  ['With masked links, the site is known by its icon, or by its name, which the other results tie to its address', async () => {
    const masked = '<a href="/goto?url=CAESbAHE">x</a>';
    fixture.hidden = [];
    document.body.appendChild(document.createElement('main')).innerHTML = `
      <div class="thumb" id="named">${masked}<b class="name">Pin</b></div>
      <div class="thumb" id="icon">${masked}<img data-src="https://icons.test/v2?url=https://br.pin.test&size=24"></div>
      <div class="res" id="cite"><div class="title">${masked}</div><cite>https://br.pin.test › a</cite><b class="name">Pin</b><a class="more" href="/goto?url=CAESother">x</a><a class="own" href="/?q=x">x</a></div>
      <div class="res" id="social"><div class="title">${masked}</div><cite>3 followers</cite><b class="name">Pin · someone</b></div>
      <div class="res" id="alone"><div class="title">${masked}</div><b class="name">U.S. News</b></div>
      <div class="group" id="tiles"><div class="thumb" id="tile">${masked}<b class="name">Pin</b></div><div class="new">${masked}</div></div>
      <div class="thumb" id="late">${masked}<img></div>`;
    await 0;
    const at = sel => { konaResultClick(document.querySelector(sel)); return Object.values(fixture.calls.at(-1)[1]).join(); };
    const clicks = ['#named a', '#icon a', '#cite .title a', '#cite .more', '#cite .own', '#social a', '#alone a'].map(at);
    fixture.hidden = ['pin.test', 'u.com']; fixture.receive('results:changed');
    const seen = () => [...document.querySelectorAll('.res, .thumb, .group')].filter(e => e.checkVisibility()).map(e => e.id);
    const before = seen();
    document.querySelector('#late img').src = 'https://icons.test/v2?url=https://pin.test'; await 0; // the icon arrives after its result
    return [clicks, before, seen()];
  }, [[',br.pin.test', ',br.pin.test', ',br.pin.test', ',br.pin.test', 'fixture.test,br.pin.test', ',br.pin.test', ','], ['alone', 'tiles', 'late'], ['alone', 'tiles']], 'page-results.js'],
  ['A name two sites share tells neither, and a result with no address anywhere stays', async () => {
    const res = (id, cite) => `<div class="res" id="${id}"><div class="title"><a href="/goto?url=CAES">x</a></div>${cite ? `<cite>${cite}</cite>` : ''}<b class="name">Pin</b></div>`;
    const box = document.body.appendChild(document.createElement('main'));
    const seen = () => [...document.querySelectorAll('.res')].filter(e => e.checkVisibility()).map(e => e.id);
    box.innerHTML = res('name'); await 0; const alone = seen();
    box.insertAdjacentHTML('beforeend', res('com', 'https://pin.test › a')); await 0; const learned = seen();
    box.insertAdjacentHTML('beforeend', res('uk', 'https://pin.co.test › a')); await 0; const shared = seen();
    konaResultClick(document.querySelector('#name a'));
    return [alone, learned, shared, fixture.calls.at(-1)[1].hosts];
  }, [['name'], [], ['name', 'uk'], ['pin.test', 'pin.co.test']], 'page-results.js'],
  ['Another kind of page of the engine, opened without loading, keeps everything', async () => {
    history.pushState(0, '', '/?udm=7');
    const box = document.body.appendChild(document.createElement('main'));
    const res = '<div class="res"><div class="title"><a href="https://pin.test/">x</a></div></div>';
    box.innerHTML = res; await 0;
    const other = box.firstChild.checkVisibility();
    history.pushState(0, '', '/?udm=14'); box.insertAdjacentHTML('beforeend', res); await 0;
    return [other, box.firstChild.checkVisibility()];
  }, [true, false], 'page-results.js'],
  ['The right click tells the result and the link there, and nothing outside a result', async () => {
    fixture.hidden = [];
    const box = document.body.appendChild(document.createElement('main'));
    box.innerHTML = `<a id="out" href="https://x.test/">x</a><div class="res"><div class="title"><a id="in" href="https://br.pin.test/a"><b>x</b></a></div>
      <a id="own" href="https://translate.fixture.test/">x</a><p id="text">x</p></div>`;
    await 0;
    // only a real click counts: what the page makes up is not listened to
    document.querySelector('#in').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    const faked = fixture.calls.filter(c => c[0] === 'results:clicked').length;
    const at = sel => { konaResultClick(document.querySelector(sel)); return fixture.calls.at(-1)[1]; };
    return [faked, at('#in b'), at('#own'), at('#text'), at('#out')];
  }, [0, { link: 'br.pin.test', hosts: ['br.pin.test'] }, { link: 'translate.fixture.test', hosts: ['br.pin.test'] }, { link: '', hosts: ['br.pin.test'] }, null], 'page-results.js'],
  ['A result’s menu hides its site, Undo brings it back, and Settings adds, refuses and removes', async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    settings.hiddenSites = [];
    const t = newTab('https://www.google.com/search?q=a', false); activate(t.id);
    const menu = (resultSite) => { closeMenu(); fixture.emit('ctx:page', { id: t.wv.getWebContentsId(), params: { x: 5, y: 6, selectionText: '', linkURL: 'https://br.pinterest.com/', pageURL: t.url, resultSite } }); return ctx.items.filter(i => /from results/.test(i.label)); };
    const none = menu('').length, item = menu('pinterest.com')[0];
    item.run();
    const hidden = [item.label, [...settings.hiddenSites], $('#toast').firstChild.textContent];
    $('#toast .toast-act').click();
    const undone = [...settings.hiddenSites]; await sleep(0); const back = $('#toast').textContent;
    openSettings('geral'); await sleep(50);
    const add = async (text, answer) => { defaults.siteFromText = answer; const f = $('#hidden-site'); f.value = text; f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(50); return [$('#hidden-site').value, [...settings.hiddenSites], $('#toast').textContent]; };
    const refused = await add('nonsense', ''), added = await add('https://b.test/x', 'b.test'), twice = (await add('b.test', 'b.test'))[1];
    const saved = JSON.parse(localStorage.getItem(profileKey('settings'))).hiddenSites, sent = fixture.calls.filter(c => c[0] === 'setPrefs').at(-1)[2].hiddenSites;
    $('#hidden-list [data-site="b.test"]').click(); await sleep(50);
    return { none, hidden, undone, back, refused, added, twice, saved, sent: [...sent], left: [settings.hiddenSites.length, $('#hidden-list').textContent] };
  }, { none: 0, hidden: ['Hide pinterest.com from results', ['pinterest.com'], 'pinterest.com is hidden from your search results'], undone: [], back: 'pinterest.com shows in your search results again', refused: ['nonsense', [], 'Type a site’s address, like pinterest.com'],
    added: ['', ['b.test'], 'b.test is hidden from your search results'], twice: ['b.test'], saved: ['b.test'], sent: ['b.test'], left: [0, 'No sites yet.'] }],
  ['A site that could not be saved is not said to be hidden', async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    settings.hiddenSites = ['a.test']; openSettings('geral'); await sleep(50);
    const save = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('full'); };
    hideSite('b.test'); const menu = [[...settings.hiddenSites], $('#toast').textContent];
    defaults.siteFromText = 'b.test'; $('#hidden-site').value = 'b.test'; await submitHiddenSite();
    Storage.prototype.setItem = save;
    return [menu, [...settings.hiddenSites], $('#hidden-site').value, /hidden from/.test($('#toast').textContent)];
  }, [[['a.test'], 'Couldn’t save: the image is too large'], ['a.test'], 'b.test', false]],
  ['A private window hides on top of the profile’s list and saves nothing', () => {
    settings.hiddenSites = ['a.test']; library.isPrivate = () => true;
    hideSite('b.test');
    const during = [hiddenSites(), [...settings.hiddenSites], fixture.calls.filter(c => c[0] === 'setPrivateHiddenSites').at(-1)[2]];
    showSite('b.test');
    return [...during, hiddenSites()];
  }, [['a.test', 'b.test'], ['a.test'], ['b.test'], ['a.test']]],
];
