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
    './ipc': { onUi: (channel, fn) => handlers.set(channel, fn), handleUi: (channel, fn) => handlers.set(channel, fn) },
  });
  const reopened = [];
  api.registerSession({
    windowOf: (sender) => sender, isPrimary: () => true, partitionOf: (window) => window.partition,
    createWindow: (options) => reopened.push(options),
  });
  api.startSession();
  const call = (channel, data) => handlers.get('session:' + channel)({ sender: { id: 1, partition: 'work' } }, data);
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

test('Session keeps the recovery offer for the next startup when no browser window could make it', () => {
  const { api, call, fs, lock } = session({ locked: true, snapshot: saved });
  api.endSession(); // only an installed app's window was open
  assert.equal(fs.existsSync(lock), true);
  call('recovery');
  api.endSession();
  assert.equal(fs.existsSync(lock), false);
});

test('Session keeps when each tab was last seen and drops a bad date', () => {
  const { api, call } = session({ locked: false, snapshot: saved });
  const seen = Date.now() - 86400000;
  const dates = [seen, Date.now() + 86400000, NaN, Infinity, -5, 'yesterday', undefined];
  call('update', { tabs: dates.map((lastSeen) => ({ url: 'https://a.test', title: 'A', lastSeen })) });
  assert.deepEqual(api.snapshotOf(1).tabs.map((t) => t.lastSeen), [seen, ...Array(6).fill(undefined)]);
});
