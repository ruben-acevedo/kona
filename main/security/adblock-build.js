'use strict';
// Runs in a utility process (adblock.js forks it): downloads the filter lists, builds the engine and saves
// it serialized. Parsing ~6 MB of filters takes about half a second of CPU; in the main process that
// would freeze every tab (their network requests go through it).
const { net } = require('electron');
const fs = require('fs');
const path = require('path');
const { FiltersEngine, Config, parseFilters } = require('@ghostery/adblocker');

/** The first mirror that answers with something that looks like a list (not an error or a login page). */
async function download(urls, min) {
  let last = new Error('no address');
  for (const url of urls) {
    try {
      const res = await net.fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const text = await res.text();
      if (text.length < min || /^\s*</.test(text)) throw new Error(`not a list: ${url}`);
      return text;
    } catch (e) { last = e; }
  }
  throw last;
}

/** The regional lists uBlock Origin's catalogue assigns to these languages, each with its mirrors. */
const regional = (catalog, languages) => Object.values(JSON.parse(catalog))
  .filter((a) => a?.group === 'regions' && typeof a.lang === 'string' && a.lang.split(' ').some((l) => languages.includes(l)))
  .map((a) => [a.cdnURLs, a.contentURL].flat().filter((u) => /^https:\/\//.test(u)))
  .filter((urls) => urls.length);

/**
 * Adblock Plus's and AdGuard's way of writing procedural filters (#?#, :-abp-has(), :contains()) put in uBlock
 * Origin's, the one the engine reads: it drops the others without a word.
 */
const dialect = (text) => text.split('\n').map((l) => (l.includes('#+js(') ? l
  : l.replace(/#(@?)\?#/, '#$1#').replaceAll(':-abp-has(', ':has(').replaceAll(':-abp-contains(', ':has-text(').replaceAll(':contains(', ':has-text('))).join('\n');

process.parentPort.once('message', async ({ data: { file, own, others, catalog, languages, resources, extra, config, minFilters } }) => {
  try {
    const [res, cat, ...texts] = await Promise.all([download(resources, 50000), download(catalog, 2000), ...[...own, ...others].map((urls) => download(urls, 2000))]);
    // shortcut: a regional list that doesn't download is left out of this build (they live on small servers,
    // and one of them must not hold everything back); keep each list's last good copy if that shows in practice
    const missing = [];
    const local = await Promise.all(regional(cat, languages).map((urls) => download(urls, 200).catch(() => { missing.push(urls[0]); return ''; })));
    const cfg = new Config(config);
    const ours = parseFilters(dialect([...texts.slice(0, own.length), extra].join('\n')), cfg);
    const theirs = parseFilters(dialect([...texts.slice(own.length), ...local].join('\n')), cfg);
    // uBlock's "trusted" scriptlets rewrite pages and requests at will: as in uBlock Origin, only its own lists may use them
    // (and a scriptlet that isn't uBlock's, as Brave's lists have for Brave's own, is left out)
    const scriptlets = new Map(JSON.parse(res).scriptlets.flatMap((s) => [s.name, ...(s.aliases || [])].map((n) => [n, !s.requiresTrust])));
    const allowed = (f) => { if (!f.isScriptInject()) return true; const name = f.parseScript()?.name || ''; return scriptlets.get(name.endsWith('.js') ? name : `${name}.js`) === true; };
    const engine = new FiltersEngine({ config: cfg, networkFilters: [...ours.networkFilters, ...theirs.networkFilters],
      cosmeticFilters: [...ours.cosmeticFilters, ...theirs.cosmeticFilters.filter(allowed)], preprocessors: [...ours.preprocessors, ...theirs.preprocessors] });
    engine.updateResources(res, `${res.length}`); // uBlock Origin's scriptlets and redirect resources
    const { networkFilters, cosmeticFilters } = engine.getFilters();
    const filters = networkFilters.length + cosmeticFilters.length;
    // a build far smaller than expected is a broken download: the saved engine stays
    if (filters < minFilters) throw new Error(`only ${filters} filters`);
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(`${file}.tmp`, engine.serialize());
    await fs.promises.rename(`${file}.tmp`, file); // never a half-written engine
    process.parentPort.postMessage({ ok: true, filters, missing });
  } catch (e) {
    process.parentPort.postMessage({ ok: false, error: String(e?.message || e) });
  }
});
