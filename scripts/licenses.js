// Builds assets/licenses.json: the licenses of everything that goes inside the app (O4).
//
//   node scripts/licenses.js
//
// It includes the production dependencies (direct and indirect, as npm installs them) with each one's
// license text, and the data sources Kona uses. Chromium has its own file
// (LICENSES.chromium.html, next to Kona.exe), opened by the licenses screen.
// Run by scripts/dist.js before packaging; the result is kept in the repository.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'licenses.json');

const MIT = (holder) => `MIT License

Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

const authorOf = (p) => (typeof p.author === 'string' ? p.author : p.author?.name || '').replace(/\s*[<(].*$/, '').trim();
const repoUrl = (p) => {
  const r = typeof p.repository === 'string' ? p.repository : p.repository?.url || '';
  const gh = r.match(/github(?:\.com[/:]|:)([^/]+\/[^/.#]+)/);
  if (gh) return `https://github.com/${gh[1]}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(r)) return `https://github.com/${r}`; // "owner/repo"
  return p.homepage || `https://www.npmjs.com/package/${p.name}`;
};

const dirs = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { cwd: ROOT, encoding: 'utf8' })
  .trim().split('\n').slice(1); // the 1st line is Kona itself
const seen = new Set();
const packages = [];
for (const dir of dirs) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const id = `${p.name}@${p.version}`;
  if (seen.has(id)) continue;
  seen.add(id);
  const file = fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  const license = typeof p.license === 'string' ? p.license : (p.licenses || []).map((l) => l.type || l).join(' OR ');
  let text = file ? fs.readFileSync(path.join(dir, file), 'utf8').trim() : '';
  if (!text && license === 'MIT') text = MIT(authorOf(p) || `${p.name} contributors`).trim(); // package without the file
  if (!text) throw new Error(`${id}: no license text (${license || 'unknown license'})`);
  packages.push({ name: p.name, version: p.version, license, url: repoUrl(p), text });
}
packages.sort((a, b) => a.name.replace(/^@/, '').localeCompare(b.name.replace(/^@/, '')));

// Open lists of the scam and malware protection (safe-browsing.js) and of the ad blocker (adblock.js)
const data = [
  { name: 'URLhaus (malware-filter)', license: 'CC0-1.0 / MIT', url: 'https://gitlab.com/malware-filter/urlhaus-filter', note: 'Malicious URLs from abuse.ch URLhaus, packaged by malware-filter.' },
  { name: 'OpenPhish Community Feed', license: 'OpenPhish terms of use', url: 'https://openphish.com/', note: 'Free phishing feed for non-commercial use.' },
  { name: 'Phishing.Database', license: 'MIT', url: 'https://github.com/mitchellkrogza/Phishing.Database', note: 'Active phishing domains.' },
  { name: 'EasyList and EasyPrivacy', license: 'GPL-3.0 / CC BY-SA 3.0', url: 'https://easylist.to/', note: 'Ad and tracker filter lists, downloaded by the ad blocker.' },
  { name: 'uBlock Origin filter lists and scriptlets (uAssets)', license: 'GPL-3.0', url: 'https://github.com/uBlockOrigin/uAssets', note: 'Filters, quick fixes, badware, privacy and unbreak lists, and the scriptlets they use, downloaded by the ad blocker.' },
  { name: "Peter Lowe's Ad and tracking server list", license: "See the list's page", url: 'https://pgl.yoyo.org/adservers/', note: 'Ad and tracking servers, downloaded by the ad blocker.' },
  { name: 'Brave filter lists (adblock-lists)', license: 'MPL-2.0', url: 'https://github.com/brave/adblock-lists', note: "Filters for ads that sites serve from their own servers and fixes for sites that break, downloaded by the ad blocker, and the rules for skipping tracking redirects (debounce), which come with Kona." },
  { name: 'Regional filter lists (AdGuard, EasyList and community lists)', license: 'Each under its own (GPL-3.0 or CC BY-SA, most of them)', url: 'https://github.com/gorhill/uBlock/blob/master/assets/assets.json',
    note: "Ad filter lists for sites in the person's languages, chosen from uBlock Origin's catalogue and downloaded by the ad blocker." },
  { name: 'uBlacklist (search result selectors)', license: 'MIT', url: 'https://github.com/ublacklist/builtin', note: "Selectors that find the results on search engines' pages, used to hide sites from them. They come with Kona.", text: MIT('2025 iorate').trim() },
];

// Kona itself and Electron (the same license applies to castLabs' build, with Widevine)
const kona = { name: 'Kona', license: 'MIT', url: 'https://github.com/ruben-acevedo/kona', text: fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8').trim() };
const electron = { name: 'Electron', license: 'MIT', url: 'https://github.com/electron/electron', text: fs.readFileSync(path.join(ROOT, 'node_modules/electron/dist/LICENSE'), 'utf8').trim() };

fs.writeFileSync(OUT, `${JSON.stringify({ kona, electron, packages, data }, null, 1)}\n`);
console.log(`assets/licenses.json: ${packages.length} packages, ${data.length} data sources`);
