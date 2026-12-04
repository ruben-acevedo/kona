'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, mockIpc } = require('./helpers');

const lt = (extra = {}) => {
  const ipc = mockIpc();
  const m = load('main/features/live-text.js', {
    fs: { readFileSync: () => 'page' }, child_process: { spawn() { throw new Error('no OCR in tests'); } }, os: { tmpdir: () => '/tmp' }, path: require('path'), '../ipc': ipc, '../paths': { preload: (f) => f },
    electron: { clipboard: { writeText() {} }, webContents: { fromId: () => extra.wc || null }, app: { on() {} } },
  });
  m.registerLiveText();
  return { m, ipc };
};

test('live text: OCR pixels become CSS pixels, and one-item lists from PowerShell count as lists', () => {
  const { m } = lt();
  // image captured at 2 pixels per CSS pixel; PowerShell wrote the single word as an object, not a list
  const lines = m.layout([
    { t: 'Luau tonight', w: [{ t: 'Luau', x: 20, y: 40, w: 80, h: 30 }, { t: 'tonight', x: 110, y: 40, w: 140, h: 30 }] },
    { t: '7 PM', w: { t: '7', x: 20, y: 90, w: 16, h: 30 } },
    { t: 'empty', w: [] },
  ], 2);
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0].words[1], { t: 'tonight', x: 55, y: 20, w: 70, h: 15 });
  assert.equal(lines[1].words.length, 1);
  assert.equal(m.textOf(lines), 'Luau tonight\n7 PM');
  assert.deepEqual(m.layout({ t: 'one', w: { t: 'one', x: 0, y: 0, w: 10, h: 10 } }, 1).map((l) => l.t), ['one']);
});

test('live text: refuses anything but a tab, a known mode and numeric coordinates', async () => {
  const { ipc } = lt();
  assert.deepEqual(await ipc.call('livetext:run', {}, 7, 10, 10, 'copy', 'en'), { ok: false, error: 'noimage' });
  const tab = { isDestroyed: () => false, getType: () => 'webview' };
  const { ipc: ipc2 } = lt({ wc: tab });
  assert.deepEqual(await ipc2.call('livetext:run', {}, 7, 10, 10, 'delete', 'en'), { ok: false, error: 'invalid' });
  assert.deepEqual(await ipc2.call('livetext:run', {}, 7, 'x', 10, 'copy', 'en'), { ok: false, error: 'invalid' });
});
