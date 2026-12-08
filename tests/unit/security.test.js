'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { load, memoryFiles } = require('./helpers');

function permissionSession(partition) {
  const fs = memoryFiles();
  const origin = 'https://example.test';
  fs.files.set(path.join('fixture', 'site-prefs.json'), JSON.stringify({
    'persist:kona-work': { permissions: { location: 'block' }, sites: { [origin]: { location: 'allow' } } },
  }));
  const app = { on() {}, getPath: () => 'fixture', whenReady: () => Promise.resolve() };
  const { createPolicy } = load('main/security/session-policy.js', {
    fs, electron: { app }, os: {}, child_process: {}, '../features/downloads': {},
    './safe-browsing': { start() {} }, './adblock': { start() {}, attach() {}, init() {} }, '../ipc': { onUi() {}, handleUi() {} },
    './forget-sites': { createForget: () => ({ track() {}, flush: () => null }) },
    './farbling': { attach() {}, init() {} },
  });
  const policy = createPolicy({ isPrivate: () => false, winFor: () => null });
  const session = {
    webRequest: { onBeforeRequest() {}, onResponseStarted() {}, onErrorOccurred() {}, onBeforeSendHeaders() {}, onHeadersReceived() {} },
    setPermissionRequestHandler(fn) { this.request = fn; },
    setPermissionCheckHandler(fn) { this.check = fn; },
    on() {},
  };
  policy.install(session, partition);
  return session;
}

test('Permissions honor a site exception only for its origin and profile', () => {
  const work = permissionSession('persist:kona-work');
  assert.equal(work.check(null, 'geolocation', 'https://example.test'), true);
  assert.equal(work.check(null, 'geolocation', 'https://other.test'), false);
  assert.equal(permissionSession('persist:kona-home').check(null, 'geolocation', 'https://example.test'), false);
});

test('Permissions deny unknown requests and prompts without an owning window', async () => {
  const session = permissionSession('persist:kona-home');
  for (const permission of ['unknown', 'notifications']) {
    const replies = [];
    await session.request({}, permission, (answer) => replies.push(answer), { requestingUrl: 'https://example.test' });
    assert.deepEqual(replies, [false]);
  }
});

function bridge() {
  const ipcRenderer = new EventEmitter();
  let api;
  load('preload/preload.js', { electron: { ipcRenderer, contextBridge: {
    exposeInMainWorld(name, value) { assert.equal(name, 'kona'); api = value; },
  } } });
  return { api, ipcRenderer };
}

test('Preload delivers approved events without passing the Electron event object', () => {
  const { api, ipcRenderer } = bridge();
  const received = [];
  api.on('download:done', (...args) => received.push(args));
  ipcRenderer.emit('download:done', { sender: {} }, 'file', 3);
  assert.deepEqual(received, [['file', 3]]);
});

test('Preload ignores subscriptions outside its event allowlist', () => {
  const { api, ipcRenderer } = bridge();
  api.on('unlisted', () => assert.fail('Unexpected callback'));
  assert.equal(ipcRenderer.listenerCount('unlisted'), 0);
});

function safeBrowsing(fetch) {
  return load('main/security/safe-browsing.js', {
    fs: {}, electron: { app: { getVersion: () => 'test' }, net: { fetch } },
  });
}

test('Safe Browsing skips lookups without a key or for local files', async () => {
  const calls = [];
  const safe = safeBrowsing((...args) => calls.push(args));
  assert.equal(await safe.checkGoogle('https://example.test', ''), null);
  assert.equal(await safe.checkGoogle('file:///fixture.txt', 'fixture'), null);
  assert.deepEqual(calls, []);
});

test('Safe Browsing retries after a network failure and caches a successful verdict', async () => {
  const requested = [];
  const url = 'https://example.test/item';
  const safe = safeBrowsing(async (_endpoint, options) => {
    requested.push(JSON.parse(options.body).threatInfo.threatEntries);
    if (requested.length === 1) throw new Error('Offline');
    return { ok: true, json: async () => ({ matches: [{ threatType: 'SOCIAL_ENGINEERING' }] }) };
  });
  assert.equal(await safe.checkGoogle(url, 'fixture'), null);
  assert.equal(await safe.checkGoogle(url, 'fixture'), 'phishing');
  assert.equal(await safe.checkGoogle(url, 'fixture'), 'phishing');
  assert.deepEqual(requested, [[{ url }], [{ url }]]);
});

test('Safe Browsing indexes downloaded lists, retains cached feeds and honors the refresh interval', async () => {
  const fs=memoryFiles(), requests=[];
  fs.promises={mkdir:async()=>{},readFile:async name=>fs.readFileSync(name),writeFile:async(name,data)=>fs.writeFileSync(name,data)};
  const safe=load('main/security/safe-browsing.js',{fs,electron:{app:{getPath:()=>'fixture'},net:{
    fetch:async(url,{headers})=>{
      requests.push(headers);
      if (headers['If-None-Match']) return {status:304};
      const feed=url.includes('urlhaus')?'||blocked.test/files/^':url.includes('openphish')?'https://fake.test/login':'trap.test\ngithub.com';
      return {ok:true,status:200,text:async()=>feed,headers:{get:()=>'v1'}};
    },
  }}});
  await safe.update();
  assert.equal(safe.check('https://blocked.test/files/file.txt'),'malware');
  assert.equal(safe.check('https://sub.trap.test/path'),'phishing');
  assert.equal(safe.check('https://github.com/'),null);
  assert.equal(safe.check('file:///local'),null);
  await safe.update();
  assert.equal(requests.length,3);
  await safe.update({force:true});
  assert.deepEqual(requests.slice(3),Array(3).fill({'If-None-Match':'v1'}));
  assert.equal(safe.check('https://fake.test/login'),'phishing');
  assert.equal(safe.status().entries,3);
});

test('Every preload API method forwards one message on a channel that the main process handles', () => {
  const fs = require('node:fs');
  const calls = [];
  const ipcRenderer = Object.assign(new EventEmitter(), {
    send: (channel) => calls.push(['send', channel]),
    invoke: (channel) => { calls.push(['invoke', channel]); return Promise.resolve(); },
  });
  const { api } = (() => { let a; load('preload/preload.js', { electron: { ipcRenderer, contextBridge: { exposeInMainWorld: (_n, v) => { a = v; } } } }); return { api: a }; })();
  const walk = (obj) => Object.values(obj).flatMap((v) => (typeof v === 'function' && v !== api.on ? [v] : v && typeof v === 'object' ? walk(v) : []));
  const fns = walk(api);
  for (const fn of fns) {
    const before = calls.length;
    fn(1, 2, 3);
    assert.equal(calls.length, before + 1, fn.toString());
  }
  assert.ok(fns.length > 100);
  // the main process registers a handler for each channel (the extensions library owns crx-msg-remote)
  const sources = ['main', 'main/data', 'main/features', 'main/security'].flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(`${d}/${f}`, 'utf8'))).join('\n');
  const unhandled = [...new Set(calls.map(([, channel]) => channel))]
    .filter((channel) => channel !== 'crx-msg-remote' && !new RegExp(`(handleUi|onUi|handle|on)\\(\\s*['"\`]${channel}['"\`]`).test(sources));
  assert.deepEqual(unhandled, []);
});

test('Safe Browsing ignores comments and platform roots, decodes paths, and survives broken feeds and Google errors', async () => {
  const fs = memoryFiles(), served = [];
  fs.promises = {mkdir:async()=>{},readFile:async name=>fs.readFileSync(name),writeFile:async(name,data)=>fs.writeFileSync(name,data)};
  let mode = 'ok';
  const feed = (url) => url.includes('urlhaus') ? '# comment\n! other\n\n||evil.test/a%20b/c^$all\nhttps://github.com/\ngithub.com/bad/repo\nhttp://%zz.test/x\n'
    : url.includes('openphish') ? 'http://[::bad/\nhttps://phish.test/Login?x=1\n' : 'only.test\nweird host name\n';
  const safe = load('main/security/safe-browsing.js', {fs, electron:{app:{getPath:()=>'fixture',getVersion:()=>'t'},net:{
    fetch: async (url, options) => {
      served.push(url);
      if (url.includes('safebrowsing')) {
        if (mode === 'google-bad') return {ok:false};
        return {ok:true,json:async()=>(mode === 'google-malware' ? {matches:[{threatType:'MALWARE'}]} : {})};
      }
      if (mode === 'feed-bad') return {ok:false,status:500};
      if (mode === 'feed-throw') throw new Error('offline');
      return {ok:true,status:200,text:async()=>feed(url),headers:{get:()=>null}};
    },
  }}});
  assert.equal(safe.status().updated,0);
  await Promise.all([safe.update(), safe.update()]);
  assert.equal(served.length, 3);
  assert.equal(safe.check('https://evil.test/a b/c'),'malware');
  assert.equal(safe.check('https://github.com/bad/repo'),'malware');
  assert.equal(safe.check('https://github.com/other'),null);
  assert.equal(safe.check('https://phish.test/Login?x=1'),'phishing');
  assert.equal(safe.check('https://only.test/anything'),'phishing');
  assert.equal(safe.check('not a url'),null);
  assert.ok(safe.status().entries >= 4);
  mode = 'feed-bad'; await safe.update({force:true});
  mode = 'feed-throw'; await safe.update({force:true});
  assert.equal(safe.check('https://evil.test/a b/c'),'malware');
  mode = 'google-bad';
  assert.equal(await safe.checkGoogle('https://g1.test/a','key'),null);
  mode = 'google-malware';
  assert.equal(await safe.checkGoogle('https://g2.test/a','key'),'malware');
  mode = 'google-none';
  assert.equal(await safe.checkGoogle('https://g3.test/a','key'),null);
  assert.equal(await safe.checkGoogle('https://g3.test/a','key'),null);
  assert.equal(served.filter(u => u.includes('safebrowsing')).length,3);
});

test('Google verdicts are cached per page, not shared by sibling paths on the same host', async () => {
  const asked = [];
  const safe = safeBrowsing(async (_e, options) => {
    const { url } = JSON.parse(options.body).threatInfo.threatEntries[0];
    asked.push(url);
    return { ok: true, json: async () => (url.endsWith('/bad') ? { matches: [{ threatType: 'MALWARE' }] } : {}) };
  });
  assert.equal(await safe.checkGoogle('https://shared.test/bad', 'k'), 'malware');
  assert.equal(await safe.checkGoogle('https://shared.test/good', 'k'), null);
  assert.equal(await safe.checkGoogle('https://shared.test/bad', 'k'), 'malware');
  assert.deepEqual(asked, ['https://shared.test/bad', 'https://shared.test/good']);
});

test('Safe Browsing list downloads always clear their abort timer and end when the body stalls', async () => {
  const fs = memoryFiles(), timers = new Map(), cleared = [];
  let n = 0, mode = 'reject';
  fs.promises = {mkdir:async()=>{},readFile:async name=>fs.readFileSync(name),writeFile:async(name,data)=>fs.writeFileSync(name,data)};
  const safe = load('main/security/safe-browsing.js', {fs, electron:{app:{getPath:()=>'fixture'},net:{
    fetch: async (_url, { signal }) => mode === 'reject' ? Promise.reject(new Error('offline'))
      : { ok: true, status: 200, headers: { get: () => null }, text: () => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))) },
  }}}, { setTimeout: (fn, ms) => { timers.set(++n, fn); return n; }, clearTimeout: (id) => { cleared.push(id); timers.delete(id); } });
  await safe.update({ force: true });
  assert.equal(timers.size, 0);
  assert.ok(cleared.length >= 3);
  mode = 'stall';
  const update = safe.update({ force: true });
  let done = false;
  update.then(() => { done = true; });
  for (let i = 0; i < 50 && !done; i++) { await new Promise((r) => setImmediate(r)); for (const fn of [...timers.values()]) fn(); }
  assert.ok(done);
  assert.equal(timers.size, 0);
});
