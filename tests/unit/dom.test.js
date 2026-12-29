'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const cases = require('./dom/scenarios');

test('Renderer units in an isolated DOM', { timeout: 120000 }, async t => {
  const results = new Map();
  const parts = Math.min(4, os.availableParallelism()); // several Electrons at once, each with its share of the cases
  await Promise.all(Array.from({ length: parts }, (_, part) => host(t, `${part}/${parts}`, results)));
  for (const [name] of cases) await t.test(name, () => {
    assert.ok(results.has(name), 'Missing renderer result');
    assert.ifError(results.get(name).error && new Error(results.get(name).error));
  });
});

async function host(t, part, results) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kona-unit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const env = { ...process.env, HOME: dir, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir,
    KONA_COVERAGE: process.env.NODE_V8_COVERAGE || '', KONA_DOM_PART: part };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_V8_COVERAGE;
  const child = spawn(require('electron'), ['--headless', '--mute-audio', '--ozone-platform=headless', '--disable-background-networking',
    '--disable-component-update', '--user-data-dir=' + dir, require.resolve('./dom/host')], {
    env, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], signal: t.signal,
  });
  let stderr = '';
  child.stderr.on('data', data => { stderr += data; });
  child.on('message', msg => results.set(msg.name, msg));
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  assert.equal(code, 0, stderr);
}
