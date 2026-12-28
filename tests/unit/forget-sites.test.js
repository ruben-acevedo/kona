'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { load } = require('./helpers');

function setup(forgotten = ['forget.test']) {
  const timers = new Map();
  let seq = 0;
  const { createForget } = load('main/security/forget-sites.js', {}, {
    setTimeout: (fn, ms) => { timers.set(++seq, { fn, ms }); return seq; }, clearTimeout: (id) => timers.delete(id), URL,
  });
  const cleared = [];
  const site = (url) => { try { return new URL(url).hostname.split('.').slice(-2).join('.'); } catch { return ''; } };
  const f = createForget({ siteOf: (u) => (/^https?:/.test(u) ? site(u) : ''), partitionOf: (wc) => wc.partition,
    forgets: (_p, s) => forgotten.includes(s), clear: async (p, origins) => { cleared.push([p, origins.sort()]); } });
  let ids = 0;
  const tab = (partition = 'persist:kona') => { const wc = Object.assign(new EventEmitter(), { id: ++ids, partition }); f.track(wc); return wc; };
  const go = (wc, url) => wc.emit('did-navigate', {}, url);
  const frame = (wc, url) => wc.emit('did-frame-navigate', {}, url, 200, 'OK', false);
  const elapse = () => { const due = [...timers.values()]; timers.clear(); due.forEach((t) => t.fn()); return due.map((t) => t.ms); };
  return { f, tab, go, frame, elapse, cleared, timers };
}
const BASE = ['http://forget.test', 'http://www.forget.test', 'https://forget.test', 'https://www.forget.test'];

test("A site to forget loses its data 30 s after its last tab closes or leaves it, with every origin it used", () => {
  const t = setup();
  const a = t.tab(); const b = t.tab();
  t.go(a, 'https://mail.forget.test/inbox'); t.frame(a, 'https://auth.forget.test/frame'); t.frame(a, 'https://ads.other.test/x');
  t.go(b, 'https://forget.test/');
  a.emit('destroyed');
  assert.equal(t.timers.size, 0); // another tab is still on the site
  t.go(b, 'https://other.test/'); // the last one leaves it
  assert.deepEqual(t.elapse(), [30000]);
  assert.deepEqual(t.cleared, [['persist:kona', [...BASE, 'https://auth.forget.test', 'https://mail.forget.test'].sort()]]);
});

test('Coming back within the 30 s keeps the data; other sites and other profiles are left alone', () => {
  const t = setup();
  const a = t.tab();
  t.go(a, 'https://forget.test/'); t.go(a, 'https://sso.test/login'); t.go(a, 'https://forget.test/home'); // a sign-in round trip
  assert.deepEqual(t.elapse(), []);
  const other = t.tab('persist:kona-work');
  t.go(other, 'https://keep.test/'); other.emit('destroyed');
  t.go(t.tab('persist:kona-work'), 'https://forget.test/'); // the same site, open in another profile
  a.emit('destroyed');
  t.elapse();
  assert.deepEqual(t.cleared.map(([p]) => p), ['persist:kona']);
  // private windows (no profile partition) are never tracked
  const priv = t.tab(null); t.go(priv, 'https://forget.test/'); priv.emit('destroyed');
  assert.deepEqual(t.elapse(), []);
});

test('Forgetting a suffix that is itself a site leaves its www site alone', () => {
  const cleared = [];
  const { createForget } = load('main/security/forget-sites.js', {}, { setTimeout: (fn) => fn(), clearTimeout() {}, URL });
  const f = createForget({ siteOf: (u) => (u ? new URL(u).hostname : ''), partitionOf: () => 'persist:kona', // each host is a site
    forgets: () => true, clear: async (_p, origins) => { cleared.push(...origins); } });
  const wc = Object.assign(new EventEmitter(), { id: 1 }); f.track(wc);
  wc.emit('did-navigate', {}, 'https://sp.gov.br/'); wc.emit('destroyed');
  assert.deepEqual(cleared.sort(), ['http://sp.gov.br', 'https://sp.gov.br']);
});

test('On quit, the sites to forget go at once: those waiting and those still open', async () => {
  const t = setup();
  assert.equal(t.f.flush(), null); // nothing to do: quitting isn't held
  const a = t.tab(); t.go(a, 'https://forget.test/');
  const b = t.tab(); t.go(b, 'https://keep.test/');
  await t.f.flush();
  assert.deepEqual(t.cleared.map(([, o]) => o), [BASE]);
});
