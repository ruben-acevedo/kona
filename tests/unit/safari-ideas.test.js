'use strict';
// The 0.5.10 round (ideas from Safari): address bar answers (D2) and what can be tested without a window.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { load, source, mockIpc } = require('./helpers');

function smartRenderer(lang = 'en') {
  const globals = { i18n: { lang, locale: lang }, settings: {}, URL };
  vm.runInNewContext(source('renderer/omnibox-smart.js'), globals, { filename: require.resolve('../../renderer/omnibox-smart.js') });
  return globals;
}

test('Weather questions in three languages give the place; other text gives nothing', () => {
  const { weatherQuery } = smartRenderer();
  const cases = {
    'weather lisbon': 'lisbon', 'Weather in New York': 'New York', 'forecast for Paris': 'Paris', 'tokyo weather': 'tokyo',
    'tempo em São Paulo': 'São Paulo', 'previsão do tempo no Rio de Janeiro': 'Rio de Janeiro', 'clima em Curitiba': 'Curitiba',
    'clima en Madrid': 'Madrid', 'el tiempo en Sevilla': 'Sevilla', 'Lima clima': 'Lima',
  };
  for (const [q, place] of Object.entries(cases)) assert.equal(weatherQuery(q, null), place, q);
  // no place: the city of the computer's time zone, or nothing when it isn't known
  for (const q of ['weather', 'weather today', 'tempo', 'clima', 'clima hoje', 'previsão do tempo', 'el tiempo']) {
    assert.equal(weatherQuery(q, 'Sao Paulo'), 'Sao Paulo', q);
    assert.equal(weatherQuery(q, null), null, q);
  }
  for (const q of ['https://weather.com', 'pizza', '', null, 'x'.repeat(90) + ' weather', 'weather tomorrow']) {
    assert.equal(weatherQuery(q, 'Sao Paulo'), null, String(q));
  }
});

test('Flight numbers need a known airline unless the word "flight" is typed', () => {
  const { flightQuery } = smartRenderer();
  assert.deepEqual({ ...flightQuery('LA 3456') }, { code: 'LA', number: '3456', id: 'LA3456', url: 'https://www.flightaware.com/live/flight/LA3456' });
  assert.equal(flightQuery('aa100').id, 'AA100');
  assert.equal(flightQuery('ha 11').id, 'HA11'); // Hawaiian, the site's example
  assert.equal(flightQuery('vb 6'), null); // Visual Basic, not a flight
  assert.equal(flightQuery('G3 1234').id, 'G31234');
  assert.equal(flightQuery('voo XQ 12').id, 'XQ12');
  assert.equal(flightQuery('flight ZZ 0042').number, '42');
  for (const q of ['ps5', 'XQ 12', 'LA 34567', 'LA', 'route 66', 'iphone 15', 'ab12cd']) assert.equal(flightQuery(q), null, q);
});

test('Weather codes map to a short description and an icon, night clear sky is a moon', () => {
  const { weatherLook } = smartRenderer();
  assert.deepEqual([...[0, 2, 3, 45, 53, 63, 81, 73, 95, 1000].map((c) => weatherLook(c).icon)], ['sun', 'cloud', 'cloud', 'cloud', 'rain', 'rain', 'rain', 'snow', 'storm', 'cloud']);
  assert.equal(weatherLook(0, false).icon, 'moon');
  assert.equal(weatherLook(95).text, 'Thunderstorm');
  assert.equal(weatherLook(0).text, 'Clear sky');
});

function smartMain(responses, env = {}) {
  const ipc = mockIpc(), asked = [];
  const ses = { fetch: async (url, opts) => {
    asked.push({ url, opts });
    const hit = Object.entries(responses).find(([k]) => url.includes(k));
    if (!hit) throw new Error('offline');
    return { ok: hit[1] !== 404, status: hit[1] === 404 ? 404 : 200, json: async () => hit[1] };
  } };
  const electron = { session: { fromPartition: (p) => { assert.equal(p, 'kona-suggest'); return ses; } }, app: { getLocale: () => 'pt-BR', getSystemLocale: () => env.locale || 'pt-BR', getPreferredSystemLanguages: () => ['en-US', 'pt-BR'] } };
  const mod = load('main/features/smart-answers.js', { electron, '../ipc': ipc }, { process: { env: {} }, AbortSignal });
  mod.registerSmartAnswers();
  return { mod, asked, call: (ch, ...a) => ipc.call(ch, {}, ...a) };
}

test('Wikipedia card: matching title only, safe links and images, no cookies', async () => {
  const summary = { type: 'standard', title: 'Albert Einstein', description: 'physicist', extract: 'German-born theoretical physicist.',
    thumbnail: { source: 'https://upload.wikimedia.org/a.jpg' }, content_urls: { desktop: { page: 'https://pt.wikipedia.org/wiki/Albert_Einstein' } } };
  const { call, asked } = smartMain({ 'search/title': { pages: [{ title: 'Albert Einstein', key: 'Albert_Einstein' }] }, 'page/summary/Albert_Einstein': summary });
  const card = await call('smart:wiki', 'einstein', 'pt');
  assert.deepEqual(card, { lang: 'pt', qid: '', title: 'Albert Einstein', description: 'physicist', extract: 'German-born theoretical physicist.', thumb: 'https://upload.wikimedia.org/a.jpg', url: 'https://pt.wikipedia.org/wiki/Albert_Einstein', others: [] });
  assert.ok(asked.every((a) => a.opts.credentials === 'omit'));
  assert.match(asked[0].url, /^https:\/\/pt\.wikipedia\.org\/w\/rest\.php\/v1\/search\/title\?q=einstein&limit=5$/);
  // an unknown language asks the system's edition and English; bad input asks nothing
  const before = asked.length;
  await call('smart:wiki', 'einstein', 'xx');
  assert.deepEqual(asked.slice(before, before + 2).map((a) => a.url.slice(0, 26)), ['https://pt.wikipedia.org/w', 'https://en.wikipedia.org/w']);
  const n = asked.length;
  for (const q of ['', '   ', 42, 'x'.repeat(121)]) assert.equal(await call('smart:wiki', q, 'en'), null);
  assert.equal(asked.length, n);
});

test('Word meanings: the language comes from the page, the UI or Windows, written in the word\'s own language for Portuguese and Spanish', async () => {
  const ptPage = "[[Imagem:x.jpg|thumb]]\n={{-pt-}}=\n==Substantivo==\n{{flex.pt|fs=cadeira}}\n# [[objeto]] do [[mobiliário]] sobre o qual se [[assentar|assenta]]\n#* ''exemplo''\n# [[disciplina]] escolar<ref>x</ref>\n\n={{-gl-}}=\n==Substantivo==\n# outra coisa";
  const esPage = "== {{lengua|es}} ==\n=== Etimología ===\n==== {{sustantivo femenino|es}} ====\n;1 {{csem|vivienda}}: {{plm|edificación}} destinada a [[vivienda]].\n;2: {{plm|domicilio}}.\n==== {{verbo|es}} ====\n;1: no";
  const { call, asked } = smartMain({
    'en.wiktionary.org/api/rest_v1/page/definition/cadeira': { gl: [{ partOfSpeech: 'Noun', language: 'Galician', definitions: [{ definition: 'chair' }] }], pt: [{ partOfSpeech: 'Noun', language: 'Portuguese', definitions: [{ definition: 'chair' }] }] },
    'pt.wiktionary.org/w/api.php?action=parse&page=cadeira': { parse: { wikitext: ptPage } },
    'en.wiktionary.org/api/rest_v1/page/definition/casa': { pt: [{ partOfSpeech: 'Noun', language: 'Portuguese', definitions: [{ definition: 'house' }] }], es: [{ partOfSpeech: 'Noun', language: 'Spanish', definitions: [{ definition: 'house' }] }] },
    'es.wiktionary.org/w/api.php?action=parse&page=casa': { parse: { wikitext: esPage } },
    'en.wiktionary.org/api/rest_v1/page/definition/chaise': { fr: [{ partOfSpeech: 'Noun', language: 'French', definitions: [{ definition: 'chair' }] }] },
  });
  // UI in English, page in English, Windows also in Portuguese: a Portuguese word gets its Portuguese meaning (not the Galician one listed first)
  const c = await call('smart:define', 'cadeira', 'en', 'en');
  assert.equal(c.pos, 'Substantivo');
  assert.deepEqual(c.defs, ['objeto do mobiliário sobre o qual se assenta', 'disciplina escolar']);
  assert.equal(c.url, 'https://pt.wiktionary.org/wiki/cadeira');
  // a word in two languages: the page says which
  const es = await call('smart:define', 'casa', 'en', 'es-MX');
  assert.deepEqual([es.pos, ...es.defs], ['sustantivo femenino', 'Edificación destinada a vivienda.', 'Domicilio.']);
  // any other language: English definitions from English Wiktionary
  const fr = await call('smart:define', 'chaise', 'en', '');
  assert.deepEqual([fr.language, fr.defs[0]], ['French', 'chair']);
  assert.ok(!asked.some((a) => /fr\.wiktionary/.test(a.url)));
});

test('Wikipedia card comes from another edition when the UI one has no article (Fabio Akita only in Portuguese)', async () => {
  const summary = { type: 'standard', title: 'Fabio Akita', extract: 'Programador brasileiro.', content_urls: { desktop: { page: 'https://pt.wikipedia.org/wiki/Fabio_Akita' } } };
  const responses = { 'en.wikipedia.org/w/rest.php': { pages: [{ title: 'Fabio Vitaioli' }] }, 'pt.wikipedia.org/w/rest.php': { pages: [{ title: 'Fabio Akita', key: 'Fabio_Akita' }] }, 'pt.wikipedia.org/api/rest_v1/page/summary/Fabio_Akita': summary };
  const { call } = smartMain(responses);
  assert.equal((await call('smart:wiki', 'fabio akita', 'en')).url, 'https://pt.wikipedia.org/wiki/Fabio_Akita');
  // a disambiguation in the first edition moves on to the next
  const { call: call2 } = smartMain({ ...responses, 'en.wikipedia.org/w/rest.php': { pages: [{ title: 'Fabio Akita', key: 'Fabio_Akita' }] }, 'en.wikipedia.org/api': { type: 'disambiguation', extract: 'x' } });
  assert.equal((await call2('smart:wiki', 'fabio akita', 'en')).title, 'Fabio Akita');
});

test('Predictive Wikipedia: half-typed names, questions, a subject inside a phrase, Wikidata facts', () => {
  const { mod } = smartMain({});
  const hits = (...t) => ({ pages: t.map((title) => ({ title })) });
  assert.equal(mod.pickWikiPage('albert ein', hits('Albert Einstein')).title, 'Albert Einstein');
  assert.equal(mod.pickWikiPage('pizz', hits('Pizza')), null); // too short to guess
  assert.equal(mod.pickWikiPage('albert ein', hits('Albert', 'Albert Einstein')), null); // only the top hit may complete
  for (const [q, want] of [['quem é Fabio Akita?', 'Fabio Akita'], ['who was Einstein', 'Einstein'], ['o que é bitcoin', 'bitcoin'], ['lula wikipedia', 'lula'], ['história do Brasil', 'Brasil']]) assert.equal(mod.cleanQuery(q), want);
  const found = (...t) => ({ query: { search: t.map((title) => ({ title })) } });
  assert.equal(mod.pickFromSearch('neymar idade', found('Neymar', 'Instituto Neymar Jr.')).title, 'Neymar');
  assert.equal(mod.pickFromSearch('melhor pizza perto de mim', found('Cininha de Paula', 'Wikipédia')), null);
  assert.equal(mod.pickFromSearch('x', null), null);
  const row = (p, v, label) => ({ p: { value: `http://www.wikidata.org/prop/direct/${p}` }, v: { value: v }, ...(label ? { vLabel: { value: label } } : {}) });
  const props = { P569: 'born', P106: 'occupation', P856: 'website', P1082: 'population', P17: 'country' };
  const f = mod.factsOf({ results: { bindings: [row('P569', '1879-03-14T00:00:00Z', '1879-03-14T00:00:00Z'), row('P106', 'Q1', 'physicist'), row('P106', 'Q2', 'writer'),
    row('P106', 'Q3', 'Q3'), row('P856', 'javascript:alert(1)', 'javascript:alert(1)'), row('P1082', '5', '5'), row('P1082', '9', '9'), row('P17', 'Q4', 'Germany')] } }, props);
  assert.deepEqual(f, { born: '1879-03-14', occupation: ['physicist', 'writer'], population: '9', country: 'Germany' });
  assert.equal(mod.factsOf({ results: { bindings: [] } }, props), null);
});

test('Wikipedia card is skipped for loose matches, disambiguations, odd links and failures', async () => {
  const { mod } = smartMain({});
  const page = (title) => ({ pages: [{ title }] });
  assert.ok(mod.pickWikiPage('einstein', page('Albert Einstein')));
  assert.ok(mod.pickWikiPage('São Paulo', page('Sao Paulo')));
  assert.ok(mod.pickWikiPage('rio de janeiro city', page('Rio de Janeiro')));
  assert.equal(mod.pickWikiPage('best pizza near me', page('Pizza')), null);
  assert.equal(mod.pickWikiPage('pizza', page('Pizza Hut chain restaurant')), null);
  assert.equal(mod.pickWikiPage('x', { pages: [] }), null);
  // found by a redirect ("lula" → the article's other name), or a later hit when the first doesn't fit
  assert.equal(mod.pickWikiPage('akitaonrails', { pages: [{ title: 'Fabio Akita', matched_title: 'AkitaOnRails' }] }).title, 'Fabio Akita');
  assert.equal(mod.pickWikiPage('fabio akita', { pages: [{ title: 'Fabio Attard' }, { title: 'Fabio Akita' }] }).title, 'Fabio Akita');
  assert.equal(mod.pickWikiPage('x', null), null);
  assert.equal(mod.wikiCard({ type: 'disambiguation', extract: 'Many' }, 'en'), null);
  assert.equal(mod.wikiCard({ extract: '  ' }, 'en'), null);
  // Wikipedia now serves its pictures from thumb.wikimedia.org too
  assert.equal(mod.wikiCard({ title: 'T', extract: 'E', thumbnail: { source: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a.jpg' } }, 'en').thumb, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a.jpg');
  const odd = mod.wikiCard({ title: 'T', extract: 'E', thumbnail: { source: 'https://evil.test/a.jpg' }, content_urls: { desktop: { page: 'javascript:alert(1)' } } }, 'es');
  assert.equal(odd.thumb, '');
  assert.equal(odd.url, 'https://es.wikipedia.org/');
  const failing = smartMain({ 'wikipedia.org': 404 }); // found nowhere
  assert.equal(await failing.call('smart:wiki', 'einstein', 'en'), null);
  // offline: an error, not "nothing found", so the UI asks again later instead of keeping an empty answer
  const offline = smartMain({});
  await assert.rejects(offline.call('smart:wiki', 'einstein', 'en'));
  // searches for doing or buying something never ask Wikipedia
  const { call: callIntent, asked: askedIntent } = smartMain({});
  for (const q of ['how to tie a tie', 'como fazer bolo', 'best laptop 2026', 'restaurants near me', 'login gmail']) assert.equal(await callIntent('smart:wiki', q, 'en'), null, q);
  assert.equal(askedIntent.length, 0);
});

test('Weather asks the place, then the forecast in the local unit; nothing for unknown places', async () => {
  const geo = { results: [{ name: 'Lisboa', admin1: 'Lisboa', country: 'Portugal', latitude: 38.7, longitude: -9.1 }] };
  const forecast = { current: { temperature_2m: 21.6, apparent_temperature: 20.2, weather_code: 2, wind_speed_10m: 11.4, is_day: 1 }, daily: { temperature_2m_max: [24.4], temperature_2m_min: [15.5] } };
  const { call, asked } = smartMain({ 'v1/search': geo, 'v1/forecast': forecast });
  assert.deepEqual(await call('smart:weather', 'lisboa', 'pt'), { place: 'Lisboa', region: 'Lisboa', country: 'Portugal', temp: 22, feels: 20, code: 2, wind: 11, high: 24, low: 16, unit: 'C', day: true });
  assert.match(asked[0].url, /name=lisboa&count=1&language=pt/);
  assert.doesNotMatch(asked[1].url, /fahrenheit/);
  const us = smartMain({ 'v1/search': geo, 'v1/forecast': forecast }, { locale: 'en-US' });
  assert.equal((await us.call('smart:weather', 'lisboa', 'en')).unit, 'F');
  assert.match(us.asked[1].url, /temperature_unit=fahrenheit/);
  const none = smartMain({ 'v1/search': { results: [] } });
  assert.equal(await none.call('smart:weather', 'atlantis', 'en'), null);
  assert.equal(await none.call('smart:weather', '', 'en'), null);
  const broken = smartMain({ 'v1/search': geo, 'v1/forecast': { current: {} } });
  assert.equal(await broken.call('smart:weather', 'lisboa', 'en'), null);
});

/* ── D12: price drop alerts ── */
function priceMain(opts = {}) {
  const ipc = mockIpc(), shown = [], fetched = [];
  const page = { id: 5, isDestroyed: () => false, getType: () => 'webview', getURL: () => opts.url || 'https://shop.test/p/1',
    executeJavaScriptInIsolatedWorld: async (world) => { assert.equal(world, 1994); if (opts.pageThrows) throw new Error('gone'); return opts.pieces; } };
  class Notification { constructor(o) { this.o = o; shown.push(this); } on(ev, fn) { this.click = fn; } show() { this.shown = true; } static isSupported() { return true; } }
  const host = { send: (...a) => (opts.sent || []).push(a), executeJavaScriptInIsolatedWorld: async (world, [{ code }]) => { assert.equal(world, 1994); (opts.parsed || []).push(code); return opts.found; } };
  const win = { isDestroyed: () => false, isMinimized: () => true, restore() { this.restored = true; }, show() {}, focus() { this.focused = true; } };
  const electron = { webContents: { fromId: (id) => (id === 5 ? page : null) }, Notification, BrowserWindow: { fromWebContents: () => win },
    session: { fromPartition: (p) => ({ fetch: async (url, o) => { fetched.push({ p, url, o }); if (opts.headThrows && o.method === 'HEAD') throw new Error('offline'); if (opts.wakes && fetched.length === 1) throw new Error('offline'); if (opts.fetchThrows && !(opts.online && o.method === 'HEAD')) throw new Error('offline'); return { ok: opts.ok !== false, headers: { get: () => opts.type || 'text/html; charset=utf-8' }, arrayBuffer: async () => { const b = Buffer.isBuffer(opts.html) ? opts.html : Buffer.from((fetched.length === 1 && opts.portal) || opts.html || ''); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } }; } }) } };
  const mod = load('main/features/price-watch.js', { electron, '../ipc': ipc, fs: { readFileSync: () => '/* page */' }, '../paths': require('../../main/paths') }, { process: { env: {} }, AbortSignal, TextDecoder });
  mod.registerPriceWatch({ partitionFor: () => opts.partition ?? 'persist:kona' });
  return { mod, shown, fetched, win, call: (ch, ...a) => ipc.call(ch, { sender: host }, ...a) };
}

test('Prices are read from JSON-LD products, offers lists, graphs and meta tags, in every number format', () => {
  const { mod } = priceMain();
  const P = (o) => mod.parsePrice({ ld: [JSON.stringify(o)] });
  assert.deepEqual({ ...P({ '@type': 'Product', name: 'Blender', offers: { price: '199.90', priceCurrency: 'brl' } }) }, { price: 199.9, currency: 'BRL', title: 'Blender' });
  assert.equal(P({ '@graph': [{ '@type': 'WebPage' }, { '@type': ['Product'], offers: [{ '@type': 'AggregateOffer', lowPrice: 49 }] }] }).price, 49);
  assert.equal(P([{ '@type': 'BreadcrumbList' }, { '@type': 'Product', offers: { priceSpecification: { price: 12.5, priceCurrency: 'USD' } } }]).currency, 'USD');
  assert.equal(P({ '@type': 'Product', offers: { price: 'free' } }), null);
  assert.equal(P({ '@type': 'Article', offers: { price: 10 } }), null);
  assert.equal(P({ '@graph': [{ '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', item: { '@type': 'Product', name: 'One of many', offers: { price: 79 } } }] }] }), null);
  assert.equal(mod.parsePrice({ ld: ['{broken', JSON.stringify({ '@type': 'Product', offers: { price: 3 } })] }).price, 3);
  assert.deepEqual({ ...mod.parsePrice({ meta: { 'product:price:amount': '1.299,90', 'product:price:currency': 'EUR', 'og:title': 'Sofa' } }) }, { price: 1299.9, currency: 'EUR', title: 'Sofa' });
  assert.equal(mod.parsePrice({ meta: { 'itemprop:price': '89.99', 'itemprop:priceCurrency': 'USD' } }).price, 89.99);
  assert.equal(mod.parsePrice({}), null);
  assert.equal(mod.parsePrice(), null);
  const n = mod.toNumber;
  assert.deepEqual([n('1,299.90'), n('1.299,90'), n('49,90'), n('1,299'), n('R$ 1.299'), n('1.299.000'), n('1299.9'), n(15), n(-3), n('0'), n('abc'), n(null), n(1e9)],
    [1299.9, 1299.9, 49.9, 1299, 1299, 1299000, 1299.9, 15, null, null, null, null, null]);
});

test('Prices are read from a fetched page HTML, entities and odd attribute quotes included', () => {
  const { mod } = priceMain();
  const html = `<html><head><meta property="og:title" content="Chair &amp; table"><meta property='product:price:amount' content='75.00'>
    <script type="application/ld+json">{"@type":"Product","name":"Desk","offers":{"price":"310.00","priceCurrency":"GBP"}}</script></head>
    <body><span itemprop="price" content="99"></span></body></html>`;
  const pieces = mod.piecesFromHtml(html);
  assert.equal(pieces.meta['og:title'], 'Chair & table');
  assert.equal(pieces.meta['itemprop:price'], '99');
  assert.deepEqual({ ...mod.parsePrice(pieces) }, { price: 310, currency: 'GBP', title: 'Desk' });
  assert.equal(mod.parsePrice(mod.piecesFromHtml(html.replace(/<script[\s\S]*<\/script>/, ''))).price, 75);
  assert.deepEqual(mod.piecesFromHtml(null), { ld: [], meta: {}, title: '', heading: '' });
});

test('Data kept from before the address changed: the same page (another size) or another one', () => {
  const { mod } = priceMain();
  const page = (name, price, title, path) => ({ ld: [JSON.stringify({ '@type': 'Product', name, offers: { price, priceCurrency: 'EUR' } })], meta: {}, title, path });
  const flags = (now, before) => { const r = mod.parseOpen({ ...now, before }); return [!!r.kept, !!r.other]; };
  const a = page('A', 10, 'A', '/a');
  assert.deepEqual(flags(a), [false, false]);
  assert.deepEqual(flags(page('B', 10, 'B', '/b'), a), [false, false]);
  assert.deepEqual(flags(page('A', 10, '(1) A', '/a'), a), [true, false]);
  assert.deepEqual(flags(page('A', 10, 'B', '/a'), a), [true, true]);
  assert.deepEqual(flags(page('A', 10, 'A', '/b'), a), [true, true]);
  assert.equal(mod.parseOpen({ ld: [], meta: {}, before: a }), null);
});

test('The written price: one value in one currency, kept with its place; a doubt offers nothing', () => {
  const { mod } = priceMain();
  const W = (...prices) => { const r = mod.parseWritten({ prices, title: 'Lamp', path: ['.price'] }); return r && [r.price, r.currency]; };
  assert.deepEqual([W('R$ 189,90'), W('R$1.299,90'), W('R$ 1.299'), W('$44.99'), W('US$ 1,299.00'), W('49,90 €'), W('€ 1.299'), W('1\u00a0299,90 €')].map((v) => [...v]),
    [[189.9, 'BRL'], [1299.9, 'BRL'], [1299, 'BRL'], [44.99, 'USD'], [1299, 'USD'], [49.9, 'EUR'], [1299, 'EUR'], [1299.9, 'EUR']]);
  assert.deepEqual([...W('R$599,01', 'R$ 599,01')], [599.01, 'BRL']);
  assert.deepEqual([W('$10', '$12'), W('$10', '€10'), W('$0.00'), W(), mod.parseWritten(null)], [null, null, null, null, null]);
  assert.deepEqual({ ...mod.parseWritten({ prices: ['$5'], title: 'Lamp', path: ['.price'] }) }, { price: 5, currency: 'USD', title: 'Lamp', written: ['.price'] });
});

test('The published price comes first; the written one covers its absence and data left behind by another product', () => {
  const { mod } = priceMain();
  const page = (path, written, ld) => ({ ld: ld ? [JSON.stringify({ '@type': 'Product', name: ld[0], offers: { price: ld[1], priceCurrency: 'USD' } })] : [], meta: {}, title: path, path, written: written && { prices: [written[1]], title: written[0], path: ['.p'] } });
  const open = (now, before) => { const r = mod.parseOpen({ ...now, before }); return r && [r.price, !!r.written, !!r.kept, !!r.other]; };
  assert.deepEqual(open(page('/a', ['A', '$9'], ['A', 8])), [8, false, false, false]);
  assert.deepEqual(open(page('/a', ['A', '$9'])), [9, true, false, false]);
  assert.equal(open(page('/a')), null);
  const a = page('/a', ['A', '$9']);
  assert.deepEqual(open(page('/b', ['B', '$7']), a), [7, true, false, false]);
  assert.deepEqual(open(page('/b', ['A', '$9']), a), [9, true, true, true]); // not redrawn yet
  assert.deepEqual(open(page('/b', ['B', '$9']), a), [9, true, true, false]); // the title is new, the price may not be: waits before offering
  // several products published, none of them the page's: a list. The page's own first, or a price it also shows: a product
  const ld = (...names) => names.map((name, i) => JSON.stringify({ '@type': 'Product', name, offers: { price: 10 + i, priceCurrency: 'USD' } }));
  const many = (o) => open({ meta: {}, path: '/x', written: null, ld: [], ...o });
  assert.equal(many({ ld: ld('Red lamp', 'Blue chair'), title: 'Bargains' }), null);
  assert.deepEqual(many({ ld: ld('Red lamp', 'Blue chair'), title: 'Red lamp | Store' }), [10, false, false, false]);
  const same = [['Red lamp', 10], ['Blue chair', 10]].map(([name, price]) => JSON.stringify({ '@type': 'Product', name, offers: { price, priceCurrency: 'USD' } }));
  assert.equal(many({ ld: same, title: 'Everything at $10' }), null);
  assert.deepEqual(many({ ld: ld('Men&#39;s Runner', 'Sock'), title: "Men's Runner" }), [10, false, false, false]);
  assert.equal(many({ ld: ld('Raspberry Pi 4 Model B', 'Raspberry Pi 5'), title: 'Raspberry Pi Products', heading: 'Raspberry Pi' }), null);
  assert.deepEqual(many({ ld: ld('BILLY Bookcase - black oak, 31 inches', 'BILLY shelf'), title: 'BILLY Bookcase - black' }), [10, false, false, false]);
  assert.deepEqual(many({ ld: ld('T-Shirt - S', 'T-Shirt - M'), title: 'T-Shirt | Store', heading: 'T-Shirt' }), [10, false, false, false]);
  assert.deepEqual(many({ ld: ld('Samsung Galaxy Watch 6', 'USB charger'), title: 'Galaxy Watch 6' }), [10, false, false, false]);
  const item = (price, title = '') => ({ price, title });
  assert.equal(many({ meta: { 'itemprop:price': '35' }, items: [item('35', 'Cap'), item('35', 'Mug')], title: 'Bargains' }), null);
  assert.deepEqual(many({ meta: { 'itemprop:price': '99' }, items: [item('99', 'Lampa'), item('49', 'Krzesło')], title: 'Lampa | Sklep' }), [99, false, false, false]);
  assert.deepEqual(many({ meta: { 'itemprop:price': '35' }, items: [item('35'), item('35')] }), [35, false, false, false]);
  const micro = { meta: { 'itemprop:price': '35' }, items: [item('35'), item('40')] };
  assert.equal(many(micro), null);
  assert.deepEqual(many({ ...micro, written: { prices: ['$35'], title: 'A', path: ['.p'] } }), [35, false, false, false]);
  assert.equal(mod.parseOpen(page('/a', ['A', '$9'], ['A', 8])).text.price, 9);
  const p = page('/a', ['A', '$9'], ['A', 9]);
  assert.deepEqual(open(page('/b', ['B', '$7'], ['A', 9]), p), [7, true, true, false]); // the store never replaces what it published
  assert.deepEqual(open(page('/b', ['A', '$9'], ['A', 9]), p), [9, true, true, true]);
});

test('The open page price, background checks through the profile only, and the drop notification', async () => {
  const pieces = { ld: [JSON.stringify({ '@type': 'Product', name: 'Kettle', offers: { price: 40, priceCurrency: 'EUR' } })], meta: {} };
  const a = priceMain({ pieces });
  assert.equal((await a.call('price:detect', 5)).price, 40);
  assert.equal(await a.call('price:detect', 99), null);
  assert.equal(await priceMain({ pieces, url: 'kona://settings' }).call('price:detect', 5), null);
  assert.equal(await priceMain({ pageThrows: true }).call('price:detect', 5), null);
  const html = '<script type="application/ld+json">{"@type":"Product","offers":{"price":"35","priceCurrency":"EUR"}}</script>';
  const b = priceMain({ html });
  assert.equal((await b.call('price:check', 'https://shop.test/p/1')).price, 35);
  assert.equal(b.fetched[0].p, 'persist:kona');
  for (const bad of ['javascript:alert(1)', 'file:///c:/x', 42, 'https://' + 'x'.repeat(2001)]) assert.equal(await b.call('price:check', bad), null);
  assert.equal(await priceMain({ html, partition: 'kona-private-abcdef123456' }).call('price:check', 'https://shop.test/p/1'), null);
  assert.equal(await priceMain({ html, ok: false }).call('price:check', 'https://shop.test/p/1'), null);
  assert.equal(await priceMain({ html, type: 'application/pdf' }).call('price:check', 'https://shop.test/p/1'), null);
  // a store that doesn't answer couldn't be checked; without internet, that says nothing of the store
  assert.equal(await priceMain({ fetchThrows: true, online: true }).call('price:check', 'https://shop.test/p/1'), null);
  assert.equal((await priceMain({ html, wakes: true }).call('price:check', 'https://shop.test/p/1')).price, 35); // the internet came back right after: the store is asked again
  assert.equal((await priceMain({ html, portal: '<h1>Sign in to the Wi-Fi</h1>' }).call('price:check', 'http://shop.test/p/1')).price, 35); // nor had the first answer come from the store
  const cut = priceMain({ fetchThrows: true });
  assert.deepEqual({ ...(await cut.call('price:check', 'https://shop.test/p/1')) }, { offline: true });
  // a hotel's sign-in page takes the place of an http: store, and the internet isn't there yet
  assert.deepEqual({ ...(await priceMain({ html: '<h1>Sign in to the Wi-Fi</h1>', headThrows: true }).call('price:check', 'http://shop.test/p/1')) }, { offline: true });
  assert.equal(await priceMain({ html: '<h1>Sold out</h1>' }).call('price:check', 'http://shop.test/p/1'), null);
  assert.equal(cut.fetched[1].o.credentials, 'omit');
  assert.ok(!cut.fetched[1].url.includes('shop.test')); // nothing of the product leaves
  const list = ['Red lamp', 'Blue chair'].map((name, i) => `<script type="application/ld+json">{"@type":"Product","name":"${name}","offers":{"price":${10 + i}}}</script>`).join('');
  assert.equal(await priceMain({ html: `<title>Bargains</title><h1>Bargains</h1>${list}` }).call('price:check', 'https://shop.test/p/1'), null);
  assert.equal((await priceMain({ html: `<title>Shop</title><h1 class="t"><b>Red</b> lamp</h1>${list}` }).call('price:check', 'https://shop.test/p/1')).price, 10);
  const latin = Buffer.from('<meta charset="iso-8859-1"><script type="application/ld+json">{"@type":"Product","name":"Ventilação","offers":{"price":5}}</script>', 'latin1');
  assert.equal((await priceMain({ html: latin, type: 'text/html' }).call('price:check', 'https://shop.test/p/1')).title, 'Ventilação');
  assert.equal((await priceMain({ html: latin, type: 'text/html; charset=ISO-8859-1' }).call('price:check', 'https://shop.test/p/1')).title, 'Ventilação');
  // a price read from the text is checked in the same place, never from what the store publishes
  const parsed = [], d = priceMain({ html: html + '</script>`${1}', found: { prices: ['€ 30'], title: 'Kettle', path: ['.now'] }, parsed });
  assert.deepEqual({ ...(await d.call('price:check', 'https://shop.test/p/1', ['.price'])) }, { price: 30, currency: 'EUR', title: 'Kettle', written: ['.now'] });
  assert.ok(parsed[0].includes('["https://shop.test/p/1"]'.slice(1, -1)) && parsed[0].includes('[".price"]'));
  new vm.Script(parsed[0]); // whatever the page has in it stays a string
  assert.equal(await priceMain({ html, found: null }).call('price:check', 'https://shop.test/p/1', ['.price']), null);
  const sent = [];
  const c = priceMain({ sent });
  assert.equal(await c.call('price:notify', { title: 'Price dropped', body: 'Kettle: 40 → 35', url: 'https://shop.test/p/1' }), true);
  assert.equal(c.shown[0].o.title, 'Price dropped');
  c.shown[0].click();
  assert.deepEqual(sent, [['price:open', 'https://shop.test/p/1']]);
  assert.ok(c.win.restored && c.win.focused);
  assert.equal(await c.call('price:notify', { url: 'javascript:1' }), false);
});

/* ── D10: hide distracting items ── */
test('Hidden item selectors can only be plain selectors, and become a display:none style', () => {
  const ipc = mockIpc();
  const electron = { webContents: { fromId: () => null } };
  const fs = { readFileSync: () => '/* page */' };
  const mod = load('main/features/distractions.js', { electron, fs, '../ipc': ipc, '../paths': require('../../main/paths') });
  for (const ok of ['#cookie-banner', 'div.promo > aside:nth-of-type(2)', '[data-ad="1"]']) assert.ok(mod.safeSelector(ok), ok);
  for (const bad of ['', 'a{}', 'x;y', 'body{background:url(x)}', '@import "x"', 'a /* c */', 'div<script>', 'x'.repeat(301), 42, null]) assert.equal(mod.safeSelector(bad), false, String(bad));
  assert.deepEqual(mod.cleanList(['#a', '#a', 'a{', '#b']), ['#a', '#b']);
  assert.equal(mod.cleanList(Array.from({ length: 80 }, (_, i) => '#i' + i)).length, 60);
  assert.deepEqual(mod.cleanList('nope'), []);
  assert.equal(mod.cssFor(['#a', '.b']), '#a { display: none !important; }\n.b { display: none !important; }');
});

test('Picking reports each hidden item, Esc ends, Ctrl+Z brings one back and the style follows the list', async () => {
  const ipc = mockIpc(), events = new Map(), sent = [], css = [], removed = [];
  let picks = ['#ad'], lastCode = '';
  const wc = {
    id: 3, isDestroyed: () => false, getType: () => 'webview', getURL: () => 'https://news.test/',
    hostWebContents: { send: (...a) => sent.push(a) },
    executeJavaScriptInIsolatedWorld: async (world, [{ code }]) => {
      assert.equal(world, 1995); lastCode = code;
      if (code.startsWith('typeof')) return true;
      if (code.includes('take()')) { const p = picks; picks = []; return p; }
      if (code.includes('back()')) return '#ad';
      return true;
    },
    on: (ev, fn) => events.set(ev, fn), off: (ev) => events.delete(ev), once() {},
    insertCSS: async (text, o) => { css.push([text, o]); return 'key' + css.length; }, removeInsertedCSS: async (k) => removed.push(k),
  };
  const electron = { webContents: { fromId: (id) => (id === 3 ? wc : null) } };
  const mod = load('main/features/distractions.js', { electron, fs: { readFileSync: () => '' }, '../ipc': ipc, '../paths': require('../../main/paths') }, { setInterval: () => 0, clearInterval() {}, setTimeout: (fn) => fn() });
  mod.registerDistractions();
  const call = (ch, ...a) => ipc.call(ch, {}, ...a);
  assert.equal(await call('hide:start', 3), true);
  await events.get('before-mouse-event')({}, { type: 'mouseUp', button: 'left' });
  assert.deepEqual(sent.at(-1), ['hide:picked', { id: 3, selectors: ['#ad'] }]);
  await events.get('before-mouse-event')({}, { type: 'mouseUp', button: 'left' }); // nothing new: nothing sent
  assert.equal(sent.length, 1);
  let prevented = false;
  await events.get('before-input-event')({ preventDefault: () => { prevented = true; } }, { type: 'keyDown', key: 'z', control: true });
  assert.deepEqual(sent.at(-1), ['hide:undo', { id: 3, selector: '#ad' }]);
  assert.equal(await call('hide:undo', 3), '#ad');
  await events.get('before-input-event')({ preventDefault() {} }, { type: 'keyDown', key: 'Escape' });
  assert.ok(prevented);
  assert.deepEqual(sent.at(-1), ['hide:done', { id: 3 }]);
  assert.match(lastCode, /stop\(\)/);
  assert.equal(await call('hide:undo', 3), null); // no longer picking
  assert.equal(await call('hide:apply', 3, ['#a', 'b{']), 1);
  assert.deepEqual(css[0], ['#a { display: none !important; }', { cssOrigin: 'user' }]);
  assert.equal(await call('hide:apply', 3, []), 0);
  assert.deepEqual(removed, ['key1']);
  assert.equal(await call('hide:start', 99), false);
  assert.equal(await call('hide:stop', 99), false);
  assert.equal(await call('hide:apply', 99, ['#a']), 0);
});

/* ── D11: picture in picture snapping ── */
test('Picture in picture glides to the nearest side, and to the top or bottom when close to them', () => {
  const mod = load('main/features/pip-snap.js', { electron: { ipcMain: { on() {} }, webContents: {} }, child_process: {}, fs: {}, os: {} }, { process: { platform: 'linux', pid: 1 } });
  const work = { left: 0, top: 0, right: 1920, bottom: 1040 };
  const win = (l, t) => ({ left: l, top: t, right: l + 400, bottom: t + 225 });
  assert.deepEqual({ ...mod.snapTarget(win(1300, 700), work, 16) }, { x: 1504, y: 799 }); // bottom right
  assert.deepEqual({ ...mod.snapTarget(win(100, 50), work, 16) }, { x: 16, y: 16 }); // top left
  assert.deepEqual({ ...mod.snapTarget(win(600, 400), work, 16) }, { x: 16, y: 400 }); // middle: side only, height kept
  assert.deepEqual({ ...mod.snapTarget(win(-300, -100), work, 16) }, { x: 16, y: 16 }); // dragged partly off screen
  // a second screen on the left, with negative coordinates
  assert.deepEqual({ ...mod.snapTarget(win(-900, 500), { left: -1280, top: 0, right: 0, bottom: 1000 }, 20) }, { x: -1260, y: 755 });
  assert.deepEqual({ ...mod.snapTarget(win(-500, 380), { left: -1280, top: 0, right: 0, bottom: 1000 }, 20) }, { x: -420, y: 380 });
  assert.deepEqual({ ...mod.answerDrop('drop 1300 700 1700 925 0 0 1920 1040 16') }, { x: 1504, y: 799 });
  assert.equal(mod.answerDrop('snap 1 2'), null);
  assert.equal(mod.answerDrop('drop 1 2 3'), null);
  assert.equal(mod.pipRunning(), false);
});

test('The PiP helper only runs on Windows, while a tab has a video in picture in picture', () => {
  const handlers = {}, spawned = [];
  const fakeProc = () => { const p = { stdin: { write() {}, end() { p.ended = true; } }, stdout: { on() {} }, on() {}, kill() {} }; spawned.push(p); return p; };
  const mk = (platform) => load('main/features/pip-snap.js', {
    electron: { ipcMain: { on: (ch, fn) => { handlers[ch] = fn; } }, webContents: {} },
    child_process: { spawn: fakeProc }, fs: { writeFileSync() {} }, os: { tmpdir: () => 'C:\\tmp' },
  }, { process: { platform, pid: 7 }, setTimeout: (fn) => fn() });
  const tab = (id) => ({ id, getType: () => 'webview', once() {} });
  mk('linux').registerPipSnap();
  handlers['media:pip']({ sender: tab(1) }, true);
  assert.equal(spawned.length, 0);
  const win = mk('win32');
  win.registerPipSnap();
  handlers['media:pip']({ sender: { id: 9, getType: () => 'window' } }, true); // Kona's own UI: not a page
  assert.equal(spawned.length, 0);
  handlers['media:pip']({ sender: tab(1) }, true);
  handlers['media:pip']({ sender: tab(2) }, true);
  assert.equal(spawned.length, 1);
  assert.equal(win.pipRunning(), true);
  handlers['media:pip']({ sender: tab(1) }, false);
  assert.equal(win.pipRunning(), true);
  handlers['media:pip']({ sender: tab(2) }, false);
  assert.equal(win.pipRunning(), false);
  assert.ok(spawned[0].ended);
});
