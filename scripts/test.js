// Runs the test suite (tests/harness.js) and writes tests/output/report.md.
//
//   npm test                      → two passes: new profile ("cold") and reused profile ("warm")
//   npm test -- --net             → includes real sites (Wikipedia, GitHub)
//   npm test -- --update-baseline → rewrites the reference screenshots in tests/baseline/
//   npm test -- --only=endereco   → only some suites (a test focused on one feature; only the cold pass)
//     suites: abertura, primeiras, paginas, abas, janela, bugs, endereco, menu, biblioteca, sugestoes, perfis, visual
//
// The app opens on screen during the tests. Don't use the mouse while they run.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const electron = require('electron');
const { launchEnv } = require('./env');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'tests', 'output');
const PROFILE = path.join(OUT, 'profile');
const args = process.argv.slice(2);
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
require('../tests/suites').checkOnly(ONLY);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

function run(pass) {
  console.log(`\n━━━ Pass “${pass}” ━━━`);
  const { env, flags } = launchEnv({
    KONA_TEST_PASS: pass,
    KONA_TEST_OUT: OUT,
    KONA_TEST_PROFILE: PROFILE,
    KONA_TEST_NET: args.includes('--net') ? '1' : '0',
    KONA_TEST_UPDATE_BASELINE: args.includes('--update-baseline') ? '1' : '0',
    KONA_TEST_ONLY: ONLY,
  });
  spawnSync(electron, ['--mute-audio', path.join(ROOT, 'tests', 'harness.js'), ...flags], { stdio: ['ignore', 'inherit', 'ignore'], env, cwd: ROOT });
  const file = path.join(OUT, `results-${pass}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { pass, results: [{ pass, suite: 'harness', name: 'the pass produced no results', status: 'FAIL', detail: '' }] };
}

const passes = ONLY ? [run('cold')] : [run('cold'), run('warm')];
const { buildReport } = require('./report');
const { pass, warn, fail } = buildReport(passes, path.join(OUT, 'report.md'), 'WSL / Linux');
console.log(`\n${pass} ok · ${warn} warnings · ${fail} failures — report in tests/output/report.md`);
process.exit(fail ? 1 : 0);
