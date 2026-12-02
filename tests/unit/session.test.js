'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load, memoryFiles } = require('./helpers');

function session({ locked, snapshot }) {
  const fs = memoryFiles();
  const handlers = new Map();
  const lock = path.join('fixture', 'session.lock');
  if (locked) fs.files.set(lock, '123');
  fs.files.set(path.join('fixture', 'session-recovery.json'), snapshot);
  const api = load('main/session.js', {
    fs, electron: { app: { getPath: () => 'fixture' } },
    './ipc': { onUi() {}, handleUi: (channel, fn) => handlers.set(channel, fn) },
  });
  const reopened = [];
  api.registerSession({
    windowOf: (sender) => sender, partitionOf: (window) => window.partition,
    createWindow: (options) => reopened.push(options),
  });
  api.startSession();
  const call = (channel) => handlers.get('session:' + channel)({ sender: { partition: 'work' } });
  return { api, call, reopened, fs, lock };
}

const saved = JSON.stringify({ windows: ['home', 'work'].map((partition) => ({
  partition, primary: true, tabs: [{ url: 'https://' + partition + '.test' }],
})) });

test('Session ignores stale snapshots after a clean exit and removes its new lock on shutdown', () => {
  const { api, call, fs, lock } = session({ locked: false, snapshot: saved });
  assert.deepEqual(call('recovery'), { crashed: false });
  assert.equal(fs.existsSync(lock), true);
  api.endSession();
  assert.equal(fs.existsSync(lock), false);
});

test('Session reports a crash with a truncated snapshot without reopening windows', () => {
  const { call, reopened } = session({ locked: true, snapshot: '{' });
  assert.deepEqual(call('recovery'), { crashed: true });
  assert.equal(call('restore'), false);
  assert.deepEqual(reopened, []);
});

test('Session prioritizes the requesting profile and restores other windows only once', () => {
  const { call, reopened } = session({ locked: true, snapshot: saved });
  assert.deepEqual(call('recovery').windows.map((w) => w.partition), ['work', 'home']);
  assert.equal(call('restore'), true);
  assert.equal(call('restore'), false);
  assert.deepEqual(reopened, [{ partition: 'home' }]);
});
