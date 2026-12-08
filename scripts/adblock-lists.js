// Has Brave changed the filter lists it uses by default? Kona's ad blocker chose its lists with Brave's in view
// (main/security/adblock-lists.json), and REVIEWED below says what Kona does with each of Brave's. This compares
// that with Brave's catalogue as it is today. Once a week .github/workflows/adblock-lists-check.yml runs it and
// opens an issue when they differ; then someone decides whether Kona follows, and records the decision here.
// Following takes no new version of Kona: installed ones read adblock-lists.json from the main branch every day.
//
// It also says when Ghostery has newer uBlock scriptlets than the ones Kona ships (main/security/adblock-resources.json),
// and when Brave has changed its rules for skipping tracking redirects (main/security/adblock-debounce.json): the
// first are code run inside every page and the second decide where pages go, so both come with a release.
//
//   node scripts/adblock-lists.js → prints what changed, as Markdown. Exit code: 0 nothing, 1 something, 2 it failed
//   node scripts/adblock-lists.js --update-resources → brings in Ghostery's latest scriptlets, from a fixed commit
//   node scripts/adblock-lists.js --update-debounce → brings in Brave's latest debounce rules, from a fixed commit
//
// (What is inside each list needs no watching: Kona downloads the lists themselves again every day.)
const CATALOG = 'https://raw.githubusercontent.com/brave/adblock-resources/master/filter_lists/list_catalog.json';
const UBO = 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/';
const BRAVE = 'https://raw.githubusercontent.com/brave/adblock-lists/master/';
const COOKIES = "Kona doesn't hide cookie notices";

// Each address in Brave's default lists and what Kona does with it: 'used', or why it is left out
const REVIEWED = {
  // uBlock's own, which Kona takes bundled: filters.min.txt has the general, yearly and link shortener files inside
  [`${UBO}filters.txt`]: 'used',
  [`${UBO}filters-general.txt`]: 'used',
  [`${UBO}filters-(year).txt`]: 'used',
  [`${UBO}ubo-link-shorteners.txt`]: 'used',
  [`${UBO}badware.txt`]: 'used',
  [`${UBO}privacy.txt`]: 'used',
  [`${UBO}quick-fixes.txt`]: 'used',
  [`${UBO}unbreak.txt`]: 'used',
  [`${UBO}resource-abuse.txt`]: 'used',
  'https://easylist.to/easylist/easylist.txt': 'used',
  'https://easylist.to/easylist/easyprivacy.txt': 'used',
  // Brave's own: the ones Kona downloads are "optional" in adblock-lists.json (a unit test keeps the two in step)
  [`${BRAVE}brave-lists/brave-firstparty.txt`]: 'used',
  [`${BRAVE}brave-lists/brave-firstparty-regional.txt`]: 'used',
  [`${BRAVE}brave-lists/brave-specific.txt`]: 'used',
  [`${BRAVE}brave-unbreak.txt`]: 'used',
  [`${BRAVE}brave-lists/brave-unbreak.txt`]: 'an empty stub: the rules are in brave-unbreak.txt',
  [`${BRAVE}brave-lists/brave-social.txt`]: "blocks Facebook, X and LinkedIn embeds, which Brave's own settings then allow by default",
  [`${BRAVE}brave-lists/brave-sugarcoat.txt`]: 'swaps scripts for replacements only Brave has (SugarCoat)',
  [`${BRAVE}brave-lists/brave-android-specific.txt`]: 'Android only',
  [`${BRAVE}brave-lists/brave-ios-specific.txt`]: 'iOS only',
  [`${BRAVE}brave-lists/brave-cookie-specific.txt`]: COOKIES,
  [`${BRAVE}brave-lists/brave-cookie-notice-blocker-exceptions.txt`]: COOKIES,
  [`${BRAVE}brave-lists/brave-elc-resources.txt`]: `${COOKIES} (and this one swaps consent scripts for replacements only Brave has)`,
  [`${UBO}annoyances-cookies.txt`]: COOKIES,
  'https://secure.fanboy.co.nz/fanboy-cookiemonster_ubo.txt': COOKIES,
  'https://secure.fanboy.co.nz/fanboy-mobile-notifications.txt': "hides the banners that push a site's mobile app: not ads",
  'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-agh-online.txt': "Kona's scam and malware protection has URLhaus (main/security/safe-browsing.js)",
};

// uBlock adds one file a year (filters-2026.txt…): they count as one address, or every January would look like news.
// And GitHub serves a branch under two spellings (master, refs/heads/master): one address too
const same = (url) => url.replace('/refs/heads/', '/').replace(/\/filters-\d{4}\.txt$/, '/filters-(year).txt');

/** What Brave's default lists have that was never reviewed (added), and what was reviewed and is no longer there (gone). */
function compare(catalog, reviewed = REVIEWED) {
  const now = new Map(); // address → the list of Brave's it is in
  for (const list of Array.isArray(catalog) ? catalog : []) {
    if (list?.default_enabled === true) for (const source of list.sources || []) if (typeof source?.url === 'string') now.set(same(source.url), list.title);
  }
  // an empty answer is a catalogue that changed shape, not Brave dropping every list
  if (!now.size) throw new Error("no default lists found in Brave's catalogue: has its format changed?");
  return {
    added: [...now].filter(([url]) => !Object.hasOwn(reviewed, url)).map(([url, list]) => ({ url, list })),
    gone: Object.keys(reviewed).filter((url) => !now.has(url)).map((url) => ({ url, was: reviewed[url] })),
  };
}

const report = ({ added, gone }) => [
  "Brave's default filter lists are no longer the ones reviewed for Kona.",
  ...(added.length ? ['', '**Added by Brave**', ...added.map((a) => `- \`${a.url}\` (in "${a.list}")`)] : []),
  ...(gone.length ? ['', "**No longer among Brave's defaults**", ...gone.map((g) => `- \`${g.url}\` (for Kona: ${g.was})`)] : []),
  '',
  'Next: decide whether Kona follows. The lists it downloads are in `main/security/adblock-lists.json`, and a push of that file to `main` is enough: installed Konas read it every day, no release needed. '
    + 'Then record each address in `REVIEWED`, in `scripts/adblock-lists.js`.',
  '',
  `Brave's catalogue: ${CATALOG.replace('raw.githubusercontent.com/brave/adblock-resources/', 'github.com/brave/adblock-resources/blob/')}`,
].join('\n');

// uBlock's scriptlets in the engine's format, as Ghostery publishes them, and the copy Kona ships
const RES_PATH = 'packages/adblocker/assets/ublock-origin/resources.json';
const RES_FILE = require('path').join(__dirname, '..', 'main', 'security', 'adblock-resources.json');
const getOk = async (url, as) => { const res = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (!res.ok) throw new Error(`${res.status} ${url}`); return res[as](); };
// Brave's rules for skipping tracking redirects (main/security/link-skip.js), and the copy Kona ships
const DEB_PATH = 'brave-lists/debounce.json';
const DEB_FILE = require('path').join(__dirname, '..', 'main', 'security', 'adblock-debounce.json');
/** The last commit of `repo` that changed `file`, and the file at that commit. */
async function latest(repo, file) {
  const [{ sha, commit }] = await getOk(`https://api.github.com/repos/${repo}/commits?path=${file}&per_page=1`, 'json');
  const text = await getOk(`https://raw.githubusercontent.com/${repo}/${sha}/${file}`, 'text');
  JSON.parse(text); // a page instead of the file is refused
  return { sha, date: commit.committer.date.slice(0, 10), text };
}
const latestResources = () => latest('ghostery/adblocker', RES_PATH);
const latestDebounce = () => latest('brave/adblock-lists', DEB_PATH);
const resourcesReport = ({ sha, date }) => [
  "Ghostery has newer uBlock scriptlets than the ones Kona ships.", '',
  `Commit: https://github.com/ghostery/adblocker/commit/${sha} (${date})`, '',
  'Scriptlets run inside every page, so they come with a new version of Kona: review the commit, run '
    + '`node scripts/adblock-lists.js --update-resources`, test the ad blocker and release.',
].join('\n');

const debounceReport = ({ sha, date }) => [
  "Brave has changed its rules for skipping tracking redirects (debounce.json).", '',
  `Commit: https://github.com/brave/adblock-lists/commit/${sha} (${date})`, '',
  'They decide where pages go, so they come with a new version of Kona: review the commit, run '
    + '`node scripts/adblock-lists.js --update-debounce`, run the unit tests and release.',
].join('\n');

if (require.main === module) {
  const fs = require('fs');
  if (process.argv.includes('--update-debounce')) {
    latestDebounce()
      .then(({ sha, date, text }) => { fs.writeFileSync(DEB_FILE, text); console.log(`adblock-debounce.json ← brave/adblock-lists@${sha.slice(0, 7)} (${date})`); })
      .catch((e) => { console.error(`adblock-lists: ${e.message}`); process.exitCode = 2; });
  } else if (process.argv.includes('--update-resources')) {
    latestResources()
      .then(({ sha, date, text }) => { fs.writeFileSync(RES_FILE, text); console.log(`adblock-resources.json ← ghostery/adblocker@${sha.slice(0, 7)} (${date})`); })
      .catch((e) => { console.error(`adblock-lists: ${e.message}`); process.exitCode = 2; });
  } else {
    Promise.all([getOk(CATALOG, 'json'), latestResources(), latestDebounce()])
      .then(([catalog, latest, debounce]) => {
        const diff = compare(catalog);
        const parts = [];
        if (diff.added.length || diff.gone.length) parts.push(report(diff));
        if (latest.text !== fs.readFileSync(RES_FILE, 'utf8')) parts.push(resourcesReport(latest));
        if (debounce.text !== fs.readFileSync(DEB_FILE, 'utf8')) parts.push(debounceReport(debounce));
        if (!parts.length) { console.log("Brave's default filter lists are the ones reviewed for Kona, and Kona ships Ghostery's latest scriptlets and Brave's latest debounce rules."); return; }
        console.log(parts.join('\n\n---\n\n'));
        process.exitCode = 1;
      })
      .catch((e) => { console.error(`adblock-lists: ${e.message}`); process.exitCode = 2; });
  }
}

module.exports = { compare, report, REVIEWED };
