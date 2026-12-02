// Suites in the test harness (tests/harness.js), read from the want('<name>') calls in the harness itself.
// `--only` with a name that doesn't exist is rejected before opening Kona (otherwise nothing runs and the
// result comes out green).
const fs = require('fs');
const path = require('path');

const SUITES = [...new Set([...fs.readFileSync(path.join(__dirname, 'harness.js'), 'utf8').matchAll(/want\('([a-z]+)'\)/g)].map((m) => m[1]))].sort();

/** Exits with an error if `only` ("a,b") contains an unknown suite. */
function checkOnly(only) {
  const unknown = String(only || '').split(',').map((x) => x.trim()).filter((x) => x && !SUITES.includes(x));
  if (!unknown.length) return;
  console.error(`Unknown suite: ${unknown.join(', ')}. Available: ${SUITES.join(', ')}`);
  process.exit(2);
}

module.exports = { SUITES, checkOnly };
