// Monthly routine, step 1: moves Electron/Chromium to castLabs' newest stable version
// (with Widevine). Changes the version in scripts/electron-win.js and the official npm Electron (the
// WSL/Linux one) to the same version. The Windows download happens on the next "npm run windows".
//
//   npm run update-electron            → only the same major version (e.g. 45.x → 45.y; safer)
//   npm run update-electron -- --major → also accepts a new major version (46, 47…)
//
// Then: npm run test:windows (full suite) and, if it passes, npm run release.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(__dirname, 'electron-win.js');
const { VERSION } = require('./electron-win');
const major = process.argv.includes('--major');

const parse = (v) => v.replace(/^v/, '').split('+')[0].split('.').map(Number);
const newer = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };

(async () => {
  const res = await fetch('https://api.github.com/repos/castlabs/electron-releases/releases?per_page=60', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'kona-build' },
  });
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status}`);
  const current = parse(VERSION);
  const stable = (await res.json())
    .filter((r) => !r.prerelease && !r.draft && /^v\d+\.\d+\.\d+\+wvcus$/.test(r.tag_name))
    .filter((r) => major || parse(r.tag_name)[0] === current[0]);
  const best = stable.reduce((b, r) => (!b || newer(parse(r.tag_name), parse(b.tag_name)) ? r : b), null);
  if (!best || !newer(parse(best.tag_name), current)) {
    console.log(`Electron is already on the newest version${major ? '' : ` of the ${current[0]} line`}: ${VERSION}.`);
    return;
  }
  const tag = best.tag_name;
  const plain = tag.slice(1).split('+')[0];
  console.log(`Electron ${VERSION} → ${tag.slice(1)} (publicado em ${best.published_at.slice(0, 10)})`);
  const src = fs.readFileSync(FILE, 'utf8');
  fs.writeFileSync(FILE, src.replace(/const TAG = '[^']+';/, `const TAG = '${tag}';`));
  execFileSync('npm', ['install', '--save-dev', '--save-exact=false', `electron@^${plain}`], { cwd: ROOT, stdio: 'inherit' });
  console.log(`\nDone. Now: npm run test:windows (downloads the new Electron and runs the full suite);
if it passes, npm run release.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
