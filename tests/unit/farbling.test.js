'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const mod = () => load('main/security/farbling.js', { electron: { app: {}, ipcMain: {}, webFrameMain: {} }, '../paths': { preload: (n) => n } }, { Buffer });

test("Each site gets its own values for the session, in Brave's ranges", () => {
  const { argsFor } = mod();
  const a = argsFor('persist:kona', 'news.test');
  assert.deepEqual(argsFor('persist:kona', 'news.test'), a); // the same all session long
  assert.notDeepEqual(argsFor('persist:kona', 'shop.test').seed, a.seed); // another site: other values
  assert.notDeepEqual(argsFor('persist:kona-work', 'news.test').seed, a.seed); // another profile too
  assert.notDeepEqual(mod().argsFor('persist:kona', 'news.test').seed, a.seed); // and the next time Kona starts
  for (const s of ['a.test', 'b.test', 'c.test', 'd.test', 'e.test']) {
    const x = argsFor('persist:kona', s);
    assert.ok(x.fudge >= 0.999 && x.fudge < 1 && x.cores >= 0 && x.cores < 1 && x.voiceScale >= 0 && x.voiceScale < 1);
    assert.ok(x.plugins.length >= 1 && x.plugins.length <= 2 && x.plugins.every((p) => p.mimeTypes.length >= 1 && p.mimeTypes.length <= 2 && p.mimeTypes[0].type === 'application/pdf'));
    assert.ok(typeof x.voice === 'string' && x.voice !== 'Jasper'); // Brave's NextElement never picks the last
  }
});

test('The page script is the function and the values, and nothing else', () => {
  const { scriptFor, argsFor } = mod();
  const s = scriptFor('persist:kona', 'news.test');
  assert.ok(s.startsWith('(function farble(args)'));
  assert.ok(s.endsWith(`(${JSON.stringify(argsFor('persist:kona', 'news.test'))});`));
});
