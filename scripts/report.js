// Builds the Markdown report from the passes' results.
const fs = require('fs');

const ICON = { PASS: '✅', WARN: '⚠️', FAIL: '❌', INFO: 'ℹ️' };
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function buildReport(passes, file, platformLabel) {
  const all = passes.flatMap((p) => p.results);
  const count = (s) => all.filter((r) => r.status === s).length;
  let md = `# Kona test report — ${platformLabel}\n\n${new Date().toLocaleString('en-US')}\n\n`;
  md += `**${count('PASS')} ok · ${count('WARN')} warnings · ${count('FAIL')} failures** (${all.length} checks)\n\n`;
  md += '**cold** pass: new profile (nothing cached, like the first time someone opens the app). '
    + '**warm** pass: the same profile opened again, panels opened right after startup.\n\n';
  md += 'Performance: “dropped frame” = a frame that took more than 1.5× a monitor frame. '
    + '“Main thread free” = the UI code wasn’t busy; the cost was in the GPU/compositor.\n\n';
  const problems = all.filter((r) => r.status === 'FAIL' || r.status === 'WARN');
  if (problems.length) {
    md += '## Problems found\n\n| | Pass | Group | Check | Details |\n|---|---|---|---|---|\n';
    for (const r of problems) md += `| ${ICON[r.status]} | ${r.pass} | ${esc(r.suite)} | ${esc(r.name)} | ${esc(r.detail)} |\n`;
    md += '\n';
  }
  for (const p of passes) {
    md += `## Pass ${p.pass}\n\n`;
    for (const g of [...new Set(p.results.map((r) => r.suite))]) {
      md += `### ${g}\n\n| | Check | Details |\n|---|---|---|\n`;
      for (const r of p.results.filter((x) => x.suite === g)) md += `| ${ICON[r.status]} | ${esc(r.name)} | ${esc(r.detail)} |\n`;
      md += '\n';
    }
  }
  md += 'Screenshots in the `screens/` folder next to this report. Visual references in `tests/baseline/<system>/`.\n';
  fs.writeFileSync(file, md);
  return { pass: count('PASS'), warn: count('WARN'), fail: count('FAIL') };
}

module.exports = { buildReport };
