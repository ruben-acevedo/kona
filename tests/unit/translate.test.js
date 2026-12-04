'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { load, mockIpc } = require('./helpers');

function setup(answer) {
  const ipc = mockIpc(), code = [], requests = [];
  const wc = Object.assign(new EventEmitter(), {
    id: 7, isDestroyed: () => false, getType: () => 'webview', getURL: () => 'https://news.test/',
    hostWebContents: { sent: [], send(...a) { this.sent.push(a); } },
    executeJavaScriptInIsolatedWorld: async (_w, [{ code: c }]) => {
      code.push(c);
      if (c.startsWith('typeof')) return true;
      if (c === '__konaTranslate.collect()') return code.filter((x) => x === c).length === 1 ? ['Hello', 'World'] : [];
      if (c === '__konaTranslate.lang()') return 'en';
      return true;
    },
  });
  const fetcher = async (url, opts) => { requests.push([url, opts.body]); return answer(); };
  const tr = load('main/features/translate.js', {
    fs: { readFileSync: () => 'page' }, electron: { net: { fetch: fetcher }, webContents: { fromId: () => wc } }, '../ipc': ipc,
    '../paths': { preload: (f) => f },
  });
  tr.registerTranslate({ fetcher });
  return { tr, ipc, wc, code, requests };
}

test('Translation sends the page pieces to Google and puts the answer back in the page', async () => {
  const { ipc, code, requests } = setup(() => ({ ok: true, json: async () => ['Olá', 'Mundo'] }));
  assert.deepEqual(await ipc.call('translate:run', {}, 7, 'en', 'pt'), { ok: true });
  assert.match(requests[0][0], /sl=en&tl=pt/);
  assert.equal(requests[0][1], 'q=Hello&q=World');
  assert.ok(code.includes('__konaTranslate.apply(["Olá","Mundo"])'));
});

test('A network failure restores the page and reports it; bad language codes are refused', async () => {
  const { ipc, code } = setup(() => ({ ok: false, status: 429 }));
  assert.deepEqual(await ipc.call('translate:run', {}, 7, 'en', 'pt'), { ok: false, error: 'network' });
  assert.equal(code.at(-1), '__konaTranslate.restore()');
  assert.deepEqual(await ipc.call('translate:run', {}, 7, 'en', 'pt"); x("'), { ok: false, error: 'invalid' });
});

test('Pieces are grouped into requests that stay under the size limit', () => {
  const { tr } = setup(() => ({}));
  assert.deepEqual(tr.chunks(['a'.repeat(3000), 'b'.repeat(2000), 'c', 'd'.repeat(9000)]), [[0], [1, 2], [3]]);
});

test('After loading, the UI learns the language the page declares', async () => {
  const { tr, wc } = setup(() => ({}));
  tr.watchTranslate(wc);
  wc.emit('did-stop-loading');
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(wc.hostWebContents.sent.at(-1), ['translate:state', { id: 7, lang: 'en', web: true, active: false }]);
});
