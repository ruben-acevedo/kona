// Hidden sites, the page side (the rest is in main/features/hidden-sites.js). Runs in each tab's main frame, in
// the isolated world. On a page of results, it finds each result and its site with the selectors of the catalogue,
// asks the main process which hosts are hidden, and hides those results with CSS of the browser's, whole.
// It works as the DOM arrives (an observer's turn comes before the next painting), so nothing shows and then goes.
// The page is told nothing: the attribute that hides has a name it can't look for, as in page-adblock.js.
const { ipcRenderer, webFrame } = require('electron');

let pages = process.isMainFrame && location.protocol === 'https:' ? ipcRenderer.sendSync('results:start', location.href) : null;
if (pages) {
  const HIDDEN = `k${Math.random().toString(36).slice(2, 10)}`;
  webFrame.insertCSS(`[${HIDDEN}] { display: none !important; }`, { cssOrigin: 'user' });

  /** What the catalogue says of the page on screen now (the engine may change its address without loading). */
  const pageNow = () => {
    const query = new URLSearchParams(location.search);
    return pages.find((p) => p.path === location.pathname && Object.entries(p.query).every(([k, v]) => v.includes(query.get(k) || '')));
  };
  const parse = (url) => { try { return new URL(url, location.href); } catch { return null; } };
  const web = (u) => (u && /^https?:$/.test(u.protocol) ? u.hostname : '');
  /** The host of an address carried in another's query (/url?url=https://…); of a picture (/imgres), its page's, not its file's. */
  const carried = (u) => web(parse([...(u?.searchParams || [])].find(([k, v]) => k !== 'imgurl' && /^https?:\/\//.test(v))?.[1] || 'about:blank'));
  /** Where a link leads; '' when the engine masks it (/goto?url=CAES…). */
  const hostOf = (a) => { const u = parse(a.href); return u?.host === location.host ? carried(u) : web(u); };
  /** The address written on a result, in any alphabet (müller.de → xn--mller-kva.de, as the list has it). */
  const written = (el) => { const m = el?.textContent.trim().match(/^(?:https?:\/\/)?((?:[\p{L}\p{M}\p{N}_-]+\.)+\p{L}[\p{L}\p{M}\p{N}-]+)(?=$|[\s/:›])/iu); return m ? web(parse(`https://${m[1]}`)) : ''; };
  /** "Pinterest · someone" → "pinterest". */
  const named = (el) => (el?.textContent.split('·')[0] || '').normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  /** Whether a link outside every known result opens another site (one of the engine's own shares its name: support.google.com). */
  const leaves = (a, masks) => { const h = hostOf(a), own = location.hostname.split('.').slice(0, -1); return h ? !h.split('.').some((p) => p.length > 3 && own.includes(p)) : masks.has(a.pathname); };

  /** Every result on the page → { hosts, link, node: what told it }. One that only says its site's name has the hosts other results give that name. */
  const results = () => {
    const found = new Map(), byName = new Map();
    for (const { item, link, cite, icon, name } of pageNow()?.results || []) {
      try {
        for (const el of document.body?.querySelectorAll(item) || []) {
          if (found.has(el)) continue;
          const first = (selector) => (selector ? el.querySelector(selector) : null);
          const a = first(link), c = first(cite), i = first(icon), n = first(name);
          const host = (a && hostOf(a)) || written(c) || carried(parse(i?.src)) || carried(parse(i?.dataset.src));
          if (host && named(n)) byName.set(named(n), (byName.get(named(n)) || new Set()).add(host));
          found.set(el, { hosts: host ? [host] : null, name: named(n), link: a, node: a || c || n });
        }
      } catch { /* not a selector: that kind stays as it is */ }
    }
    for (const r of found.values()) r.hosts ||= [...(byName.get(r.name) || [])];
    return found;
  };

  const known = new Map(); // host → hidden?
  let hidden = new Set(); // the results hidden now
  const pass = () => {
    const found = results();
    const ask = [...new Set([...found.values()].flatMap((r) => r.hosts))].filter((h) => !known.has(h));
    if (ask.length) {
      const yes = new Set(ipcRenderer.sendSync('results:hidden', ask));
      for (const h of ask) known.set(h, yes.has(h));
    }
    // a result says its own site; one whose link is of another result inside it only holds results, as a group does
    const holders = new Set(), shown = [], now = new Set();
    for (const [el, { hosts, node }] of found) {
      let owner = node;
      while (owner && !found.has(owner)) owner = owner.parentElement;
      if (owner !== el && [...found.keys()].some((x) => x !== el && el.contains(x))) holders.add(el);
      else if (hosts.length && hosts.every((h) => known.get(h))) now.add(el);
      else shown.push(el);
    }
    const groups = pageNow()?.groups;
    try { if (groups && now.size) for (const el of document.querySelectorAll(groups)) holders.add(el); } catch { /* not a selector */ }
    const gone = [...now], inGone = (x) => gone.some((g) => g.contains(x));
    const masks = new Set(gone.map((x) => found.get(x).link).filter((a) => a && !hostOf(a) && a.pathname !== location.pathname).map((a) => a.pathname));
    // a link to another site that no known result has: the engine changed some of them, and the block stays
    for (const el of holders) if (gone.some((x) => el.contains(x)) && !shown.some((x) => el.contains(x) && !inGone(x)) && ![...el.querySelectorAll('a[href]')].some((a) => !inGone(a) && leaves(a, masks))) now.add(el);
    for (const el of hidden) if (!now.has(el)) el.removeAttribute(HIDDEN);
    for (const el of now) if (!hidden.has(el)) el.setAttribute(HIDDEN, '');
    hidden = now;
  };
  new MutationObserver(pass).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'src', 'data-src'] });
  const again = () => { known.clear(); pass(); };
  ipcRenderer.on('results:changed', again);
  // back to a page the browser had kept: the main process counts it as open again, and the list may be another
  window.addEventListener('pageshow', (e) => { if (e.persisted) { pages = ipcRenderer.sendSync('results:start', location.href) || []; again(); } });

  // the result right-clicked and where the link there leads ('' when on none, or masked), told to main/features/hidden-sites.js for the menu
  globalThis.konaResultClick = (target) => {
    const a = target?.closest?.('a[href]');
    const found = results();
    let el = target;
    while (el && !(found.get(el)?.hosts.length || found.get(el)?.name)) el = el.parentElement;
    if (!el) { ipcRenderer.sendSync('results:clicked', null); return; }
    const { hosts, link } = found.get(el);
    // a masked link says no site: it is the result's when it goes the same way as the one that opens it
    const masked = a && link && !hostOf(link) && a.pathname === link.pathname && a.pathname !== location.pathname;
    ipcRenderer.sendSync('results:clicked', { link: a && !masked ? hostOf(a) || location.hostname : '', hosts });
  };
  window.addEventListener('contextmenu', (e) => { if (e.isTrusted) globalThis.konaResultClick(e.composedPath()[0]); }, true);
}
