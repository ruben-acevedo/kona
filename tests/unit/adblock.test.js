'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const ghostery = require('@ghostery/adblocker'); // the real engine, on a handful of known filters
const linkSkip = require('../../main/security/link-skip');
const { load } = require('./helpers');
const { compare, report, REVIEWED } = require('../../scripts/adblock-lists'); // the weekly check of the lists Brave uses

const FILTERS = `
||ads.test^
||redir.test/a.js$script,redirect=noopjs
||news.test^$removeparam=track
news.test##.site-ad
##.generic-ad
news.test##h2:has-text(Sponsored)
news.test##.gone:remove()
news.test##+js(mark, one%)
news.test##+js(mark, two)
frame.test##+js(mark, framed)
`;
const RESOURCES = JSON.stringify({
  redirects: [{ name: 'noop.js', aliases: ['noopjs'], body: '(function(){})();', contentType: 'application/javascript' }],
  // declares a class, like several of uBlock's scriptlets: two of them in one page must not collide
  scriptlets: [{ name: 'mark.js', aliases: [], body: 'function mark(a){ class JSONPath {} self.marks.push(a); if (a === "two") throw new Error("boom"); }', dependencies: [] },
    // one of uBlock's "trusted" scriptlets: only uBlock's own lists may use them
    { name: 'risky.js', aliases: ['rk.js'], requiresTrust: true, body: 'function risky(a){ self.marks.push(a); }', dependencies: [] }],
});
function engineBytes() {
  const e = ghostery.FiltersEngine.parse(FILTERS, { loadExtendedSelectors: true, loadPreprocessors: true });
  e.updateResources(RESOURCES, '1');
  return Buffer.from(e.serialize());
}
const BIN = require('node:path').join('ud', 'adblock', 'engine.bin');
const CATALOGUE = require('../../main/security/adblock-lists.json'); // Kona's catalogue of lists, the real one

function setup({ saved = true, key = '', age = 0, build = 'ok', language = 'pt-BR', missing = [], packaged = true, lists = 'repository' } = {}) {
  const files = new Map(saved ? [[BIN, engineBytes()], [`${BIN}.skip`, JSON.stringify(['||skip.test/go?$doc,urlskip=?to'])], ...(key ? [[`${BIN}.key`, key]] : [])] : []);
  // the selectors library, reduced to what the page-side runner asks of it
  const lib = 'module.exports = { querySelectorAll: (root, ast) => root.query(ast), handlePseudoDirective: (el, d) => { el.acted = d.name; } };';
  const fs = { readFileSync: () => lib, promises: {
    stat: async (f) => { if (!files.has(f)) throw new Error('ENOENT'); return { mtimeMs: Date.now() - age }; },
    readFile: async (f) => { if (!files.has(f)) throw new Error('ENOENT'); return files.get(f); },
    writeFile: async (f, d) => { files.set(f, d); } } };
  const forks = [], ipc = {}, tabs = [], warns = [];
  const app = Object.assign(new EventEmitter(), { isPackaged: packaged, getPath: () => 'ud', getPreferredSystemLanguages: () => ['pt-BR', 'en-US'] });
  const utilityProcess = { fork(file) {
    const child = Object.assign(new EventEmitter(), { killed: false, kill() { child.killed = true; },
      postMessage(m) { // the build, as adblock-build.js answers it
        forks.push({ file, m, blocking: !!mod.block({ id: 1, url: 'https://ads.test/a.js', resourceType: 'script', frame: { url: 'https://news.test/', parent: null } }) });
        if (build === 'ok') files.set(m.file, engineBytes());
        setImmediate(() => child.emit('message', build === 'ok' ? { ok: true, filters: 9, missing, lists } : { ok: false, error: 'offline' }));
      } });
    setImmediate(() => child.emit('spawn'));
    return child;
  } };
  const frames = new Map();
  const mod = load('main/security/adblock.js', {
    fs, '@ghostery/adblocker': ghostery, '../paths': { preload: (n) => `preload/${n}` }, '../i18n': { currentLanguage: () => language }, './adblock-lists.json': CATALOGUE, './link-skip': linkSkip,
    electron: { app, utilityProcess, webFrameMain: { fromId: (p, r) => frames.get(`${p}:${r}`) },
      ipcMain: { on: (c, fn) => { ipc[c] = fn; }, handle: (c, fn) => { ipc[c] = fn; } } },
  }, { console: { warn: (...a) => warns.push(a.join(' ')) }, setInterval() { return 1; }, setTimeout, clearTimeout, Response, Buffer, URL });
  const tab = (url = 'https://news.test/') => {
    const wc = Object.assign(new EventEmitter(), { url, getType: () => 'webview', getURL: () => wc.url, sent: [], isolated: [],
      send: (...a) => wc.sent.push(a), executeJavaScriptInIsolatedWorld: async (...a) => { wc.isolated.push(a); } });
    app.emit('web-contents-created', {}, wc);
    tabs.push(wc);
    return wc;
  };
  const start = (wc, url = wc.url) => { const e = { sender: wc }; ipc['adblock:start'](e, url); return e.returnValue; };
  return { mod, files, forks, ipc, frames, tab, start, warns };
}
const req = (wc, url, resourceType = 'script') => ({ id: 1, url, resourceType, webContents: wc, webContentsId: 1, frame: { url: wc.getURL(), parent: null } });

test('A saved engine made from the same lists is used as is; a missing, old or differently made one is rebuilt in the utility process; without lists requests pass', async () => {
  const first = setup({ saved: false });
  await first.mod.start();
  assert.equal(first.forks.length, 1);
  assert.match(first.forks[0].file, /adblock-build\.js$/);
  const m = first.forks[0].m;
  assert.equal(m.file, BIN);
  assert.ok(m.own.length > 4 && m.others.length === 3 && [...m.others, ...m.optional].every((urls) => urls.length > 1) && m.catalog.length > 1 && m.extra.includes('||html-load.com^'));
  // Brave's: the build can do without one that is gone, and the weekly check of Brave's lists knows them as the ones Kona uses
  const braves = Object.keys(REVIEWED).filter((url) => url.includes('/brave/adblock-lists/') && REVIEWED[url] === 'used');
  assert.deepEqual(m.optional.map(([url]) => url).sort(), braves.sort());
  assert.equal(braves.length, 4);
  assert.deepEqual(m.languages, ['en', 'pt']); // Kona's language and the system's, for the regional lists
  // an installed Kona reads the catalogue again from the repository (two mirrors of the same file); a development copy keeps to its own
  assert.ok(m.remote.length === 2 && m.remote.every((url) => /\/kona(\/|@)main\/main\/security\/adblock-lists\.json$/.test(url)));
  assert.equal(m.about, undefined);
  const dev = setup({ saved: false, packaged: false });
  await dev.mod.start();
  assert.deepEqual([dev.forks[0].m.remote, dev.forks[0].m.own], [[], m.own]);
  assert.deepEqual(first.mod.block(req(first.tab(), 'https://ads.test/a.js')), { cancel: true });
  const key = first.files.get(`${BIN}.key`); // what the engine was made from
  assert.match(key, /^[0-9a-f]{40}$/);

  const fresh = setup({ key });
  assert.equal(fresh.mod.block(req(fresh.tab(), 'https://ads.test/a.js')), null); // not loaded yet
  await fresh.mod.start();
  assert.equal(fresh.forks.length, 0);
  assert.deepEqual(fresh.mod.block(req(fresh.tab(), 'https://ads.test/a.js')), { cancel: true });

  // a day old; made by a Kona with other lists (no key); another language in use: rebuilt, and the saved one blocks meanwhile
  for (const t of [setup({ key, age: 2 * 24 * 3600 * 1000 }), setup(), setup({ key, language: 'es' })]) {
    await t.mod.start();
    assert.deepEqual(t.forks.map((f) => f.blocking), [true]);
    assert.notEqual(t.files.get(`${BIN}.key`), '');
    assert.deepEqual(t.mod.block(req(t.tab(), 'https://ads.test/a.js')), { cancel: true });
  }
  const spanish = setup({ key, language: 'es' });
  await spanish.mod.start();
  assert.deepEqual(spanish.forks[0].m.languages, ['en', 'es', 'pt']);
  assert.notEqual(spanish.files.get(`${BIN}.key`), key);

  const offline = setup({ saved: false, build: 'fails' });
  await offline.mod.start();
  assert.equal(offline.mod.block(req(offline.tab(), 'https://ads.test/a.js')), null);
  assert.equal(offline.files.has(`${BIN}.key`), false);
  assert.match(offline.warns.join(), /lists not updated: offline/);

  const partial = setup({ saved: false, missing: ['https://pt/list'] }); // a list was left out of the build: said, and the rest is used
  await partial.mod.start();
  assert.match(partial.warns.join(), /lists left out.*https:\/\/pt\/list/);
  assert.ok(!partial.warns.join().includes('catalogue'));
  const refused = setup({ saved: false, lists: 'refused' }); // the repository's catalogue was not one this Kona accepts: said
  await refused.mod.start();
  assert.match(refused.warns.join(), /catalogue of lists in Kona's repository is not one this Kona accepts/);
  assert.deepEqual(partial.mod.block(req(partial.tab(), 'https://ads.test/a.js')), { cancel: true });
});

test('Requests: cancelled (images and frames collapse), answered with a stand-in only Kona can ask for, or cleaned of tracking parameters', async () => {
  const t = setup();
  await t.mod.start();
  const wc = t.tab();
  assert.equal(t.mod.block(req(wc, 'https://cdn.test/a.js')), null);
  assert.deepEqual(t.mod.block(req(wc, 'https://ads.test/a.gif', 'image')), { cancel: true });
  assert.deepEqual(wc.sent, [['adblock:collapse', 'https://ads.test/a.gif']]);
  // pages themselves are never blocked, but lose their tracking parameters
  assert.equal(t.mod.block(req(wc, 'https://ads.test/', 'mainFrame')), null);
  assert.deepEqual(t.mod.block(req(wc, 'https://news.test/?track=1&keep=2', 'mainFrame')), { redirectURL: 'https://news.test/?keep=2' });
  // and skip a tracking redirect (uBlock's $urlskip, saved beside the engine): only pages, and after the parameters
  assert.deepEqual(t.mod.block(req(wc, 'https://skip.test/go?to=https%3A%2F%2Fdest.test%2Fp', 'mainFrame')), { redirectURL: 'https://dest.test/p' });
  assert.equal(t.mod.block(req(wc, 'https://skip.test/go?to=https%3A%2F%2Fdest.test%2Fp', 'image')), null);

  const { redirectURL } = t.mod.block(req(wc, 'https://redir.test/a.js'));
  assert.match(redirectURL, /^kona-stub:\/\/[0-9a-f]{24}\/noop\.js$/);
  let handler;
  const ses = { registerPreloadScript(p) { ses.preload = p; }, protocol: { handle(scheme, fn) { ses.scheme = scheme; handler = fn; } } };
  t.mod.attach(ses); t.mod.attach(ses);
  assert.deepEqual([ses.scheme, ses.preload.filePath], ['kona-stub', 'preload/page-adblock.js']);
  const ok = handler({ url: redirectURL });
  assert.deepEqual([ok.status, ok.headers.get('content-type'), await ok.text()], [200, 'application/javascript', '(function(){})();']);
  assert.equal(handler({ url: 'kona-stub://guess/noop.js' }).status, 404); // a page can't probe for the blocker
  assert.equal(handler({ url: redirectURL.replace('noop.js', 'other.js') }).status, 404);
});

test('Page start: nothing where blocking is off; else the site CSS, the scriptlets as one safe script, and the procedural filters', async () => {
  const t = setup();
  let on = true;
  t.mod.init((_wc, url) => on && !url.includes('allowed.test'));
  const wc = t.tab();
  assert.equal(t.start(wc), null); // engine not loaded
  await t.mod.start();
  assert.equal(t.start(t.tab('https://allowed.test/'), 'https://allowed.test/'), null);
  assert.equal(t.start(wc, 'file:///x.html'), null);
  // an AMP page goes to its original only where blocking is on
  const amp = (tab, url) => { const e = { sender: tab }; t.ipc['adblock:amp'](e, url, 'https://news.test/story', ''); return e.returnValue; };
  assert.equal(amp(t.tab('https://allowed.test/amp'), 'https://allowed.test/amp'), false);
  assert.equal(amp(wc, 'https://news.test/amp/story'), true);

  const r = t.start(wc);
  assert.match(r.css, /\.site-ad/);
  // what the lists hide is marked for the page side, which collapses the boxes left empty around it
  assert.match(r.mark, /^--k[0-9a-f]{12}$/);
  assert.ok(r.css.includes(`display: none !important; ${r.mark}: 1;`) && !/display: none !important; *}/.test(r.css));
  assert.ok(r.shield.includes('html-load.com'));
  // both scriptlets run in one scope: same class twice, a lone "%" in an argument, one that throws, nothing left in the globals
  const page = vm.createContext({ marks: [] }); page.self = page;
  vm.runInContext(r.script, page);
  assert.deepEqual(page.marks, ['one%', 'two']);
  assert.deepEqual([typeof page.mark, typeof page.JSONPath, typeof page.scriptletGlobals], ['undefined', 'undefined', 'undefined']);
  // :has-text() and :remove() can't be CSS: they go to the preload's world, with the selectors library
  assert.equal(wc.isolated.length, 1);
  assert.equal(wc.isolated[0][0], 999);
  const el = () => { const e = { attrs: new Set(), setAttribute: (a) => e.attrs.add(a), removeAttribute: (a) => e.attrs.delete(a) }; return e; };
  const [ad, gone] = [el(), el()];
  let now = { 'has-text': [ad], gone: [gone] };
  const timers = [], observers = [];
  const dom = vm.createContext({ setTimeout: (fn) => timers.push(fn), MutationObserver: class { constructor(fn) { observers.push(fn); } observe() {} },
    document: { documentElement: { query: (ast) => { const hit = Object.keys(now).find((k) => JSON.stringify(ast).includes(k)); if (!hit) throw new Error('bad selector'); return now[hit]; } } } });
  vm.runInContext(wc.isolated[0][1][0].code, dom);
  timers.shift()(); // the first pass
  assert.equal(ad.attrs.size, 1); // hidden by the attribute the engine's CSS knows
  assert.match(r.css, new RegExp(`\\[${[...ad.attrs][0]}\\]`));
  assert.deepEqual([gone.acted, gone.attrs.size], ['remove', 0]);
  now = { 'has-text': [] }; // the page changed: no longer a match, and one selector now fails
  observers[0](); observers[0](); // many changes, one pass
  assert.equal(timers.length, 1);
  timers.shift()();
  assert.equal(ad.attrs.size, 0);
  assert.equal(t.start(t.tab('https://plain.test/'), 'https://plain.test/').script, '');

  // generic rules arrive as their classes show up
  assert.match(await t.ipc['adblock:dom']({ sender: wc }, 'https://news.test/', { classes: ['generic-ad'], ids: [], hrefs: [] }), /\.generic-ad[^}]*--k[0-9a-f]{12}: 1;/);
  assert.equal(await t.ipc['adblock:dom']({ sender: wc }, 'https://news.test/', { classes: ['other'], ids: [], hrefs: [] }), '');
  on = false;
  assert.equal(await t.ipc['adblock:dom']({ sender: wc }, 'https://news.test/', { classes: ['generic-ad'], ids: [], hrefs: [] }), '');
});

test('Tabs: Ad-Shield\'s "turn your blocker off" navigation is stopped, and sub-frames get their scriptlets', async () => {
  const t = setup();
  let on = true;
  t.mod.init(() => on);
  await t.mod.start();
  const wc = t.tab();
  const go = (url) => { const e = { url, prevented: false, preventDefault() { e.prevented = true; } }; wc.emit('will-navigate', e, url); return e.prevented; };
  assert.equal(go('https://report.error-report.com/modal?x'), true);
  assert.equal(go('https://news.test/other'), false);

  const ran = [];
  t.frames.set('7:3', { executeJavaScript: async (code) => { ran.push(code); } });
  wc.emit('did-frame-navigate', {}, 'https://frame.test/embed', 200, 'OK', false, 7, 3);
  assert.equal(ran.length, 1);
  const frame = vm.createContext({ marks: [] }); frame.self = frame;
  vm.runInContext(ran[0], frame);
  assert.deepEqual(frame.marks, ['framed']);
  wc.emit('did-frame-navigate', {}, 'https://frame.test/', 200, 'OK', true, 7, 3); // the tab itself: the preload's job
  wc.emit('did-frame-navigate', {}, 'https://plain.test/', 200, 'OK', false, 7, 3); // nothing for that frame
  on = false;
  wc.emit('did-frame-navigate', {}, 'https://frame.test/embed', 200, 'OK', false, 7, 3);
  assert.equal(ran.length, 1);
  assert.equal(go('https://report.error-report.com/modal?x'), false);
});

/* ───────────── The build (adblock-build.js, in the utility process) ───────────── */
const LIST = FILTERS + '! padding\n'.repeat(300); // a real list is never tiny
const RES = RESOURCES + ' '.repeat(50000);
// uBlock Origin's catalogue, reduced: what isn't regional or has no language is never asked for
const CATALOG = JSON.stringify({
  'assets.json': { content: 'internal', contentURL: ['https://cat/assets.json'] },
  easylist: { content: 'filters', group: 'ads', lang: 'pt', contentURL: 'https://nope/easylist' },
  'spa-1': { content: 'filters', group: 'regions', lang: 'es pt', contentURL: 'https://pt/list' },
  'DEU-0': { content: 'filters', group: 'regions', lang: 'de', contentURL: ['https://de/list', 'assets/local.txt'] },
  'RUS-0': { content: 'filters', group: 'regions', lang: 'ru', contentURL: 'https://ru/origin', cdnURLs: ['https://ru/cdn'] },
  'RUS-1': { content: 'filters', group: 'regions', contentURL: 'https://ru/counters' },
}) + ' '.repeat(2000);
function builder(answers) {
  const files = new Map(), posted = [], asked = [];
  let onMessage;
  const fs = { promises: { mkdir: async () => {}, writeFile: async (f, d) => { files.set(f, d); },
    rename: async (a, b) => { files.set(b, files.get(a)); files.delete(a); } } };
  const net = { fetch: async (url) => {
    asked.push(url);
    if (!(url in answers)) throw new Error('offline');
    const a = answers[url];
    return { ok: typeof a === 'string', status: typeof a === 'string' ? 200 : a, text: async () => a };
  } };
  load('main/security/adblock-build.js', { fs, electron: { net }, '@ghostery/adblocker': ghostery, './link-skip': linkSkip },
    { process: { parentPort: { once: (_e, fn) => { onMessage = fn; }, postMessage: (m) => posted.push(m) } }, AbortSignal });
  const run = (over = {}) => onMessage({ data: { file: BIN, own: [['https://a/list', 'https://b/list', 'https://c/list']], others: [], catalog: ['https://cat/assets.json'], languages: ['en'],
    resources: RES, extra: '||shield.test^', config: { loadExtendedSelectors: true, loadPreprocessors: true }, minFilters: 5, ...over } });
  const engine = () => ghostery.FiltersEngine.deserialize(files.get(BIN));
  return { run, files, posted, asked, engine };
}
const match = (engine, url) => engine.match(ghostery.Request.fromRawDetails({ url, type: 'script', sourceUrl: 'https://news.test/' }));
const scriptsFor = (engine, host) => engine.getCosmeticsFilters({ url: `https://${host}/`, hostname: host, domain: host, getBaseRules: false, getExtendedRules: false,
  getRulesFromDOM: false, getRulesFromHostname: true, getInjectionRules: true }).scripts.join('\n');

test('The build takes the first mirror that answers with a list, adds the scriptlets and saves the engine whole', async () => {
  // the first mirror is down, the second answers with a web page (a captive portal), the third has the list
  const t = builder({ 'https://a/list': 503, 'https://b/list': '<html>' + 'x'.repeat(3000), 'https://c/list': LIST, 'https://cat/assets.json': CATALOG });
  await t.run();
  assert.deepEqual(t.asked.filter((u) => u.includes('list')), ['https://a/list', 'https://b/list', 'https://c/list']); // English: no regional list
  assert.deepEqual(t.posted, [{ ok: true, filters: 11, skips: 0, missing: [], lists: 'app' }]); // nowhere to read the catalogue again: the app's own
  assert.deepEqual([...t.files.keys()], [`${BIN}.skip`, BIN]); // written under another name first: never a half-written engine
  const engine = t.engine();
  assert.equal(match(engine, 'https://ads.test/a.js').match, true);
  assert.equal(match(engine, 'https://shield.test/a.js').match, true); // Kona's own rules go in
  assert.equal(match(engine, 'https://redir.test/a.js').redirect.filename, 'noop.js'); // and uBlock's resources
  assert.ok(!t.asked.some((u) => /res/.test(u))); // the scriptlets come with the app: never downloaded
});

test("The build adds the regional lists of the person's languages, and only uBlock's own lists get its trusted scriptlets", async () => {
  const pad = '! padding\n'.repeat(300);
  const answers = { 'https://r/res': RES, 'https://cat/assets.json': CATALOG,
    'https://a/list': `${LIST}news.test##+js(risky, own)\n||own.test/go?$doc,urlskip=?to\n`,
    'https://o/list': `||other.test^\n||other.test/go?$doc,urlskip=?to\nnews.test##+js(rk, other)\nnews.test##+js(mark, three)\n${pad}`
      + 'news.test#?#.abp-box:-abp-has(.x)\nnews.test#?#.abp-text:-abp-contains(Sponsored)\nnews.test##.adg:contains(Publicidade)\nnews.test##+js(mark, a:contains(b))\nnews.test##+js(brave-only, five)\n',
    'https://pt/list': `||regional.test^\nnews.test##+js(risky.js, regional)\nnews.test##+js(mark, four)\n${pad}`,
    'https://de/list': `||german.test^\n${pad}`, 'https://ru/origin': `||russian.test^\n${pad}` };
  const t = builder(answers);
  await t.run({ others: [['https://o/list']], languages: ['en', 'pt'] });
  assert.equal(t.posted[0].ok, true);
  assert.deepEqual(JSON.parse(t.files.get(`${BIN}.skip`)), ['||own.test/go?$doc,urlskip=?to']); // $urlskip only from uBlock's own lists, as uBlock allows it
  assert.deepEqual(t.posted[0].missing, []);
  assert.deepEqual(t.asked.filter((u) => /pt|de|ru|nope/.test(u)), ['https://pt/list']); // Portuguese only; a list outside "regions" is not chosen by language
  const engine = t.engine();
  assert.deepEqual(['other', 'regional', 'german'].map((h) => match(engine, `https://${h}.test/a.js`).match), [true, true, false]);
  const scripts = scriptsFor(engine, 'news.test');
  assert.deepEqual(['own', 'three', 'four', 'other', 'regional'].map((arg) => scripts.includes(arg)), [true, true, true, false, false]);
  // procedural filters written the Adblock Plus and AdGuard way are read too (scriptlet arguments are left as they are)
  const look = engine.getCosmeticsFilters({ url: 'https://news.test/', hostname: 'news.test', domain: 'news.test' });
  assert.match(look.styles, /\.abp-box:has\(\.x\)/);
  assert.deepEqual(look.extended.map((x) => x.ast.compound?.map((c) => c.content).join('')).filter((c) => /abp|adg/.test(c)), ['.abp-text:has-text(Sponsored)', '.adg:has-text(Publicidade)']);
  assert.match(scripts, /a:contains/);
  assert.ok(!scripts.includes('five')); // a scriptlet uBlock doesn't have: left out

  // mirrors first (the list's own server is spared), the list's address when they fail; an address inside uBlock is not one
  const more = builder(answers);
  await more.run({ languages: ['de', 'ru'] });
  assert.deepEqual(more.asked.filter((u) => /pt|de|ru|local/.test(u)), ['https://de/list', 'https://ru/cdn', 'https://ru/origin']);
  assert.deepEqual(['german', 'russian', 'regional'].map((h) => match(more.engine(), `https://${h}.test/a.js`).match), [true, true, false]);

  // a regional list that doesn't download is left out and said; the rest is built
  const { 'https://pt/list': _gone, ...without } = answers;
  const partial = builder(without);
  await partial.run({ languages: ['pt'] });
  assert.deepEqual([partial.posted[0].ok, partial.posted[0].missing], [true, ['https://pt/list']]);
  assert.equal(match(partial.engine(), 'https://ads.test/a.js').match, true);
});

test("The build takes the catalogue of lists from Kona's repository when it holds only what the app's own could, and its own otherwise", async () => {
  const pad = '! padding\n'.repeat(300);
  const U = 'https://ublockorigin.github.io/uAssets/', B = 'https://raw.githubusercontent.com/brave/adblock-lists/master/', G = 'https://raw.githubusercontent.com/ghostery/adblocker/master/';
  const good = { about: ['ignored'], own: [[`${U}own.txt`]], others: [['https://easylist.to/moved.txt']], optional: [[`${B}new.txt`]], catalog: [`${U}assets.json`], resources: [`${G}res.json`] };
  const net = { [`${U}own.txt`]: `${LIST}news.test##+js(risky, theirs)\n`, 'https://easylist.to/moved.txt': `||moved.test^\n${pad}`, [`${B}new.txt`]: `||new.test^\nnews.test##+js(risky, brave)\n${pad}`,
    [`${U}assets.json`]: CATALOG, [`${G}res.json`]: RES, 'https://a/list': LIST, 'https://o/list': `||other.test^\n${pad}`, 'https://r/res': RES, 'https://cat/assets.json': CATALOG };
  const run = async (catalogue) => {
    const t = builder({ ...net, ...(catalogue === undefined ? {} : { 'https://k/lists.json': typeof catalogue === 'string' ? catalogue : JSON.stringify(catalogue).padEnd(300) }) });
    await t.run({ own: [['https://a/list']], others: [['https://o/list']], remote: ['https://k/down', 'https://k/lists.json'] });
    return { ...t.posted[0], blocks: ['moved', 'new', 'other'].map((h) => match(t.engine(), `https://${h}.test/a.js`).match), scripts: scriptsFor(t.engine(), 'news.test') };
  };
  // the repository's catalogue is the one used: a list that moved and a new one, with no new version of Kona
  const theirs = await run(good);
  assert.deepEqual([theirs.ok, theirs.lists, theirs.blocks], [true, 'repository', [true, true, false]]);
  assert.ok(theirs.scripts.includes('theirs') && !theirs.scripts.includes('brave')); // trusted scriptlets still only for uBlock's own lists
  // nothing to read there (offline, or the file isn't in the repository yet): the app's own, and nothing to say
  const own = await run(undefined);
  assert.deepEqual([own.ok, own.lists, own.blocks], [true, 'app', [false, false, true]]);
  // a catalogue that could do more than the app's own is refused whole, and said
  const bad = {
    'a list from somewhere else': { ...good, others: [['https://evil.test/list.txt']] },
    "a trusted list that isn't uBlock's": { ...good, own: [[`${B}new.txt`]] },
    'a way out of the publisher\'s folder': { ...good, own: [['https://raw.githubusercontent.com/uBlockOrigin/../evil/repo/list.txt']] },
    'a look-alike server': { ...good, own: [['https://ublockorigin.github.io.evil.test/list.txt']] },
    "a commit of somebody's fork, asked for under uBlock's repository": { ...good, own: [['https://raw.githubusercontent.com/uBlockOrigin/uAssets/0123456789abcdef0123456789abcdef01234567/filters/filters.txt']] },
    'another branch of a mirror': { ...good, own: [['https://cdn.jsdelivr.net/gh/uBlockOrigin/uAssetsCDN@other/filters/filters.min.txt']] },
    'an encoded way out': { ...good, others: [['https://raw.githubusercontent.com/brave/adblock-lists/master/%2E%2E%2F%2E%2E%2Fevil/repo/main/list.txt']] },
    'an empty folder name': { ...good, others: [['https://easylist.to//evil.test/list.txt']] },
    'a catalogue of regional lists from somewhere else': { ...good, catalog: ['https://easylist.to/assets.json'] },
    'a plain http address': { ...good, others: [['http://easylist.to/moved.txt']] },
    'no trusted lists at all': { ...good, own: [] },
    'a list with no address': { ...good, optional: [[]] },
    'another shape': { lists: good },
    'not a catalogue': 'not json'.padEnd(300),
  };
  for (const [what, catalogue] of Object.entries(bad)) {
    const r = await run(catalogue);
    assert.deepEqual([r.ok, r.lists, r.blocks], [true, 'refused', [false, false, true]], what);
  }
  // the catalogue in this repository, the one every installed Kona will read, passes: its own addresses are asked for
  const real = builder({ 'https://k/lists.json': JSON.stringify(CATALOGUE) });
  await real.run({ remote: ['https://k/lists.json'] });
  assert.ok(real.asked.includes(CATALOGUE.own[0][0]) && !real.asked.includes('https://a/list'));
  // scriptlets named in the repository's catalogue (as older ones had) are never fetched: only the app's own run in pages
  const named = builder({ ...net, 'https://k/lists.json': JSON.stringify({ ...good, resources: ['https://evil.test/res.json'] }).padEnd(300) });
  await named.run({ own: [['https://a/list']], others: [['https://o/list']], remote: ['https://k/lists.json'] });
  assert.deepEqual([named.posted[0].ok, named.asked.includes('https://evil.test/res.json'), named.asked.includes(`${G}res.json`)], [true, false, false]);
});

test('The build goes on without an optional list that is no longer there, and waits for one whose servers do not answer', async () => {
  const pad = '! padding\n'.repeat(300);
  const base = { 'https://a/list': LIST, 'https://r/res': RES, 'https://cat/assets.json': CATALOG, 'https://o/list': `||other.test^\n${pad}` };
  const run = async (answers) => {
    const t = builder({ ...base, ...answers });
    await t.run({ own: [['https://a/list']], others: [['https://o/list']], optional: [['https://x/gone', 'https://y/gone'], ['https://x/kept']] });
    return t;
  };
  const kept = `||kept.test^\n${pad}`;
  // removed on one mirror and left as an empty stub on the other: gone, so it is left out and said
  const gone = await run({ 'https://x/gone': 404, 'https://y/gone': '! moved', 'https://x/kept': kept });
  assert.deepEqual([gone.posted[0].ok, gone.posted[0].missing], [true, ['https://x/gone']]);
  assert.deepEqual(['ads', 'other', 'kept'].map((h) => match(gone.engine(), `https://${h}.test/a.js`).match), [true, true, true]);
  // one mirror down and the other without the file, a mirror out of reach, a login page in the way: none of these says the list is gone
  for (const answers of [{ 'https://x/gone': 503, 'https://y/gone': 404 }, { 'https://x/gone': 404 }, { 'https://x/gone': 404, 'https://y/gone': '<html>sign in' }]) {
    const t = await run({ ...answers, 'https://x/kept': kept });
    assert.equal(t.posted[0].ok, false);
    assert.equal(t.files.size, 0);
  }
  // a list the build can't do without is never left out, gone or not
  const needed = await run({ 'https://o/list': 404, 'https://x/gone': kept, 'https://x/kept': kept });
  assert.deepEqual([needed.posted[0].ok, needed.files.size], [false, 0]);
  const all = await run({ 'https://x/gone': kept, 'https://x/kept': kept });
  assert.deepEqual([all.posted[0].ok, all.posted[0].missing], [true, []]);
});

test('The build keeps the saved engine when a download fails or comes back too small', async () => {
  const short = builder({ 'https://a/list': LIST, 'https://r/res': RES, 'https://cat/assets.json': CATALOG });
  await short.run({ minFilters: 100000 });
  assert.deepEqual(short.posted, [{ ok: false, error: 'only 11 filters' }]);
  assert.equal(short.files.size, 0);

  const offline = builder({ 'https://r/res': RES });
  await offline.run();
  assert.deepEqual(offline.posted, [{ ok: false, error: 'offline' }]);

  const tiny = builder({ 'https://a/list': '! nothing', 'https://r/res': RES, 'https://cat/assets.json': CATALOG });
  await tiny.run({ own: [['https://a/list']] });
  assert.match(tiny.posted[0].error, /not a list/);
  assert.equal(tiny.files.size, 0);

  // without the catalogue nobody knows which regional lists there are: the saved engine stays
  for (const catalog of [503, `not json${' '.repeat(2000)}`]) {
    const t = builder({ 'https://a/list': LIST, 'https://r/res': RES, 'https://cat/assets.json': catalog });
    await t.run();
    assert.equal(t.posted[0].ok, false);
    assert.equal(t.files.size, 0);
  }
});

/* ───────────── The weekly check of the lists Brave uses (scripts/adblock-lists.js) ───────────── */
test("The lists check tells what Brave added to its default lists, and what it took from them, since they were reviewed", () => {
  const list = (title, on, ...urls) => ({ title, default_enabled: on, sources: urls.map((url) => ({ url })) });
  const reviewed = { 'https://u/filters-(year).txt': 'used', 'https://b/kept.txt': 'used', 'https://b/moved.txt': 'used', 'https://b/android.txt': 'Android only' };
  const catalog = [list('Ads', true, 'https://u/filters-2026.txt', 'https://u/filters-2027.txt', 'https://b/refs/heads/kept.txt', 'https://b/new.txt'), list('Android', true, 'https://b/android.txt'),
    list('Regional', false, 'https://b/regional.txt'), list('Embeds', null, 'https://b/embeds.txt')]; // lists that are not on by default are not Kona's business
  const diff = compare(catalog, reviewed);
  assert.deepEqual(diff, { added: [{ url: 'https://b/new.txt', list: 'Ads' }], gone: [{ url: 'https://b/moved.txt', was: 'used' }] }); // a new year of uBlock's is not news, nor GitHub's other spelling of a branch
  assert.match(report(diff), /Added by Brave\*\*\n- `https:\/\/b\/new\.txt` \(in "Ads"\)\n\n\*\*No longer among Brave's defaults\*\*\n- `https:\/\/b\/moved\.txt` \(for Kona: used\)/);
  assert.deepEqual(compare([...catalog, list('More', true, 'https://b/moved.txt')], { ...reviewed, 'https://b/new.txt': 'used' }), { added: [], gone: [] });
  // a catalogue in another shape is an error to look into, not every list gone
  for (const odd of [[list('Regional', false, 'https://b/regional.txt')], { lists: catalog }, [], null]) assert.throws(() => compare(odd, reviewed), /no default lists/);
});

/* ───────────── The page side (preload/page-adblock.js) ───────────── */
function page(start, { mainFrame = true, protocol = 'https:', html, links = [] } = {}) {
  const calls = { css: [], js: [], dom: [], adopted: [], stored: {}, events: [] }, timers = [], listeners = {};
  let observe = null;
  const media = [];
  const ipcRenderer = { sendSync: (...a) => { calls.sync = a; return start; }, on: (c, fn) => { listeners[c] = fn; },
    invoke: async (...a) => { calls.dom.push(a); return '.late{display:none}'; } };
  const webFrame = { insertCSS: (...a) => calls.css.push(a), executeJavaScript: async (code) => { calls.js.push(code); } };
  load('preload/page-adblock.js', { electron: { ipcRenderer, webFrame } }, {
    process: { isMainFrame: mainFrame }, location: { protocol, href: 'https://news.test/a', host: 'news.test', replace: (u) => { calls.replaced = u; } },
    document: { implementation: { createHTMLDocument: () => ({ adoptNode: (n) => calls.adopted.push(n) }) }, querySelectorAll: (sel) => (sel.startsWith('link') ? links : media),
      documentElement: html, body: html && {}, referrer: '' },
    MutationObserver: class { constructor(fn) { observe = fn; } observe() {} },
    window: { addEventListener: (name) => calls.events.push(name) },
    setTimeout: (fn) => timers.push(fn), localStorage: { setItem: (k, v) => { calls.stored[k] = v; } },
  });
  const tick = async () => { while (timers.length) timers.shift()(); await new Promise((r) => setImmediate(r)); };
  return { calls, tick, media, listeners, added: (...nodes) => observe([{ type: 'childList', addedNodes: nodes }]), changed: (target) => observe([{ type: 'attributes', target }]) };
}
function el(nodeName, attrs = {}, kids = []) {
  return { nodeType: 1, nodeName, isConnected: true, src: attrs.src || '', classList: (attrs.class || '').split(' ').filter(Boolean),
    getAttribute: (a) => attrs[a] ?? null, hasAttribute: (a) => a in attrs, querySelectorAll: () => kids,
    style: { setProperty(...a) { this.set = a; } } };
}

test('Page side: an AMP page asks to go to the page it is a copy of, without a step in the history', () => {
  const start = { css: '', script: '', shield: [] };
  const canonical = { rel: 'Canonical', href: 'https://news.test/story' };
  const amp = page(start, { html: el('HTML', { amp: '' }), links: [{ rel: 'stylesheet', href: 'x.css' }, canonical] });
  assert.deepEqual(amp.calls.sync, ['adblock:amp', 'https://news.test/a', 'https://news.test/story', '']);
  assert.equal(amp.calls.replaced, 'https://news.test/story');
  assert.equal(page(start, { html: el('HTML', { '⚡': 'true' }), links: [canonical] }).calls.replaced, 'https://news.test/story');
  const plain = page(start, { html: el('HTML', { lang: 'en' }), links: [canonical] });
  assert.deepEqual([plain.calls.sync[0], plain.calls.replaced], ['adblock:start', undefined]);
  assert.equal(page(start, { html: el('HTML', { amp: 'no' }), links: [canonical] }).calls.replaced, undefined);
});

test('Page side: stays out of sub-frames, local pages and tabs where blocking is off; else CSS and scriptlets go in first', () => {
  assert.equal(page(null).calls.css.length, 0);
  assert.equal(page({ css: 'x', script: '', shield: [] }, { mainFrame: false }).calls.sync, undefined);
  assert.equal(page({ css: 'x', script: '', shield: [] }, { mainFrame: false }).calls.css.length, 0);
  assert.equal(page({ css: 'x', script: '', shield: [] }, { protocol: 'file:' }).calls.sync, undefined);
  const p = page({ css: '.ad{display:none}', script: 'scriptlets()', shield: ['html-load.com'] });
  assert.deepEqual(p.calls.sync, ['adblock:start', 'https://news.test/a']);
  assert.deepEqual(p.calls.css[0], ['.ad{display:none}', { cssOrigin: 'user' }]); // as a user style: the page's own CSS can't override it
  // the rule that collapses the boxes left empty: an attribute with a name of its own on every page
  assert.match(p.calls.css[1][0], /^\[k[a-z0-9]+\] \{ display: none !important; \}$/);
  assert.notEqual(p.calls.css[1][0], page({ css: '', script: '', shield: [] }).calls.css[0][0]);
  // the head is watched for AMP until the page is parsed; the whole page is looked at again when it is complete
  assert.deepEqual(p.calls.events, ['DOMContentLoaded', 'DOMContentLoaded', 'load']);
  assert.deepEqual(p.calls.js, ['scriptlets()']);
  assert.equal(page({ css: '', script: '', shield: [] }).calls.js.length, 0);
});

test("Page side: Ad-Shield's loader is taken away by its looks or its server, other scripts stay", () => {
  const p = page({ css: '', script: '', shield: ['html-load.com'] });
  const loader = el('SCRIPT', { 'data-sdk': 'l/1', nowprocket: '', src: 'https://unknown.test/l.js' });
  const known = el('SCRIPT', { src: 'https://cdn.html-load.com/l.js' });
  p.added(loader, known, el('SCRIPT', { src: 'https://cdn.test/app.js' }), el('SCRIPT', { nowprocket: '' }), el('SCRIPT', { src: 'https://nothtml-load.com/x.js' }), { nodeType: 3 });
  assert.deepEqual(p.calls.adopted, [loader, known]);
  assert.deepEqual(p.calls.stored, { [`news.test_fa_${btoa('cache_is_blocking_ads')}`]: 'false' });
});

test('Page side: new classes, ids and links are reported once and their CSS applied; blocked images and frames collapse', async () => {
  const p = page({ css: '', script: '', shield: [] });
  const link = el('A', { href: '/go', class: 'x' });
  p.added(el('DIV', { id: 'a', class: 'ad x' }, [link]), Object.assign(el('P', { class: 'gone' }), { isConnected: false }));
  p.added(el('STYLE', { id: 'skipped' }));
  await p.tick();
  assert.deepEqual(p.calls.dom, [['adblock:dom', 'https://news.test/a', { classes: ['ad', 'x'], ids: ['a'], hrefs: ['/go'] }]]);
  assert.deepEqual(p.calls.css.at(-1), ['.late{display:none}', { cssOrigin: 'user' }]);
  p.added(el('DIV', { class: 'ad' })); // nothing new
  p.changed(el('DIV', { class: 'x fresh' }));
  await p.tick();
  assert.deepEqual(p.calls.dom.slice(1), [['adblock:dom', 'https://news.test/a', { classes: ['fresh'], ids: [], hrefs: [] }]]);

  const [ad, photo] = [el('IMG', { src: 'https://ads.test/a.gif#x' }), el('IMG', { src: 'https://cdn.test/p.jpg' })];
  p.media.push(ad, photo);
  p.listeners['adblock:collapse']({}, 'https://ads.test/a.gif');
  p.listeners['adblock:collapse']({}, 'https://ads.test/b.gif');
  await p.tick();
  assert.deepEqual([ad.style.set, photo.style.set], [['display', 'none', 'important'], undefined]);
});

test("Kona's own rules strip the tracking parameters Brave strips and the lists don't, except where Brave keeps them", () => {
  const { EXTRA, CONFIG } = setup().mod;
  const engine = ghostery.FiltersEngine.parse(EXTRA, CONFIG); // Kona's own engine settings
  // the engine takes one parameter off per match; in Kona the cleaned address comes back as a new request, until nothing is left
  // with the engine's optimizations on (Ghostery 2.20.3), only the first generic $removeparam filter is ever found
  const fused = ghostery.FiltersEngine.parse(EXTRA, { loadExtendedSelectors: true, loadPreprocessors: true });
  assert.equal(fused.match(ghostery.Request.fromRawDetails({ url: 'https://shop.test/p?irclickid=1', type: 'main_frame', sourceUrl: 'https://mail.test/' })).rewrite, undefined);
  const once = (url) => engine.match(ghostery.Request.fromRawDetails({ url, type: 'main_frame', sourceUrl: 'https://mail.test/' })).rewrite?.url || url;
  const clean = (url) => { for (let next = once(url); next !== url; next = once(url)) url = next; return url; };
  assert.equal(clean('https://shop.test/p?irclickid=1&id=2&syclid=3&__s=4&oly_enc_id=5'), 'https://shop.test/p?id=2');
  assert.equal(clean('https://www.instagram.com/p/x/?stkn=1&img_index=2'), 'https://www.instagram.com/p/x/?img_index=2');
  assert.equal(clean('https://other.test/p/x/?stkn=1'), 'https://other.test/p/x/?stkn=1'); // stkn only on Instagram
  assert.equal(clean('https://news.test/a?mkt_tok=abc&q=1'), 'https://news.test/a?q=1');
  // unsubscribe links keep what they need
  assert.equal(clean('https://news.test/Unsubscribe?mkt_tok=abc'), 'https://news.test/Unsubscribe?mkt_tok=abc');
  assert.equal(clean('https://news.test/unsubscribe/?ck_subscriber_id=9'), 'https://news.test/unsubscribe/?ck_subscriber_id=9');
  assert.equal(clean('https://news.test/post?ck_subscriber_id=9'), 'https://news.test/post');
  assert.equal(clean('https://shop.test/email/view?h_sid=1&h_slt=2'), 'https://shop.test/email/view?h_sid=1&h_slt=2');
  assert.equal(clean('https://shop.test/p?h_sid=1&h_slt=2&x=3'), 'https://shop.test/p?x=3');
  assert.equal(clean('https://urldefense.com/v3/__https://a.test__;?__s=1'), 'https://urldefense.com/v3/__https://a.test__;?__s=1');
});
