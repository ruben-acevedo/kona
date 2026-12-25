'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

// main/features/site-icons.js on doubles: an in-memory disk and a network that answers from a table
function setup(answers) {
  const files = new Map(), asked = [], served = {};
  const fs = { promises: {
    readFile: async (f, enc) => { if (!files.has(f)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); const d = files.get(f); return enc ? String(d) : d; },
    writeFile: async (f, d) => { files.set(f, d); }, mkdir: async () => {},
  } };
  const fetchFrom = (from) => async (url, opts) => {
    asked.push({ url, credentials: opts.credentials, from });
    const a = answers[url];
    if (!a) return { ok: false, headers: new Map(), arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, body: a.body, headers: new Map([['content-type', a.type]]), arrayBuffer: async () => new TextEncoder().encode(a.body).buffer };
  };
  const electron = { app: { getPath: () => '/data' }, protocol: {}, session: { fromPartition: (p) => ({ fetch: fetchFrom(p), clearCache: async () => { served.wiped = p; } }), defaultSession: { protocol: { handle: (_scheme, fn) => { served.get = (query) => fn({ url: `kona-icon://site/?${new URLSearchParams(query)}` }); } } } } };
  const mod = load('main/features/site-icons.js', { electron, fs }, { AbortSignal, Response, URL, Buffer, TextEncoder });
  mod.registerSiteIcons((p) => p === 'private-1');
  return { ...mod, asked, files, get: served.get, served };
}

test('A site icon is fetched once, without cookies, then served from disk', async () => {
  const t = setup({ 'https://shop.test/favicon.ico': { type: 'image/x-icon', body: 'ICO' } });
  const first = await t.iconFor('https://shop.test');
  assert.equal(String(first.bytes), 'ICO');
  // the large icon first, then the favicon; never with the site's cookies
  assert.deepEqual(t.asked.map((a) => a.url), ['https://shop.test/apple-touch-icon.png', 'https://shop.test/favicon.ico']);
  assert.ok(t.asked.every((a) => a.credentials === 'omit' && a.from === 'kona-suggest'));
  const again = await t.iconFor('https://shop.test');
  assert.equal(String(again.bytes), 'ICO');
  assert.equal(t.asked.length, 2); // from disk: the site isn't asked again
});

test('The icon a page declared is tried before the favicon; a web page or nothing is not an icon, and "none" is remembered', async () => {
  const t = setup({ 'https://news.test/apple-touch-icon.png': { type: 'text/html', body: '<html>' }, 'https://cdn.test/n.png': { type: 'image/png', body: 'PNG' } });
  assert.equal(String((await t.iconFor('https://news.test', 'https://cdn.test/n.png')).bytes), 'PNG');
  assert.deepEqual(t.asked.map((a) => a.url), ['https://news.test/apple-touch-icon.png', 'https://cdn.test/n.png']);
  const none = setup({});
  assert.equal(await none.iconFor('https://empty.test'), null);
  assert.equal(await none.iconFor('https://empty.test'), null);
  assert.equal(none.asked.length, 2); // the second view doesn't ask the site again
});

test('In a private window, icons and page images come through its session and nothing is written', async () => {
  const site = 'https://secret.test';
  const t = setup({ [`${site}/favicon.ico`]: { type: 'image/x-icon', body: 'ICO' }, [`${site}/art.png`]: { type: 'image/png', body: 'ART' } });
  const text = async (query) => { const r = await t.get(query); return r.ok ? r.text() : r.status; };
  assert.equal(await text({ o: site, p: 'private-1' }), 'ICO');
  assert.equal(await text({ o: site, p: 'private-1' }), 'ICO');
  assert.equal(t.asked.length, 2); // apple-touch-icon and favicon, once: kept in memory while the window is open
  assert.equal(await text({ u: `${site}/art.png`, p: 'private-1' }), 'ART');
  assert.equal(await text({ u: `${site}/gone.png`, p: 'private-1' }), 404);
  assert.ok(t.asked.every((a) => a.from === 'private-1-images' && a.credentials === 'omit'));
  assert.equal(t.files.size, 0);
  await t.forgetPrivateIcons('private-1');
  assert.equal(t.served.wiped, 'private-1-images');
  await t.get({ o: site, p: 'private-1' });
  assert.equal(t.asked.length, 6);
  // only an open private window's session, and only web addresses
  for (const q of [{ o: site, p: 'persist:kona' }, { u: `${site}/art.png` }, { u: 'file:///etc/passwd', p: 'private-1' }]) assert.equal(await text(q), 400);
  assert.equal(t.asked.length, 6);
});

test('A private window reuses an icon the profile already has', async () => {
  const t = setup({ 'https://shop.test/favicon.ico': { type: 'image/x-icon', body: 'ICO' } });
  await t.iconFor('https://shop.test');
  const asked = t.asked.length;
  assert.equal(await (await t.get({ o: 'https://shop.test', p: 'private-1' })).text(), 'ICO');
  assert.equal(t.asked.length, asked);
});
