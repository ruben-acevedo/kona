'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { source } = require('./helpers');

// objects from the vm context have other prototypes: compare their JSON
const same = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);

// renderer/history.js on its own: a fake localStorage and the few UI globals it reads
function history({ saved = null, priv = false, saveHistory = true } = {}) {
  const store = new Map(saved ? [['h', JSON.stringify(saved)]] : []);
  const timers = [];
  const g = {
    URL, Date, Math, JSON,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    profileKey: () => 'h', library: { isPrivate: () => priv }, settings: { saveHistory },
    isSearchUrl: (u) => u.includes('/search?'), hostOf: (u) => new URL(u).hostname,
    setTimeout: (fn) => timers.push(fn), clearTimeout() {},
  };
  vm.runInNewContext(`${source('renderer/history.js')}\nthis.browseHistory = browseHistory;`, g, { filename: 'renderer/history.js' });
  const flush = () => { timers.splice(0).forEach((fn) => fn()); return JSON.parse(store.get('h')); };
  return { h: g.browseHistory, flush };
}

test('History records visits and searches, and saves them for the profile', () => {
  const { h, flush } = history();
  h.addVisit('https://meet.google.com/abc', 'Meet');
  h.addVisit('https://meet.google.com/abc', 'Meet');
  h.addVisit('https://www.google.com/search?q=x'); // a search page is not a visit
  h.addSearch('  Kona  ');
  h.addSearch('kona');
  const saved = flush();
  same(saved.visits.map((v) => [v.url, v.n]), [['https://meet.google.com/abc', 2]]);
  same(saved.searches.map((s) => [s.q, s.n]), [['kona', 2]]);
});

test('History keeps nothing in private mode or with history off', () => {
  for (const opts of [{ priv: true }, { saveHistory: false }]) {
    const { h } = history(opts);
    h.addVisit('https://a.test/'); h.addSearch('a');
    same(h.data, { searches: [], visits: [] });
  }
});

test('History completes inline only sites visited more than once', () => {
  const now = Date.now();
  const { h } = history({ saved: { searches: [], visits: [
    { url: 'https://meet.google.com/a', n: 2, t: now }, { url: 'https://mercado.test/', n: 1, t: now },
    { url: 'https://docs.test/guide/intro', n: 3, t: now },
  ] } });
  same(h.inlineFor('mee'), { full: 'meet.google.com', url: 'https://meet.google.com/' });
  assert.equal(h.inlineFor('mer'), null);
  assert.equal(h.inlineFor('docs.test/gu').full, 'docs.test/guide/intro');
  assert.equal(h.inlineFor('two words'), null);
});

test('History merges an import, clears from a moment on and survives a damaged save', () => {
  const { h } = history({ saved: { searches: [{ q: 'Kona', n: 1, t: 10 }], visits: [] } });
  h.merge({ searches: [{ q: 'kona', n: 2, t: 20 }], visits: [{ url: 'https://a.test/', title: 'A', n: 1, t: 30 }, { url: 'https://g.test/search?q=1', n: 1, t: 5 }] });
  same(h.data.searches.map((s) => [s.q, s.n, s.t]), [['Kona', 3, 20]]);
  same(h.data.visits.map((v) => v.url), ['https://a.test/']);
  h.clearSince(25);
  same([h.data.searches.length, h.data.visits.length], [1, 0]);
  const { h: fresh } = history({ saved: 'not an object' });
  same(fresh.data, { searches: [], visits: [] });
});
