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
  /** The host of an address carried in another's query (/url?url=https://…). */
  const carried = (u) => web(parse([...(u?.searchParams.values() || [])].find((v) => /^https?:\/\//.test(v)) || 'about:blank'));
  /** Where a link leads; '' when the engine masks it (/goto?url=CAES…). */
  const hostOf = (a) => { const u = parse(a.href); return u?.host === location.host ? carried(u) : web(u); };
  const written = (el) => el?.textContent.trim().match(/^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z][\w-]+)(?=$|[\s/:›])/i)?.[1].toLowerCase() || '';
  /** "Pinterest · someone" → "pinterest". */
  const named = (el) => (el?.textContent.split('·')[0] || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9.]/g, '');

  const hosts = new Map(); // a site's name → its host, learned from the results of this page that say both
  /** Every result on the page → { host (or only its name, or ''), link, node: what told it }. */
  const results = () => {
    const found = new Map();
    for (const { item, link, cite, icon, name } of pageNow()?.results || []) {
      try {
        for (const el of document.body?.querySelectorAll(item) || []) {
          if (found.has(el)) continue;
          const first = (selector) => (selector ? el.querySelector(selector) : null);
          const a = first(link), c = first(cite), i = first(icon), n = first(name);
          const host = (a && hostOf(a)) || written(c) || carried(parse(i?.src)) || carried(parse(i?.dataset.src));
          if (host && named(n) && !hosts.has(named(n))) hosts.set(named(n), host);
          found.set(el, { host, name: named(n), link: a, node: a || c || n });
        }
      } catch { /* not a selector: that kind stays as it is */ }
    }
    for (const r of found.values()) r.host ||= hosts.get(r.name) || r.name;
    return found;
  };

  const known = new Map(); // host → hidden?
  let hidden = new Set(); // the results hidden now
  const pass = () => {
    const found = results();
    const ask = [...new Set([...found.values()].map((r) => r.host))].filter((h) => h && !known.has(h));
    if (ask.length) {
      const yes = new Set(ipcRenderer.sendSync('results:hidden', ask));
      for (const h of ask) known.set(h, yes.has(h));
    }
    // a result says its own site; one whose link is of another result inside it only holds results, as a group does
    const holders = new Set(), shown = [], now = new Set();
    for (const [el, { host, node }] of found) {
      let owner = node;
      while (owner && !found.has(owner)) owner = owner.parentElement;
      if (owner !== el && [...found.keys()].some((x) => x !== el && el.contains(x))) holders.add(el);
      else if (known.get(host)) now.add(el);
      else shown.push(el);
    }
    const groups = pageNow()?.groups;
    try { if (groups && now.size) for (const el of document.querySelectorAll(groups)) holders.add(el); } catch { /* not a selector */ }
    const gone = [...now];
    for (const el of holders) if (gone.some((x) => el.contains(x)) && !shown.some((x) => el.contains(x) && !gone.some((g) => g.contains(x)))) now.add(el);
    for (const el of hidden) if (!now.has(el)) el.removeAttribute(HIDDEN);
    for (const el of now) if (!hidden.has(el)) el.setAttribute(HIDDEN, '');
    hidden = now;
  };
  new MutationObserver(pass).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  const again = () => { known.clear(); pass(); };
  ipcRenderer.on('results:changed', again);
  // back to a page the browser had kept: the main process counts it as open again, and the list may be another
  window.addEventListener('pageshow', (e) => { if (e.persisted) { pages = ipcRenderer.sendSync('results:start', location.href) || []; again(); } });

  // the result of the last right click and the link there ('' when on none), for the menu: main/features/hidden-sites.js asks
  let clicked = null;
  globalThis.konaResultClick = (target) => {
    const a = target?.closest?.('a[href]');
    const found = results();
    let el = target;
    while (el && !found.get(el)?.host) el = el.parentElement;
    clicked = null;
    if (!el) return;
    const { host, link } = found.get(el);
    // a masked link says no site: it is the result's when it goes the same way as the one that opens it
    const masked = a && link && !hostOf(link) && a.pathname === link.pathname && a.pathname !== location.pathname;
    clicked = { link: a ? hostOf(a) || (masked ? host : location.hostname) : '', result: host };
  };
  globalThis.konaResult = () => clicked;
  window.addEventListener('contextmenu', (e) => { if (e.isTrusted) globalThis.konaResultClick(e.composedPath()[0]); }, true);
}
