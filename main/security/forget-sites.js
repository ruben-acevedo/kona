'use strict';
// "Forget this site when I close it" (AC3d), as Brave's "Forget me when I close this site" (Shields' forget first-party
// storage): when the last tab of a site with the choice on closes or leaves it, the site's cookies and stored data
// are deleted, after the 30 s Brave waits too (kBraveEphemeralStorageKeepAliveTimeInSeconds: a reload, a quick
// return or a sign-in that goes to another site and comes back keep them). What is still open when Kona closes goes then.
// Electron deletes cookies by registrable domain but everything else by origin, so the origins the site used in its
// tabs (its subdomains, as pages and frames) are remembered while they are open.
const KEEP = 30000;

/**
 * deps: { siteOf(url) → site key or '', partitionOf(wc) → profile partition or null (private windows: null, they
 * forget everything anyway), forgets(partition, site) → bool, clear(partition, origins) → Promise }
 */
function createForget({ siteOf, partitionOf, forgets, clear, keep = KEEP }) {
  const open = new Map(); // tab id → { partition, site }
  const used = new Map(); // "partition site" → Set of origins
  const timers = new Map(); // "partition site" → timeout
  const keyOf = (partition, site) => `${partition} ${site}`;

  function note(partition, url) {
    const site = siteOf(url);
    if (!site) return;
    const k = keyOf(partition, site);
    if (!used.has(k)) used.set(k, new Set());
    try { used.get(k).add(new URL(url).origin); } catch { /* not an address */ }
  }

  function forget(partition, site) {
    const k = keyOf(partition, site);
    clearTimeout(timers.get(k));
    timers.delete(k);
    const origins = new Set(used.get(k));
    used.delete(k);
    // www of a suffix (sp.gov.br) is another site
    const hosts = [site, `www.${site}`].filter((h) => siteOf(`https://${h}`) === site);
    for (const scheme of ['https', 'http']) for (const host of hosts) origins.add(`${scheme}://${host}`);
    return Promise.resolve(clear(partition, [...origins])).catch(() => { /* the profile is gone */ });
  }

  function left(partition, site) {
    if (!site || [...open.values()].some((t) => t.partition === partition && t.site === site)) return;
    if (!forgets(partition, site)) { used.delete(keyOf(partition, site)); return; }
    const k = keyOf(partition, site);
    clearTimeout(timers.get(k));
    timers.set(k, setTimeout(() => forget(partition, site), keep));
  }

  function moved(id, partition, url) {
    const site = siteOf(url);
    const was = open.get(id);
    if (site) {
      open.set(id, { partition, site });
      note(partition, url);
      const k = keyOf(partition, site);
      clearTimeout(timers.get(k)); // back within the 30 s: kept
      timers.delete(k);
    } else open.delete(id);
    if (was && was.site !== site) left(was.partition, was.site);
  }

  /** A tab: follows the site its page is on. */
  function track(wc) {
    const id = wc.id;
    wc.on('did-navigate', (_e, url) => { const partition = partitionOf(wc); if (partition) moved(id, partition, url); });
    // frames of the site's own subdomains keep data too
    wc.on('did-frame-navigate', (_e, url, _c, _s, isMainFrame) => {
      const here = open.get(id);
      if (!isMainFrame && here && siteOf(url) === here.site) note(here.partition, url);
    });
    wc.once('destroyed', () => {
      const was = open.get(id);
      open.delete(id);
      if (was) left(was.partition, was.site);
    });
  }

  /** On quit: the sites waiting their 30 s and the ones still open, if they are to be forgotten; null if none. */
  function flush() {
    const due = new Map();
    for (const k of timers.keys()) { const [p, s] = k.split(' '); due.set(k, [p, s]); }
    for (const { partition, site } of open.values()) if (forgets(partition, site)) due.set(keyOf(partition, site), [partition, site]);
    return due.size ? Promise.all([...due.values()].map(([p, s]) => forget(p, s))) : null;
  }

  return { track, flush };
}

module.exports = { createForget, KEEP };
