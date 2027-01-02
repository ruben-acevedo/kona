'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');
const { siteOf } = (() => { // the real one: the public suffix list decides what a site is
  const { getDomain } = require('tldts-experimental');
  return { siteOf: (h) => (/^[\d.]+$/.test(h) ? h : getDomain(h, { allowPrivateDomains: true, extractHostname: false }) || h) };
})();
const CATALOG = require('../../main/features/search-engines.json');

function setup({ hidden = [], catalog } = {}) {
  const on = {};
  const { createHiddenSites, checkedCatalog } = load('main/features/hidden-sites.js', {
    electron: { ipcMain: { on: (channel, fn) => { on[channel] = fn; } } }, '../paths': { preload: (f) => f },
  });
  const list = [...hidden];
  const h = createHiddenSites({ siteOf, hiddenSitesFor: () => list, ...(catalog === undefined ? {} : { catalog }) });
  const wc = { sent: [], url: '', getURL() { return this.url; }, send(c) { this.sent.push(c); }, isDestroyed: () => false };
  const ask = (channel, ...args) => { const e = { sender: wc }; on[channel](e, ...args); return e.returnValue; };
  return { ...h, checkedCatalog, list, wc, ask, start: (url) => { wc.url = url; return ask('results:start', url); }, hiddenOf: (hosts) => ask('results:hidden', hosts) };
}

test('A hidden site takes its subdomains with it, and no look-alike', () => {
  const { hiddenOf } = setup({ hidden: ['pinterest.com', 'b.co.uk'] });
  assert.deepEqual(hiddenOf(['pinterest.com', 'br.pinterest.com', 'www.pinterest.com', 'a.b.co.uk']), ['pinterest.com', 'br.pinterest.com', 'www.pinterest.com', 'a.b.co.uk']);
  assert.deepEqual(hiddenOf(['pinterest.co.uk', 'notpinterest.com', 'pinterest.com.evil.net', 'c.co.uk']), []);
});

test('Each site of a hosting service is a site of its own', () => {
  const { hiddenOf } = setup({ hidden: ['ana.github.io'] });
  assert.deepEqual(hiddenOf(['ana.github.io', 'blog.ana.github.io', 'bob.github.io', 'github.io']), ['ana.github.io', 'blog.ana.github.io']);
});

test('What a page asks is answered only about the hosts it names, whatever it sends', () => {
  const { hiddenOf } = setup({ hidden: ['pinterest.com'] });
  for (const odd of [null, 'pinterest.com', {}, [null, 3, {}]]) assert.deepEqual(hiddenOf(odd), []);
});

test('The address typed in Settings is kept as its site', () => {
  const { siteFromText } = setup();
  for (const [text, site] of [
    ['pinterest.com', 'pinterest.com'], ['  https://br.pinterest.com/ideas?x=1 ', 'pinterest.com'], ['WWW.Pinterest.com', 'pinterest.com'],
    ['http://a.b.co.uk:8080/x', 'b.co.uk'], ['ana.github.io', 'ana.github.io'], ['http://93.184.216.34/', '93.184.216.34'],
  ]) assert.equal(siteFromText(text), site, text);
  for (const text of ['', '   ', 'pinterest', 'my favorite site.com', 'localhost', 'co.uk', 'github.io', 'ftp://a.com', 'javascript:alert(1)', 'a@b', 'http://', 'pinterest.com,quora.com', 'pinterest.com;', 'pinterest.*', 'pinterest..com', '.com', '.co.uk', '-.com', `${'a'.repeat(64)}.com`, `${'a.'.repeat(130)}com`, '192.168', '7', 'ana@example.com', 'mailto:a@b.com', '"pinterest.com"', null, 7]) assert.equal(siteFromText(text), '', String(text));
});

test('Only a page of results gets the catalogue, in any country', () => {
  const { start } = setup();
  for (const url of ['https://www.google.com/search?q=a', 'https://www.google.com.br/search?q=a', 'https://www.google.co.uk/search?q=a', 'https://www.google.de/search?q=a', 'https://www.google.cat/search?q=a']) assert.ok(start(url)?.length, url);
  for (const url of ['https://www.google.evil.com/search?q=a', 'https://www.google.com.evil.net/search?q=a', 'https://www.google.us.com/search?q=a', 'https://www.google.eu.org/search?q=a', 'https://www.google.co.com/search?q=a', 'https://www.google.com.de/search?q=a', 'https://www.google.xx/search?q=a', 'https://mail.google.com/search?q=a', 'http://www.google.com/search?q=a', 'https://example.com/', 'about:blank', 'nonsense', null]) assert.equal(start(url), null, String(url));
});

test('The site a menu offers to hide is the result’s, never the search engine’s own', () => {
  const { start, siteAt, wc, ask } = setup();
  const click = (c) => { assert.equal(ask('results:clicked', c), null); return siteAt(wc); }, at = (link, ...hosts) => click({ link, hosts });
  assert.equal(at('br.pinterest.com', 'br.pinterest.com'), '', 'not a page of results');
  start('https://www.google.com.br/search?q=a');
  assert.equal(siteAt(wc), '', 'no click yet');
  assert.equal(at('br.pinterest.com', 'br.pinterest.com'), 'pinterest.com');
  assert.equal(at('', 'br.pinterest.com', 'www.pinterest.com'), 'pinterest.com', 'a masked link, and a name of one site');
  assert.equal(at('', 'pinterest.com', 'pinterest.co.uk'), '', 'a name of two sites');
  assert.equal(at('google.github.io', 'google.github.io'), 'google.github.io', 'not the engine’s: a site of its own');
  assert.equal(at('translate.google.com', 'pinterest.com'), '', 'a link of the engine');
  assert.equal(at('support.google.com', 'support.google.com'), '');
  assert.equal(click(null), '', 'no result there');
  assert.equal(at(''), '', 'only a name: no site to say');
  for (const odd of [3, 'x', {}, { hosts: 'x.com' }, { link: '', hosts: [{}] }, { hosts: ['x.com'] }]) assert.equal(click(odd), '', JSON.stringify(odd));
  assert.equal(at('x.com', 'x.com'), 'x.com');
  wc.url = 'http://example.com/';
  assert.equal(siteAt(wc), '', 'a page that says nothing took its place');
  start('https://example.com/');
  assert.equal(siteAt(wc), '', 'left the results');
});

test('Open pages of results are told of a change, the others are not', () => {
  const { start, changed, wc } = setup();
  start('https://example.com/'); changed();
  assert.deepEqual(wc.sent, []);
  start('https://www.google.com/search?q=a'); changed();
  assert.deepEqual(wc.sent, ['results:changed']);
  wc.isDestroyed = () => true; changed();
  assert.equal(wc.sent.length, 1);
});

test('A catalogue that is not one is refused whole, and then no page is touched', () => {
  const { checkedCatalog } = setup();
  assert.ok(checkedCatalog(CATALOG));
  const broken = (change) => { const c = structuredClone(CATALOG); change(c); return c; };
  for (const c of [null, 3, [], {}, { engines: {} }, { engines: [null] },
    broken((x) => { x.engines[0].host = 'www.*.com'; }), broken((x) => { x.engines[0].host = 'com'; }), broken((x) => { x.engines[0].pages = []; }),
    broken((x) => { x.engines[0].pages[0].path = 'search'; }), broken((x) => { x.engines[0].pages[0].query = { udm: 'x' }; }),
    broken((x) => { x.engines[0].pages[0].results = []; }), broken((x) => { x.engines[0].pages[0].results[0].item = ''; }),
    broken((x) => { x.engines[0].pages[0].results[0].item = 'a{}body'; }), broken((x) => { x.engines[0].pages[0].results[0].link = 7; }),
    broken((x) => { x.engines[0].pages[0].results[0].item = 'a'.repeat(2000); }),
  ]) assert.equal(checkedCatalog(c), null, JSON.stringify(c)?.slice(0, 80));
  assert.equal(setup({ catalog: { engines: 1 } }).start('https://www.google.com/search?q=a'), null);
});
