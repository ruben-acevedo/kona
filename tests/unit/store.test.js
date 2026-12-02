'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('./helpers');

// The store runs on a real temporary folder: the disk is what it is about.
function store(globals) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kona-store-'));
  test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const electron = { app: { getPath: () => dir }, safeStorage: { isEncryptionAvailable: () => false } };
  return { dir, ...load('main/data/store.js', { fs, electron }, globals) };
}

test('Store reads a missing, damaged or null file as the fallback', () => {
  const { dir, readJSON } = store();
  const file = path.join(dir, 'x.json');
  assert.deepEqual(readJSON(file, { a: 1 }), { a: 1 });
  fs.writeFileSync(file, '{');
  assert.deepEqual(readJSON(file, []), []);
  fs.writeFileSync(file, 'null');
  assert.deepEqual(readJSON(file, {}), {});
});

test('Store writes atomically into folders it creates, leaving no temporary file', () => {
  const { dir, readJSON, writeJSON } = store();
  const file = path.join(dir, 'deep', 'x.json');
  writeJSON(file, { ok: true });
  assert.deepEqual(readJSON(file), { ok: true });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['x.json']);
});

test('Profile store keeps lists as arrays in damaged files and forgets the profile on disk', () => {
  const { dir, profileStore } = store();
  fs.mkdirSync(path.join(dir, 'vault'));
  fs.writeFileSync(path.join(dir, 'vault', 'persist_kona-abcd.json'), '{"entries":null,"extra":1}');
  const vault = profileStore('vault', ['entries', 'never']);
  assert.deepEqual(vault.get('persist:kona-abcd'), { entries: [], never: [], extra: 1 });
  vault.get('persist:kona').entries.push('e');
  vault.save('persist:kona');
  assert.ok(fs.existsSync(path.join(dir, 'vault', 'persist_kona.json')));
  vault.forget('persist:kona');
  assert.ok(!fs.existsSync(path.join(dir, 'vault', 'persist_kona.json')));
  assert.deepEqual(vault.get('persist:kona').entries, []);
});

test('Debounced save waits for quiet, but never past maxWait', () => {
  const timers = [];
  let now = 1000;
  const { debounced } = store({ setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout() {}, Date: { now: () => now } });
  const save = debounced(() => {}, 800, 3000);
  save();
  assert.equal(timers.at(-1).ms, 800);
  now = 3500;
  save();
  assert.equal(timers.at(-1).ms, 500);
});

test('Only Kona profile partitions are profiles', () => {
  const { isProfilePartition, partitionFileName } = store();
  for (const p of ['persist:kona', 'persist:kona-ab12']) assert.ok(isProfilePartition(p));
  for (const p of ['kona', 'persist:kona-AB12', 'persist:kona-a', 'persist:other', null]) assert.ok(!isProfilePartition(p));
  assert.equal(partitionFileName('persist:kona-ab12'), 'persist_kona-ab12');
});
