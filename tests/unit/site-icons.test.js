'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

// main/features/site-icons.js on doubles: an in-memory disk and a network that answers from a table
function setup(answers) {
  const files = new Map(), asked = [];
  const fs = { promises: {
    readFile: async (f, enc) => { if (!files.has(f)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); const d = files.get(f); return enc ? String(d) : d; },
    writeFile: async (f, d) => { files.set(f, d); }, mkdir: async () => {},
  } };
  const fetch = async (url, opts) => {
    asked.push({ url, credentials: opts.credentials });
    const a = answers[url];
    if (!a) return { ok: false, headers: new Map(), arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, headers: new Map([['content-type', a.type]]), arrayBuffer: async () => new TextEncoder().encode(a.body).buffer };
  };
  const electron = { app: { getPath: () => '/data' }, protocol: {}, session: { fromPartition: (p) => { assert.equal(p, 'kona-suggest'); return { fetch }; } } };
  const mod = load('main/features/site-icons.js', { electron, fs }, { AbortSignal, Response, URL, Buffer, TextEncoder });
  return { ...mod, asked, files };
}

test('A site icon is fetched once, without cookies, then served from disk', async () => {
  const t = setup({ 'https://shop.test/favicon.ico': { type: 'image/x-icon', body: 'ICO' } });
  const first = await t.iconFor('https://shop.test');
  assert.equal(String(first.bytes), 'ICO');
  // the large icon first, then the favicon; never with the site's cookies
  assert.deepEqual(t.asked.map((a) => a.url), ['https://shop.test/apple-touch-icon.png', 'https://shop.test/favicon.ico']);
  assert.ok(t.asked.every((a) => a.credentials === 'omit'));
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
