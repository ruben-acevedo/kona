// Suítes da bateria (tests/harness.js), lidas das chamadas want('<nome>') do próprio harness.
// `--only` com um nome que não existe é recusado antes de abrir o Kona (senão nada roda e o
// resultado sai verde).
const fs = require('fs');
const path = require('path');

const SUITES = [...new Set([...fs.readFileSync(path.join(__dirname, 'harness.js'), 'utf8').matchAll(/want\('([a-z]+)'\)/g)].map((m) => m[1]))].sort();

/** Encerra com erro se `only` ("a,b") tiver suíte desconhecida. */
function checkOnly(only) {
  const unknown = String(only || '').split(',').map((x) => x.trim()).filter((x) => x && !SUITES.includes(x));
  if (!unknown.length) return;
  console.error(`Suíte desconhecida: ${unknown.join(', ')}. Existem: ${SUITES.join(', ')}`);
  process.exit(2);
}

module.exports = { SUITES, checkOnly };
