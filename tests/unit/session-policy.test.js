'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { load, memoryFiles, mockIpc } = require('./helpers');

function setup({ threat = null, files = {}, priv = false, platform = 'linux', regOut = '', win = null, existing = [] } = {}) {
  const fs = memoryFiles(), ipc = mockIpc(), app = new EventEmitter(), timers = [];
  Object.entries(files).forEach(([k, v]) => fs.files.set(k, v));
  Object.assign(app, { getPath: (k) => (k === 'userData' ? 'ud' : 'dl'), whenReady: () => Promise.resolve(),
    getPreferredSystemLanguages: () => ['pt-BR'], quit() { this.quit.called = true; } });
  const cookies = [{ domain: '.a.example.com', name: 'x', path: '/', secure: true }, { domain: 'b.com', name: 'y' }];
  const removed = [], cleared = [];
  const ses = (partition) => ({ cookies: { get: async () => cookies, remove: async (...a) => removed.push(a) },
    clearStorageData: async (o) => cleared.push([partition, o]), clearData: async (o) => cleared.push([partition, 'data', o]) });
  const sessions = new Map();
  const dialogResult = { canceled: false, filePaths: ['/x'] };
  const electron = { app, dialog: { showOpenDialog: async () => dialogResult }, shell: {},
    session: { fromPartition: (p) => (sessions.has(p) ? sessions.get(p) : sessions.set(p, ses(p)).get(p)) },
    webContents: { fromId: (id) => wcs.get(id) } };
  const wcs = new Map();
  const downloads = { riskOf: (n) => (n.endsWith('.exe') ? 'exe' : null), holdingPath: (n) => 'hold/' + n,
    uniquePath: (d, n) => d + '/' + n, track: (...a) => downloads.tracked.push(a), tracked: [] };
  const safe = { start() {}, check: (u) => (u.includes('bad') ? threat : null),
    status: () => 's', update: async () => {} };
  const adblock = { start() {}, attach(x) { adblock.attached = x; }, init(fn) { adblock.gate = fn; },
    block: (d) => (d.url.includes('ads.') ? { cancel: true } : d.url.includes('track=') ? { redirectURL: d.url.replace(/\?track=.*/, '') } : null),
    csp: (d) => (d.url.includes('csp') ? "script-src 'none'" : undefined) };
  const farbling = { attach(x) { farbling.attached = x; }, init(fn) { farbling.gate = fn; } };
  const hiddenSites = { createHiddenSites: (deps) => Object.assign(hiddenSites, deps, { attach(x) { hiddenSites.attached = x; }, changed() { hiddenSites.told = (hiddenSites.told || 0) + 1; }, siteAt() {}, siteFromText: (t) => t }) };
  const timerGlobals = { setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout() {} };
  const forgetSites = load('main/security/forget-sites.js', {}, timerGlobals);
  const { createPolicy, siteOf, siteKeyOf, isThirdParty, DEFAULT_PREFS } = load('main/security/session-policy.js', {
    fs, electron, os: { type: () => 'Linux', release: () => (platform === 'win32' ? '10.0.22631' : '1') }, child_process: { execFile: (_c, _a, _o, done) => done(regOut === 'error' ? new Error('x') : null, regOut) },
    '../features/downloads': downloads, './safe-browsing': safe, './adblock': adblock, '../ipc': ipc, '../paths': { asset: (n) => n },
    '../../package.json': { version: '9' }, './forget-sites': forgetSites, './farbling': farbling, '../features/hidden-sites': hiddenSites,
  }, { ...timerGlobals, process: { ...process, platform, versions: {} } });
  const policy = createPolicy({ isPrivate: () => priv, parentOf: () => 'persist:kona', winFor: () => win,
    uaHints: () => ({ 'Sec-CH-UA': 'x' }), win: () => ({}), onPrefs() {} });
  const hooks = {};
  const wr = new Proxy({}, { get: (_t, name) => (...a) => { hooks[name] = a[a.length - 1]; } });
  const handlers = {};
  const s = Object.assign(new EventEmitter(), { webRequest: wr, availableSpellCheckerLanguages: ['pt-BR'],
    setSpellCheckerLanguages: (l) => { handlers.spell = l; }, setPermissionRequestHandler: (fn) => { handlers.request = fn; }, setPermissionCheckHandler: (fn) => { handlers.check = fn; } });
  policy.install(s, 'persist:kona');
  const run = (name, details) => new Promise((r) => hooks[name](details, r));
  return { hiddenSites, farbling, adblock, dialogResult, policy, ipc, fs, hooks, run, s, timers, app, downloads, removed, cleared, wcs, handlers, siteOf, siteKeyOf, isThirdParty, DEFAULT_PREFS };
}

test('Site helpers map hosts to registrable domains and flag third parties', () => {
  const { siteOf, siteKeyOf, isThirdParty } = setup();
  assert.equal(siteOf('a.b.co.uk'), 'b.co.uk');
  assert.equal(siteOf('x.y.example.com'), 'example.com');
  assert.equal(siteOf('10.0.0.1'), '10.0.0.1');
  assert.equal(siteKeyOf('https://WWW.Example.com/x'), 'example.com');
  assert.equal(siteKeyOf('file:///x'), '');
  const wc = { getURL: () => 'https://a.com/' };
  assert.equal(isThirdParty({ resourceType: 'image', url: 'https://t.net/p', webContents: wc }), true);
  assert.equal(isThirdParty({ resourceType: 'image', url: 'https://cdn.a.com/p', webContents: wc }), false);
  assert.equal(isThirdParty({ resourceType: 'mainFrame', url: 'https://t.net/' }), false);
});

test('The site comes from the full public suffix list', () => {
  const { siteOf, siteKeyOf, isThirdParty } = setup();
  assert.equal(siteOf('loja.com.co'), 'loja.com.co');
  assert.equal(siteOf('a.loja.com.co'), 'loja.com.co');
  assert.equal(siteKeyOf('https://a.banco.com.co/login'), 'banco.com.co');
  assert.equal(siteOf('com.co'), 'com.co'); // a suffix alone is its own site
  const wc = { getURL: () => 'https://loja.com.co/' };
  assert.equal(isThirdParty({ resourceType: 'image', url: 'https://banco.com.co/p', webContents: wc }), true);
  assert.equal(isThirdParty({ resourceType: 'image', url: 'https://cdn.loja.com.co/p', webContents: wc }), false);
});

test('Suffixes that already worked keep their sites', () => {
  const { siteOf } = setup();
  const suffixes = ['co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.br', 'net.br', 'org.br', 'gov.br', 'edu.br', 'com.au', 'net.au',
    'org.au', 'co.jp', 'ne.jp', 'or.jp', 'co.nz', 'com.mx', 'com.ar', 'co.in', 'com.cn', 'com.tr', 'co.za', 'com.sg', 'com.hk',
    'co.kr', 'com.tw', 'com.pt', 'github.io', 'vercel.app', 'netlify.app', 'pages.dev', 'herokuapp.com', 'blogspot.com', 'appspot.com'];
  for (const suffix of suffixes) {
    assert.equal(siteOf(suffix), suffix);
    assert.equal(siteOf(`x.${suffix}`), `x.${suffix}`);
    assert.equal(siteOf(`a.x.${suffix}`), `x.${suffix}`);
  }
});

test('IP addresses, localhost and local names are their own site', () => {
  const { siteOf } = setup();
  for (const host of ['', '127.0.0.1', '[::1]', 'localhost', 'intranet', 'printer.local']) assert.equal(siteOf(host), host);
  assert.equal(siteOf('a.b.test'), 'b.test');
});

test('A site whose name has an underscore keeps its settings', () => {
  const t = setup();
  t.ipc.call('prefs:set', {}, 'persist:kona', { siteRules: { 'my_app.duckdns.org': { js: 'block' } } });
  assert.deepEqual(t.policy.prefsFor('persist:kona').siteRules, { 'my_app.duckdns.org': { js: 'block' } });
});

test('Removing the data of a suffix that is itself a site leaves its www site alone', async () => {
  const t = setup();
  await t.ipc.call('sites:remove', {}, 'persist:kona', 'sp.gov.br');
  assert.deepEqual(t.cleared.map(([, o]) => o.origin), ['https://sp.gov.br', 'http://sp.gov.br']);
});

test('Preferences are sanitized, persisted and forgotten per profile', async () => {
  const t = setup({ files: { [require('node:path').join('ud', 'site-prefs.json')]: JSON.stringify({
    'persist:kona': { cookies: 'bogus', gpc: false }, 'evil': { gpc: false } }) } });
  assert.equal(t.policy.prefsFor('persist:kona').cookies, 'block-third-party');
  assert.equal(t.policy.prefsFor('persist:kona').gpc, false);
  t.ipc.call('prefs:set', {}, 'persist:kona-work', { cookies: 'block-all', downloadDir: 'rel',
    sites: { 'https://a.com': { camera: 'allow', mic: 'x' }, bad: {} }, siteRules: { 'A.com': { js: 'block', x: 1 }, '!!': {} } });
  t.ipc.call('prefs:set', {}, 'nope', {});
  const p = t.policy.prefsFor('persist:kona-work');
  assert.equal(p.cookies, 'block-all');
  assert.equal(p.downloadDir, null);
  assert.deepEqual(p.sites, { 'https://a.com': { camera: 'allow' } });
  assert.deepEqual(p.siteRules, { 'a.com': { js: 'block' } });
  t.policy.forgetPrefs('persist:kona-work');
  assert.equal(t.policy.prefsFor('persist:kona-work').cookies, 'block-third-party');
});

test('HTTPS first upgrades navigations and falls back to HTTP for broken or local hosts', async () => {
  const t = setup();
  const loaded = [];
  const wc = { isDestroyed: () => false, loadURL: (u) => loaded.push(u) };
  const req = (url, extra) => t.run('onBeforeRequest', { resourceType: 'mainFrame', url, webContents: wc, ...extra });
  assert.deepEqual(await req('http://site.com/a'), { redirectURL: 'https://site.com/a' });
  t.timers.shift()(); // no HTTPS answer in time
  assert.deepEqual(loaded, ['http://site.com/a']);
  assert.deepEqual(await req('http://site.com/a'), {});
  for (const u of ['http://localhost/', 'http://192.168.0.1/', 'http://x.com:8080/', 'https://x.com/']) assert.deepEqual(await req(u), {});
  assert.deepEqual(await req('http://sub.com/'), { redirectURL: 'https://sub.com/' });
  await t.run('onBeforeRequest', {}).catch(() => {});
});

test('HTTPS first reacts to HTTPS errors, loops and responses', async () => {
  const t = setup();
  const loaded = [], wc = { isDestroyed: () => false, loadURL: (u) => loaded.push(u) };
  const req = (url) => t.run('onBeforeRequest', { resourceType: 'mainFrame', url, webContents: wc });
  await req('http://a.com/'); await t.hooks.onErrorOccurred({ resourceType: 'mainFrame', url: 'https://a.com/', error: 'net::ERR_X', webContents: wc });
  assert.deepEqual(loaded, ['http://a.com/']);
  await req('http://b.com/'); t.hooks.onResponseStarted({ resourceType: 'mainFrame', statusCode: 200, url: 'https://b.com/' });
  t.hooks.onErrorOccurred({ resourceType: 'mainFrame', error: 'net::ERR_ABORTED', url: 'https://b.com/' });
  await req('http://c.com/'); // redirected back to http: second request marks the host as http-only
  assert.deepEqual(await req('http://c.com/'), {});
  t.hooks.onResponseStarted({ resourceType: 'subFrame', url: 'bad' });
  t.hooks.onErrorOccurred({ resourceType: 'mainFrame', error: 'x', url: 'bad' });
});

test('Safe Browsing blocks flagged pages, lets allowed sites through', async () => {
  const t = setup({ threat: 'malware' });
  const sent = [];
  const host = { isDestroyed: () => false, send: (...a) => sent.push(a) };
  const wc = { id: 5, hostWebContents: host, isDestroyed: () => false, stop() { sent.push(['stop']); }, session: t.s };
  t.wcs.set(5, wc);
  assert.deepEqual(await t.run('onBeforeRequest', { resourceType: 'mainFrame', url: 'https://bad.test/', webContents: wc }), { cancel: true });
  assert.deepEqual(sent, [['safe:blocked', { wcId: 5, url: 'https://bad.test/', threat: 'malware' }]]);
  assert.equal(t.ipc.call('safe:allow', { sender: host }, 5, 'https://www.bad.test/x'), true);
  assert.deepEqual(await t.run('onBeforeRequest', { resourceType: 'mainFrame', url: 'https://bad.test/', webContents: wc }), {});
  assert.equal(t.ipc.call('safe:allow', { sender: {} }, 5, 'https://x'), false);
  assert.equal(t.ipc.call('safe:allow', { sender: host }, 'x', 'https://x'), false);
  assert.equal(t.ipc.call('safe:status'), 's');
  assert.equal(await t.ipc.call('safe:update'), 's');
});

test('Request headers add hints and GPC and strip cookies when blocked; CSP disables scripts per site', async () => {
  const t = setup();
  t.ipc.call('prefs:set', {}, 'persist:kona', { cookies: 'block-all', siteRules: { 'a.com': { js: 'block' } } });
  const out = await t.run('onBeforeSendHeaders', { url: 'https://x.com/', requestHeaders: { Cookie: 'a=1' }, resourceType: 'mainFrame' });
  assert.deepEqual(out.requestHeaders, { 'Sec-CH-UA': 'x', 'Sec-GPC': '1' });
  const sent = [];
  const wc = { id: 2, hostWebContents: { send: (...a) => sent.push(a) } };
  const res = await t.run('onHeadersReceived', { url: 'https://a.com/', resourceType: 'mainFrame', webContents: wc,
    responseHeaders: { 'Set-Cookie': ['a'], 'content-security-policy': ['x'] } });
  assert.deepEqual(res.responseHeaders, { 'content-security-policy': ['x', "script-src 'none'"] });
  assert.equal(sent[0][0], 'site:jsblocked');
  t.ipc.call('prefs:set', {}, 'persist:kona', {});
  assert.deepEqual(await t.run('onHeadersReceived', { url: 'https://a.com/', resourceType: 'image', responseHeaders: {} }), {});
});

test('Per-site cookie rules and private rules override profile defaults', async () => {
  const t = setup({ priv: true });
  t.ipc.call('prefs:set', {}, 'persist:kona', { cookies: 'block-all', siteRules: { 'ok.com': { cookies: 'allow' } } });
  const h = (url, top) => t.run('onBeforeSendHeaders', { url, requestHeaders: { cookie: 'a' }, resourceType: 'image', webContents: { getURL: () => top } });
  assert.equal(Boolean((await h('https://ok.com/', 'https://p.com/')).requestHeaders.cookie), true);
  assert.equal(Boolean((await h('https://t.com/', 'https://ok.com/')).requestHeaders.cookie), true);
  t.ipc.call('siterules:private', {}, 'persist:kona', { 'ok.com': { cookies: 'block' } });
  assert.equal(Boolean((await h('https://ok.com/', 'https://p.com/')).requestHeaders.cookie), false);
  assert.equal(t.policy.ruleForContents({ session: t.s }, 'https://ok.com/x', 'cookies'), 'block');
});

test('Permission requests ask the owner window and apply the answer', async () => {
  const t = setup();
  let request;
  t.s.setPermissionRequestHandler = (fn) => { request = fn; };
  t.policy.install(t.s, 'persist:kona');
  const wc = { id: 3, once() {}, getURL: () => 'https://s.com/' };
  const ask = (perm, d) => new Promise((r) => request(wc, perm, r, { requestingUrl: 'https://s.com/', ...d }));
  assert.equal(await ask('fullscreen'), true);
  assert.equal(await ask('midi'), false);
  t.ipc.call('prefs:set', {}, 'persist:kona', { permissions: { camera: 'allow', microphone: 'allow' }, sites: { 'https://s.com': { notifications: 'block' } } });
  assert.equal(await ask('media', { mediaTypes: ['video', 'audio'] }), true);
  assert.equal(await ask('notifications'), false);
  assert.equal(t.policy.keepAliveReason({ id: 3, getURL: () => 'https://s.com/' }, 'persist:kona'), 'media');
  assert.equal(await ask('storage-access'), false);
});

test('Site data lists and removes cookies by registrable domain', async () => {
  const t = setup();
  assert.deepEqual(await t.ipc.call('sites:list', {}, 'persist:kona'), [{ site: 'b.com', count: 1 }, { site: 'example.com', count: 1 }]);
  assert.deepEqual(await t.ipc.call('sites:list', {}, 'bad'), []);
  assert.equal(await t.ipc.call('sites:remove', {}, 'persist:kona', 'example.com'), true);
  assert.equal(t.removed[0][0], 'https://a.example.com/');
  assert.equal(t.cleared.length, 4);
  assert.equal(await t.ipc.call('sites:remove', {}, 'bad', 'x'), false);
  assert.deepEqual(await t.ipc.call('site:info', {}, 'persist:kona', 'https://example.com/'), { site: 'example.com', cookies: 1 });
  assert.deepEqual(await t.ipc.call('site:info', {}, 'bad', 'https://example.com/'), { site: 'example.com', cookies: 0 });
  assert.equal(t.ipc.call('site:key', {}, 'https://www.b.com/'), 'b.com');
  assert.equal(await t.ipc.call('dialog:folder'), '/x');
});

test('Downloads are held when risky, cancelled when malicious and saved to the chosen folder', () => {
  const t = setup({ threat: 'malware' });
  const item = (name, chain) => ({ getURLChain: () => chain, getFilename: () => name, setSavePath(p) { this.path = p; }, cancel() { this.cancelled = true; } });
  const sent = [];
  const wc = { isDestroyed: () => false, send: (...a) => sent.push(a) };
  const bad = item('a.zip', ['https://bad.test/a']);
  t.s.emit('will-download', {}, bad, wc);
  assert.equal(bad.cancelled, true);
  assert.equal(sent[0][0], 'safe:download-blocked');
  const exe = item('a.exe', ['https://ok.test/a']);
  t.s.emit('will-download', {}, exe, wc);
  assert.equal(exe.path, 'hold/a.exe');
  const ok = item('a.txt', ['https://ok.test/a']);
  t.s.emit('will-download', {}, ok, wc);
  assert.equal(ok.path, 'dl/a.txt');
  t.policy.askNext('https://ok.test/b');
  const asked = item('b.txt', ['https://ok.test/b']);
  t.s.emit('will-download', {}, asked, wc);
  assert.equal(asked.path, undefined);
  assert.equal(t.downloads.tracked.length, 3);
});

test('Quitting clears data for profiles with clear-on-exit only once', async () => {
  const t = setup();
  const e = { preventDefault() { this.stopped = true; } };
  t.app.emit('before-quit', e);
  assert.equal(e.stopped, undefined);
  t.ipc.call('prefs:set', {}, 'persist:kona', { clearOnExit: true });
  t.app.emit('before-quit', e);
  await new Promise((r) => setImmediate(r));
  assert.equal(e.stopped, true);
  assert.equal(t.app.quit.called, true);
  const info = await t.ipc.call('app:info');
  assert.equal(info.version, '9');
});

test('About info reports the operating system, version details and the downloads folder', async () => {
  const win11 = setup({ platform: 'win32', regOut: '    DisplayVersion    REG_SZ    23H2\r\n    UBR    REG_DWORD    0x1202\r\n' });
  assert.equal((await win11.ipc.call('app:info', {})).os, 'Windows 11 23H2 (build 22631.4610)');
  const noReg = setup({ platform: 'win32', regOut: 'error' });
  assert.equal((await noReg.ipc.call('app:info', {})).os, 'Windows 11 (build 22631)');
  assert.equal((await setup().ipc.call('app:info', {})).os, 'Linux 1');
  const info = await setup().ipc.call('app:info', {});
  assert.deepEqual([info.version, info.downloads, info.chromiumLicenses], ['9', 'dl', null]);
  const t = setup();
  assert.equal(await t.ipc.call('dialog:folder'), '/x');
  t.dialogResult.canceled = true;
  assert.equal(await t.ipc.call('dialog:folder'), null);
});

test('Permission handlers answer only for known kinds, origins and audio or video requests', async () => {
  const t = setup();
  t.ipc.call('prefs:set', {}, 'persist:kona', { permissions: { camera: 'allow', microphone: 'block', location: 'allow' } });
  const wc = { getURL: () => 'https://s.com/', once() {} };
  const ask = (perm, d, target = wc) => new Promise((r) => t.handlers.request(target, perm, r, { requestingUrl: 'https://s.com/', ...d }));
  assert.equal(await ask('media', { mediaTypes: ['video'] }), true);
  assert.equal(await ask('media', { mediaTypes: ['audio'] }), false);
  assert.equal(await ask('media', {}), false);
  assert.equal(await ask('geolocation', { requestingUrl: '' }, { getURL: () => '' }), false);
  assert.equal(await ask('top-level-storage-access'), false);
  assert.equal(t.handlers.check(wc, 'fullscreen'), true);
  assert.equal(t.handlers.check(wc, 'media', 'https://s.com', { mediaType: 'audio' }), false);
  assert.equal(t.handlers.check(wc, 'media', 'https://s.com', { mediaType: 'video' }), true);
  assert.equal(t.handlers.check(wc, 'media', 'https://s.com'), true);
  assert.equal(t.handlers.check(wc, 'midi', 'https://s.com'), false);
  assert.equal(t.handlers.check(null, 'storage-access', 'https://s.com'), false);
  t.ipc.call('prefs:set', {}, 'persist:kona', { cookies: 'allow', siteRules: { 'blocked.com': { cookies: 'block' } } });
  assert.equal(t.handlers.check(wc, 'storage-access', 'https://s.com'), true);
  assert.equal(t.handlers.check({ getURL: () => 'https://blocked.com/' }, 'storage-access', 'https://s.com'), false);
  assert.equal(await ask('storage-access', { requestingUrl: 'https://blocked.com/' }), false);
});

test('Permission prompts reach the owning window and expire or take the answer', async () => {
  const sent = [];
  const win = { webContents: { send: (...a) => sent.push(a) } };
  const t = setup({ win });
  const wc = { getURL: () => 'https://s.com/' };
  const first = new Promise((r) => t.handlers.request(wc, 'notifications', r, { requestingUrl: 'https://s.com/' }));
  await new Promise((r) => setImmediate(r));
  assert.equal(sent[0][0], 'perm:ask');
  t.ipc.call('perm:reply', {}, { id: sent[0][1].id, allow: 1 });
  assert.equal(await first, true);
  const second = new Promise((r) => t.handlers.request(wc, 'notifications', r, { requestingUrl: 'https://s.com/' }));
  await new Promise((r) => setImmediate(r));
  t.timers.at(-1)();
  assert.equal(await second, false);
  t.timers.at(-1)();
  t.ipc.call('perm:reply', {}, { id: 999 });
});

test('Tabs with camera or allowed notifications stay alive until they navigate or close', async () => {
  const t = setup();
  const listeners = {};
  const wc = { id: 7, getURL: () => 'https://n.test/', once: (k, fn) => { listeners[k] = fn; } };
  assert.equal(t.policy.keepAliveReason(wc, 'persist:kona'), null);
  t.ipc.call('prefs:set', {}, 'persist:kona', { permissions: { camera: 'allow' }, sites: { 'https://n.test': { notifications: 'allow' } } });
  assert.equal(t.policy.keepAliveReason(wc, 'persist:kona'), 'notifications');
  await new Promise((r) => t.handlers.request(wc, 'media', r, { requestingUrl: 'https://n.test/', mediaTypes: ['video'] }));
  await new Promise((r) => t.handlers.request(wc, 'media', r, { requestingUrl: 'https://n.test/', mediaTypes: ['video'] }));
  assert.equal(t.policy.keepAliveReason(wc, 'persist:kona'), 'media');
  listeners['did-navigate']();
  assert.equal(t.policy.keepAliveReason(wc, 'persist:kona'), 'notifications');
  await new Promise((r) => t.handlers.request(null, 'fullscreen', r, {}));
});

test('Request interception tolerates invalid addresses, redirects and missing frames', async () => {
  const t = setup();
  assert.deepEqual(await t.run('onBeforeRequest', { resourceType: 'mainFrame', url: 'http://[bad', webContents: null }), {});
  t.hooks.onResponseStarted({ resourceType: 'mainFrame', statusCode: 302, url: 'https://a.com/' });
  t.hooks.onResponseStarted({ resourceType: 'mainFrame', statusCode: 200, url: 'not a url' });
  t.ipc.call('siterules:private', {}, 'persist:kona', { 'a.com': { js: 'block' } });
  t.ipc.call('prefs:set', {}, 'persist:kona', { siteRules: { 'a.com': { js: 'block' } } });
  const res = await t.run('onHeadersReceived', { url: 'https://a.com/', resourceType: 'subFrame', webContents: { getURL: () => 'https://a.com/' }, responseHeaders: { 'Content-Security-Policy': 'x' } });
  assert.deepEqual(res.responseHeaders['Content-Security-Policy'], ['x', "script-src 'none'"]);
  const bare = await t.run('onHeadersReceived', { url: 'https://a.com/', resourceType: 'mainFrame', webContents: { hostWebContents: { send() { throw new Error('closed'); } } }, referrer: 'https://a.com/', responseHeaders: {} });
  assert.deepEqual(bare.responseHeaders['Content-Security-Policy'], ["script-src 'none'"]);
  const throws = await t.run('onBeforeSendHeaders', { url: 'http://x.com/', requestHeaders: {}, resourceType: 'image', webContents: { getURL() { throw new Error('closed'); } }, referrer: 'https://y.com/' });
  assert.equal(throws.requestHeaders['Sec-GPC'], '1');
  assert.equal(throws.requestHeaders['Sec-CH-UA'], undefined);
});

test('Site data tolerates cookies without domains and downloads honor an existing custom folder', async () => {
  const t = setup();
  assert.deepEqual(await t.ipc.call('site:info', {}, 'persist:kona', 5), { site: '', cookies: 0 });
  assert.equal(t.ipc.call('site:key', {}, null), '');
  assert.equal(await t.ipc.call('sites:remove', {}, 'persist:kona', 5), false);
  t.fs.files.set('/custom', 'dir');
  t.ipc.call('prefs:set', {}, 'persist:kona', { downloadDir: '/custom', downloadAsk: true });
  const item = { getURLChain: () => ['https://ok.test/a'], getFilename: () => 'a.txt', setSavePath() { throw new Error('asked'); }, cancel() {} };
  t.s.emit('will-download', {}, item, null);
  assert.deepEqual(t.downloads.tracked.at(-1)[1], { partition: 'persist:kona', priv: false, danger: null, finalDir: '/custom', ask: true });
  const clear = setup();
  clear.ipc.call('prefs:set', {}, 'persist:kona', { clearOnExit: true });
  const e = { preventDefault() {} };
  clear.app.emit('before-quit', e); clear.app.emit('before-quit', e);
  await new Promise((r) => setImmediate(r));
  assert.equal(clear.app.quit.called, true);
});

test('Ad blocking cancels ads in pages, respects the setting and per-site allow, and adds list CSP', async () => {
  const t = setup();
  const wc = { getURL: () => 'https://news.com/', session: t.s };
  const req = (url, resourceType = 'image') => t.run('onBeforeRequest', { resourceType, url, webContents: wc });
  assert.equal(t.adblock.attached, t.s);
  assert.deepEqual(await req('https://ads.tracker.net/x.gif'), { cancel: true });
  assert.deepEqual(await req('https://ads.tracker.net/frame', 'subFrame'), { cancel: true });
  assert.deepEqual(await req('https://cdn.news.com/a.png'), {});
  assert.deepEqual(await req('https://news.com/a?track=1', 'mainFrame'), { redirectURL: 'https://news.com/a' }); // what the lists say comes before the page checks
  const h = await t.run('onHeadersReceived', { resourceType: 'mainFrame', url: 'https://news.com/csp', webContents: wc, responseHeaders: {} });
  assert.deepEqual(h.responseHeaders['Content-Security-Policy'], ["script-src 'none'"]);
  assert.equal(t.adblock.gate(wc, 'https://x.com/'), true);
  t.ipc.call('prefs:set', {}, 'persist:kona', { siteRules: { 'news.com': { ads: 'allow' } } });
  assert.deepEqual(await req('https://ads.tracker.net/x.gif'), {});
  assert.equal(t.adblock.gate(wc, 'https://news.com/a'), false); // the page side follows the same rule, by the tab's address
  assert.equal(t.adblock.gate(wc, 'https://x.com/'), true);
  assert.equal(t.adblock.gate({ session: {} }, 'https://x.com/'), false); // not one of Kona's profiles
  t.ipc.call('prefs:set', {}, 'persist:kona', { adblock: false });
  assert.equal(t.adblock.gate(wc, 'https://x.com/'), false);
  assert.deepEqual(await req('https://ads.tracker.net/x.gif'), {});
  assert.equal(t.policy.prefsFor('persist:kona').adblock, false);
});

test('Fingerprinting protection: on by default, off with the setting or where the site has ads allowed', () => {
  const t = setup();
  const tab = { session: t.s };
  assert.equal(t.farbling.attached, t.s); // the page side is in the session
  assert.deepEqual(t.farbling.gate(tab, 'https://www.news.example.com/a'), { partition: 'persist:kona', site: 'example.com' });
  assert.equal(t.farbling.gate(tab, 'file:///x'), null);
  t.ipc.call('prefs:set', {}, 'persist:kona', { siteRules: { 'example.com': { ads: 'allow' } } });
  assert.equal(t.farbling.gate(tab, 'https://example.com/'), null);
  assert.deepEqual(t.farbling.gate(tab, 'https://other.com/'), { partition: 'persist:kona', site: 'other.com' });
  t.ipc.call('prefs:set', {}, 'persist:kona', { fingerprinting: false });
  assert.equal(t.farbling.gate(tab, 'https://other.com/'), null);
});

test('Hidden sites are the profile’s, a private window adds its own, and they go when it closes', () => {
  const site = (h, priv) => { const { hiddenSites, ipc, policy, s } = setup({ priv }); h({ hidden: () => [...hiddenSites.hiddenSitesFor({ session: s })], hiddenSites, ipc, policy }); };
  site(({ hidden, hiddenSites, ipc }) => {
    ipc.call('prefs:set', {}, 'persist:kona', { hiddenSites: ['Pinterest.com', 'a/b', 7, 'x y', 'quora.com'] });
    assert.deepEqual(hidden(), ['pinterest.com', 'quora.com']);
    assert.equal(hiddenSites.told, 1);
    ipc.call('hiddensites:private', {}, 'persist:kona', ['x.com']);
    assert.deepEqual(hidden(), ['pinterest.com', 'quora.com'], 'only a private window has its own');
    ipc.call('prefs:set', {}, 'persist:kona', { hiddenSites: 'pinterest.com' });
    assert.deepEqual(hidden(), []);
  }, false);
  site(({ hidden, ipc, policy }) => {
    ipc.call('hiddensites:private', {}, 'persist:kona', ['x.com']);
    assert.deepEqual(hidden(), ['x.com']);
    policy.forgetPrivate('persist:kona');
    assert.deepEqual(hidden(), []);
  }, true);
});
