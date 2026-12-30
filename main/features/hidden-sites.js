'use strict';
// Hidden sites: the ones the person chose not to see in search results. The list is a setting of the profile
// (settings.hiddenSites, plus what a private window hides, until it closes); what a page of results and a result
// are is in search-engines.json, not in code. The page side (preload/page-results.js) finds the results and asks
// here, by host, which ones are hidden: the list itself never goes to a page's process.
// Nothing recognised (the engine changed, a catalogue that isn't one): the results show as the engine sent them.
const { ipcMain } = require('electron');
const paths = require('../paths');

const PRELOADS = 999; // the isolated world of the preloads

/* ───────────── The catalogue ───────────── */
// It holds selectors and plain values only: no code, and no patterns that could be slow to match.
const some = (v, max, ok) => Array.isArray(v) && v.length > 0 && v.length <= max && v.every(ok);
const selector = (v) => typeof v === 'string' && /^[^{}]{1,500}$/.test(v);
const maybe = (v) => v === undefined || selector(v);
const isResult = (r) => !!r && selector(r.item) && selector(r.link) && [r.cite, r.icon, r.name].every(maybe);
const isPage = (p) => !!p && typeof p.path === 'string' && /^\/[\w./-]*$/.test(p.path)
  && !!p.query && typeof p.query === 'object' && Object.values(p.query).every((v) => some(v, 20, (x) => typeof x === 'string')) && some(p.results, 20, isResult) && maybe(p.groups);
const isEngine = (e) => !!e && typeof e.host === 'string' && /^([a-z0-9-]+\.)+([a-z0-9-]+|\*)$/.test(e.host) && some(e.pages, 20, isPage);
/** The catalogue's engines, or null when any part of it has another shape. */
const checkedCatalog = (c) => (some(c?.engines, 20, isEngine) ? c.engines : null);

// what can come after "www.google.": com, a country, or both. Not every public suffix: anyone may have google.us.com
const COUNTRY = /^(com|cat|[a-z]{2}|com?\.[a-z]{2})$/;

/** deps: { siteOf(host) → site, hiddenSitesFor(wc) → the sites hidden for that tab } */
function createHiddenSites({ siteOf, hiddenSitesFor, catalog = require('./search-engines.json') }) {
  const engines = checkedCatalog(catalog) || [];
  const open = new Map(); // tab → the engine whose results it shows

  function engineOf(url) {
    let u;
    try { u = new URL(url); } catch { return null; }
    if (u.protocol !== 'https:') return null;
    return engines.find(({ host }) => (host.endsWith('.*')
      ? u.hostname.startsWith(host.slice(0, -1)) && COUNTRY.test(u.hostname.slice(host.length - 1))
      : u.hostname === host)) || null;
  }
  // (Google's links go from google.com.br to google.com: in any country it is its own)
  const brandOf = (site) => site.split('.')[0];
  const isOwn = (engine, host) => brandOf(siteOf(host)) === brandOf(siteOf(engine.host.replace(/\*$/, 'com')));

  // synchronous on purpose, both: a result that waited for its answer would show for a moment
  ipcMain.on('results:start', (e, url) => {
    const wc = e.sender, engine = engineOf(url);
    for (const tab of open.keys()) if (tab === wc || tab.isDestroyed()) open.delete(tab);
    if (engine) open.set(wc, engine);
    e.returnValue = engine?.pages || null;
  });
  // a result known only by its name ("pinterest", page-results.js) is matched with the name in the site's address
  ipcMain.on('results:hidden', (e, hosts) => {
    const sites = new Set(hiddenSitesFor(e.sender)), brands = new Set([...sites].map(brandOf));
    e.returnValue = Array.isArray(hosts) ? hosts.filter((h) => typeof h === 'string' && (sites.has(siteOf(h)) || brands.has(h))) : [];
  });

  return {
    attach: (ses) => ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-results.js') }),
    /** The list changed: the open pages of results look again. */
    changed() { for (const wc of open.keys()) if (!wc.isDestroyed()) wc.send('results:changed'); },
    /** The site of the result just right-clicked, or '' (no result, or a link of the engine's own). */
    async siteAt(wc) {
      const engine = open.get(wc);
      if (!engine) return '';
      const at = await wc.executeJavaScriptInIsolatedWorld(PRELOADS, [{ code: 'globalThis.konaResult?.()' }]).catch(() => null);
      return at?.result.includes('.') && !isOwn(engine, at.link) && !isOwn(engine, at.result) ? siteOf(at.result) : '';
    },
    /** The site of an address typed by the person, or '' when it isn't one. */
    siteFromText(text) {
      const t = String(text ?? '').trim();
      let u;
      try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`); } catch { return ''; }
      if (!/^https?:$/.test(u.protocol) || !/^[a-z0-9._-]+$/.test(u.hostname)) return '';
      if (/^[\d.]+$/.test(u.hostname)) return t.includes('.') ? u.hostname : ''; // a bare number reads as an IP address
      const site = siteOf(u.hostname);
      return site.includes('.') && siteOf(`x.${site}`) === site ? site : ''; // not a word, nor an ending alone (co.uk)
    },
  };
}

module.exports = { createHiddenSites, checkedCatalog };
