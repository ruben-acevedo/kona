'use strict';
// Runs in a utility process (adblock.js forks it): downloads the filter lists, builds the engine and saves
// it serialized. Parsing ~6 MB of filters takes about half a second of CPU; in the main process that
// would freeze every tab (their network requests go through it).
const { net } = require('electron');
const fs = require('fs');
const path = require('path');
const { FiltersEngine, Config, parseFilters } = require('@ghostery/adblocker');
const { urlskipLines } = require('./link-skip');

/**
 * The first mirror that answers with something that looks like a list (not an error or a login page). When every
 * mirror says the list is no longer there (no such file, or one left empty), the error says so: gone.
 */
async function download(urls, min) {
  let last = new Error('no address');
  let gone = 0;
  for (const url of urls) {
    try {
      const res = await net.fetch(url, { signal: AbortSignal.timeout(30000) });
      if (res.status === 404 || res.status === 410) gone++;
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const text = await res.text();
      const page = /^\s*</.test(text);
      if (!page && text.length < min) gone++;
      if (page || text.length < min) throw new Error(`not a list: ${url}`);
      return text;
    } catch (e) { last = e; }
  }
  last.gone = urls.length > 0 && gone === urls.length;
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

// Kona's catalogue of lists (adblock-lists.json) is read again from its repository before each build, so that a
// list that moves needs no new version of Kona. That file must not be able to do more than the copy the app came
// with: lists only from the publishers Kona already uses; and the ones allowed uBlock's trusted scriptlets (own), and
// its catalogue, only from uBlock's own addresses. On GitHub a publisher is its repository and branch: under the
// repository alone, a commit of anyone's fork can be asked for. The scriptlets themselves are code run inside every
// page: they never come from the network, only from the file the app ships with (adblock-resources.json).
const UBLOCK = ['https://ublockorigin.github.io/', 'https://cdn.jsdelivr.net/gh/uBlockOrigin/uAssetsCDN@main/', 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/',
  'https://raw.githubusercontent.com/gorhill/uBlock/master/', 'https://cdn.jsdelivr.net/gh/gorhill/uBlock@master/'];
const GHOSTERY = ['https://raw.githubusercontent.com/ghostery/adblocker/master/', 'https://cdn.jsdelivr.net/gh/ghostery/adblocker@master/']; // mirrors of lists
const PUBLISHERS = [...UBLOCK, ...GHOSTERY, 'https://easylist.to/', 'https://pgl.yoyo.org/',
  'https://raw.githubusercontent.com/brave/adblock-lists/master/', 'https://cdn.jsdelivr.net/gh/brave/adblock-lists@master/'];
// (in plain characters and as the network stack reads it: no "../", "%2F" or "//" to lead out of the publisher's folder)
const from = (publishers) => (url) => typeof url === 'string' && /^https:\/\/[\w.~@/?=&+-]+$/.test(url) && !url.slice(8).includes('//')
  && URL.canParse(url) && new URL(url).href === url && publishers.some((p) => url.startsWith(p));
const mirrors = (v, ok) => Array.isArray(v) && v.length > 0 && v.length <= 6 && v.every(ok);
const lists = (v, ok) => Array.isArray(v) && v.length <= 40 && v.every((m) => mirrors(m, ok));
/** The catalogue as the build takes it, or null when it has another shape or an address from somewhere else. */
const checked = (c) => (c && lists(c.own, from(UBLOCK)) && c.own.length > 0 && lists(c.others, from(PUBLISHERS)) && lists(c.optional, from(PUBLISHERS))
  && mirrors(c.catalog, from(UBLOCK))
  ? { own: c.own, others: c.others, optional: c.optional, catalog: c.catalog } : null);

process.parentPort.once('message', async ({ data: { file, remote = [], languages, extra, config, minFilters, resources: res, ...bundled } }) => {
  try {
    // shortcut: when the repository doesn't answer, the catalogue that came with the app is used, not the last one
    // read from there; save the last good one if lists start moving often
    const text = remote.length ? await download(remote, 200).catch(() => '') : '';
    let read = null;
    try { read = checked(JSON.parse(text)); } catch { /* no catalogue there, or not one */ }
    const { own, others, optional = [], catalog } = read || bundled;
    const missing = [];
    // an optional list that is no longer there (renamed, removed, emptied) is left out and said: it must not stop the
    // others from updating. One whose servers don't answer is another matter: the saved engine stays for the next try
    const spared = (urls) => download(urls, 2000).catch((e) => { if (!e.gone) throw e; missing.push(urls[0]); return ''; });
    const [cat, ...texts] = await Promise.all([download(catalog, 2000),
      ...[...own, ...others].map((urls) => download(urls, 2000)), ...optional.map(spared)]);
    // shortcut: a regional list that doesn't download is left out of this build (they live on small servers,
    // and one of them must not hold everything back); keep each list's last good copy if that shows in practice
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
    // uBlock's $urlskip filters, which the engine drops: only from uBlock's own lists, as uBlock allows them (link-skip.js)
    const skips = texts.slice(0, own.length).flatMap(urlskipLines);
    await fs.promises.writeFile(`${file}.skip.tmp`, JSON.stringify(skips));
    await fs.promises.rename(`${file}.skip.tmp`, `${file}.skip`);
    await fs.promises.writeFile(`${file}.tmp`, engine.serialize());
    await fs.promises.rename(`${file}.tmp`, file); // never a half-written engine
    process.parentPort.postMessage({ ok: true, filters, skips: skips.length, missing, lists: read ? 'repository' : text ? 'refused' : 'app' });
  } catch (e) {
    process.parentPort.postMessage({ ok: false, error: String(e?.message || e) });
  }
});
