'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, mockIpc } = require('./helpers');

test('notes: a passage is found again by its text, and by its neighbours when the text repeats', () => {
  const { locate } = load('preload/notes-page.js');
  const page = 'Hilo is wet. Kona is dry and sunny. Later that week, Kona is dry and sunny again.';
  assert.equal(locate(page, { text: 'Hilo is wet' }), 0);
  // the second "Kona is dry", told apart by what came before it
  assert.equal(locate(page, { text: 'Kona is dry', before: 'that week, ', after: ' and sunny again' }), page.lastIndexOf('Kona is dry'));
  assert.equal(locate(page, { text: 'Kona is dry', before: 'is wet. ', after: ' and sunny.' }), page.indexOf('Kona is dry'));
  // the site rewrote what was around it: the text alone still finds it
  assert.equal(locate('New intro. Kona is dry here.', { text: 'Kona is dry', before: 'is wet. ', after: ' and' }), 11);
  assert.equal(locate(page, { text: 'Maui is windy', before: '', after: '' }), -1);
  assert.equal(locate(page, { text: '' }), -1);
});

test('notes: only clean entries reach the page, and only from a tab', async () => {
  const ipc = mockIpc();
  const ran = [];
  const wc = { id: 7, isDestroyed: () => false, getType: () => 'webview', getZoomFactor: () => 2, once() {},
    insertCSS: async () => 'key', removeInsertedCSS: async () => {},
    executeJavaScriptInIsolatedWorld: async (_w, [{ code }]) => { ran.push(code); return code.startsWith('typeof') ? true : code.includes('.paint(') ? ['gone'] : 'n1'; } };
  const m = load('main/features/notes.js', { fs: { readFileSync: () => 'page' }, '../ipc': ipc, '../paths': { preload: (f) => f },
    electron: { webContents: { fromId: (id) => (id === 7 ? wc : null) } } });
  m.registerNotes();
  assert.deepEqual(m.forPage([{ id: 'a', text: 'x', color: 'red', note: 'hi', url: 'https://secret' }, { id: 1, text: 'x' }, { id: 'b', text: '' }, null]),
    [{ id: 'a', text: 'x', before: '', after: '', color: 'yellow', note: true }]);
  assert.deepEqual(await ipc.call('notes:paint', {}, 7, [{ id: 'gone', text: 'x', color: 'pink' }]), ['gone']);
  assert.deepEqual(await ipc.call('notes:paint', {}, 9, [{ id: 'gone', text: 'x' }]), []); // not a tab
  assert.equal(await ipc.call('notes:at', {}, 7, 100, 60), 'n1');
  assert.ok(ran.includes('__konaNotes.at(50, 30)')); // zoomed page: the click in the page's own pixels
  assert.equal(await ipc.call('notes:at', {}, 7, 'x', 60), null);
});
