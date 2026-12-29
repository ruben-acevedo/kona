// Updates the list of the fonts Google Fonts has (main/features/google-fonts.json), which decides when the font page
// offers "Google Fonts". Kona never downloads it by itself: run this before each release and commit what changed.
//
//   node scripts/google-fonts.js
//
// If the download fails, or isn't the list, it says why and leaves the current one as it is.
const fs = require('fs');
const path = require('path');

const LIST = 'https://fonts.google.com/metadata/fonts'; // what the site itself reads; it has no public documentation
const FILE = path.join(__dirname, '..', 'main', 'features', 'google-fonts.json');

/** Replaces the list in `file` and answers how many fonts it has; throws before touching it. */
async function update(file = FILE, get = fetch) {
  const res = await get(LIST, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`${res.status} ${LIST}`);
  const names = JSON.parse(await res.text()).familyMetadataList?.map?.((f) => f?.family);
  // it had 1961 in December 2026: far fewer is not the whole list
  if (!(names?.length > 1000) || !names.every((n) => typeof n === 'string' && n)) throw new Error('the answer is not the list of fonts: has its format changed?');
  fs.writeFileSync(file, `${JSON.stringify(names.sort()).replace(/","/g, '",\n"')}\n`);
  return names.length;
}

if (require.main === module) {
  update()
    .then((n) => console.log(`google-fonts.json: ${n} fonts`))
    .catch((e) => { console.error(`google-fonts: couldn't update the list, so the current one stays (${e.message}${e.cause?.code ? `: ${e.cause.code}` : ''})`); process.exitCode = 1; });
}

module.exports = { update };
