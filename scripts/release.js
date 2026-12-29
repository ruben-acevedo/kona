// Publishes a new Kona version on GitHub (the final step of the monthly routine).
//
//   npm run release           → bumps the last number (0.2.0 → 0.2.1)
//   npm run release -- 0.3.0  → a chosen version
//
// Checks that it's on main, with no pending changes and the same as GitHub; changes the version in
// package.json on a release/vX branch, merges it through a pull request (main takes no direct pushes),
// then builds the installer from main and creates Release vX with Kona-Setup (to download), the engine
// and latest.yml (which the installed Kona checks to update itself).
// First: update the list of Google's fonts (node scripts/google-fonts.js), merge what changed and run the full
// suite (npm run test:windows).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PKG = path.join(ROOT, 'package.json');
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...opts });
const fail = (msg) => { console.error(msg); process.exit(1); };

const branch = sh('git', ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
if (branch !== 'main') fail(`Publish only from main (now: ${branch}).`);
if (sh('git', ['status', '--porcelain']).trim()) fail('There are uncommitted changes. Commit them before publishing.');
sh('git', ['fetch', '-q', 'origin', 'main']);
if (sh('git', ['rev-list', '--count', 'HEAD..origin/main']).trim() !== '0') fail('GitHub has commits that aren’t here. Run git pull first.');

const pkg = JSON.parse(fs.readFileSync(PKG, 'utf8'));
const arg = process.argv.slice(2).find((a) => /^\d+\.\d+\.\d+$/.test(a));
const [a, b, c] = pkg.version.split('-')[0].split('.').map(Number);
const version = arg || `${a}.${b}.${c + 1}`;
const tag = `v${version}`;
if (sh('git', ['tag', '--list', tag]).trim() || sh('git', ['ls-remote', '--tags', 'origin', tag]).trim()) fail(`Version ${tag} already exists.`);

console.log(`Publishing Kona ${version} (was: ${pkg.version})…`);
if (version !== pkg.version) {
  const rel = `release/${tag}`;
  sh('git', ['checkout', '-q', '-b', rel]);
  fs.writeFileSync(PKG, fs.readFileSync(PKG, 'utf8').replace(/"version": "[^"]+"/, `"version": "${version}"`));
  sh('git', ['commit', '-q', '-am', `Release ${tag}`]);
  sh('git', ['push', '-q', '-u', 'origin', rel], { stdio: 'inherit' });
  sh('gh', ['pr', 'create', '--base', 'main', '--head', rel, '--title', `Release ${tag}`, '--body', `Bumps the version to ${version}.`], { stdio: 'inherit' });
  // waits for the required checks, then merges and deletes the branch
  for (let i = 0; ; i++) { // right after the push the checks may not be registered yet ("no checks reported")
    try { sh('gh', ['pr', 'checks', rel, '--watch', '--required', '--fail-fast'], { stdio: 'inherit' }); break; } catch (e) {
      if (i >= 12) fail(`The checks of ${rel} failed or never started. Fix them, merge the pull request and run dist.`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10000);
    }
  }
  // GitHub deletes the merged branch itself; gh's --delete-branch then fails with 404 and stops the release
  sh('gh', ['pr', 'merge', rel, '--merge'], { stdio: 'inherit' });
  sh('git', ['checkout', '-q', 'main']);
  sh('git', ['branch', '-D', rel]);
  sh('git', ['pull', '-q', '--ff-only', 'origin', 'main'], { stdio: 'inherit' });
  if (JSON.parse(fs.readFileSync(PKG, 'utf8')).version !== version) fail(`main doesn't have ${version} after the merge.`);
}
// builds everything, uploads to a draft Release (tag vX on the current commit) and publishes at the end (dist.js)
sh('node', ['scripts/dist.js', '--publish'], { stdio: 'inherit' });
