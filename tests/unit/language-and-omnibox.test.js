'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { load, source } = require('./helpers');

function language(saved) {
  const writes = [];
  const api = load('main/i18n.js', {
    fs: { readFileSync: () => saved, mkdirSync() {}, renameSync() {}, writeFileSync: (_path, data) => writes.push(JSON.parse(data)) },
    electron: { app: { getPath: () => 'fixture', getPreferredSystemLanguages: () => ['pt-PT'] } },
    '../renderer/i18n/pt-BR.js': require('../../renderer/i18n/pt-BR'),
    '../renderer/i18n/es.js': require('../../renderer/i18n/es'),
  });
  return { api, writes };
}

test('Language falls back to the system after a corrupt preference', () => {
  const { api } = language('{');
  assert.equal(api.startupLanguage(), 'pt-BR');
});

test('Language uses the saved dictionary and preserves missing placeholders', () => {
  const { api } = language('{"lang":"es"}');
  assert.equal(api.startupLanguage(), 'es');
  assert.equal(api.tl('Settings'), 'Configuración');
  assert.equal(api.tl('{name} {missing}', { name: 'Ana' }), 'Ana {missing}');
});

test('Language persists supported changes once and ignores unsupported values', () => {
  const { api, writes } = language('{"lang":"en"}');
  for (const value of ['xx', 'es', 'es', null]) api.setLanguage(value);
  assert.equal(api.currentLanguage(), 'es');
  assert.deepEqual(writes, [{ lang: 'es' }]);
});

function omnibox(lang) {
  const globals = { i18n: { lang, locale: lang }, settings: {}, URL };
  vm.runInNewContext(source('renderer/omnibox-smart.js'), globals, { filename: require.resolve('../../renderer/omnibox-smart.js') });
  return globals;
}

test('Omnibox calculates decimal commas, localized percentages and powers', () => {
  const { calcAnswer } = omnibox('pt-BR');
  assert.equal(calcAnswer('1.234,5 + 2').value, 1236.5);
  assert.equal(calcAnswer('15% de 80').value, 12);
  assert.equal(calcAnswer('2^3^2').value, 512);
});

test('Omnibox keeps huge results finite instead of overflowing while rounding', () => {
  const { calcAnswer } = omnibox('en');
  assert.equal(calcAnswer('10^300').value, 1e300);
  assert.equal(calcAnswer('10^400'), null);
});

test('Omnibox rejects incomplete, oversized and nonfinite calculations', () => {
  const { calcAnswer } = omnibox('en');
  for (const input of ['1+', '(3*4', '2/0', '3'.repeat(120) + '+1', '2 words', '50%']) {
    assert.equal(calcAnswer(input), null, input);
  }
});

test('Omnibox encodes search terms and uses the site home for empty queries', () => {
  const { siteSearchUrl, keywordFor } = omnibox('es');
  const { site } = keywordFor('W');
  assert.equal(siteSearchUrl(site, ' té & café '), 'https://es.wikipedia.org/w/index.php?search=t%C3%A9+%26+caf%C3%A9');
  assert.equal(siteSearchUrl(site, '  '), 'https://es.wikipedia.org/');
});
