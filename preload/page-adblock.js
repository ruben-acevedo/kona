// Ad blocking, the page side (the rest is in main/security/adblock.js). Runs in each tab's main frame before
// any of the page's scripts, in the isolated world: the page can't see it, and a page that hooks DOM
// functions to hide things from blockers (anti-adblock services do) can't lie to it.
//   1. the lists' hiding CSS and scriptlets for this site, asked for synchronously: scriptlets only work
//      if they are in place before the page's own scripts, and CSS that arrives late lets the ads flash;
//   2. as classes, ids and links show up in the DOM, the generic hiding rules that mention them;
//   3. images and frames the network side blocked are taken out of the layout (no empty boxes);
//   4. the loader of the Ad-Shield anti-adblock service is taken away before it runs;
//   5. the boxes all of that left empty (the room a site keeps for an ad, its label, its title) are
//      collapsed as well;
//   6. an AMP page is left for the page it is a copy of, as Brave's De-AMP does (main/security/link-skip.js).
const { ipcRenderer, webFrame } = require('electron');

const start = process.isMainFrame && /^https?:$/.test(location.protocol) ? ipcRenderer.sendSync('adblock:start', location.href) : null;
if (start) {
  // AMP: Brave reads it in the first bytes of the page (an amp or ⚡ attribute on <html>, then <link rel=canonical>);
  // here, as the head arrives. location.replace: the AMP copy leaves no step in the history to come back to.
  const amp = () => {
    const html = document.documentElement;
    if (!html) return false;
    const mark = html.getAttribute('amp') ?? html.getAttribute('⚡');
    if (mark === null || !/^(true|\s*)$/i.test(mark)) return !!document.body; // not AMP: done once the head is there
    const link = [...document.querySelectorAll('link[rel][href]')].find((l) => l.rel.toLowerCase().split(/\s+/).includes('canonical'));
    if (!link) return !!document.body;
    if (ipcRenderer.sendSync('adblock:amp', location.href, link.href, document.referrer)) location.replace(link.href);
    return true;
  };
  if (!amp()) {
    const watch = new MutationObserver(() => { if (amp()) watch.disconnect(); });
    watch.observe(document, { childList: true, subtree: true });
    window.addEventListener('DOMContentLoaded', () => { watch.disconnect(); amp(); }, { once: true });
  }

  const insert = (css) => { if (css) webFrame.insertCSS(css, { cssOrigin: 'user' }); };
  insert(start.css);
  if (start.script) webFrame.executeJavaScript(start.script).catch(() => { /* the page moved on */ });

  // Ad-Shield (see adblock.js). Its loader is recognised by what its <script> looks like (data-sdk and
  // nowprocket), because the servers it comes from keep changing names; one from a server already known
  // counts too. A script moved to another document never runs and fires neither load nor error, so the
  // watchdog the site embeds never reaches the "blocked" verdict that sends the tab to a "turn your blocker
  // off" page.
  const limbo = document.implementation.createHTMLDocument('');
  const shieldHost = new RegExp(`(^|\\.)(${start.shield.map((h) => h.replace(/\./g, '\\.')).join('|')})$`);
  const isShield = (s) => {
    if (s.hasAttribute('data-sdk') && s.hasAttribute('nowprocket')) return true;
    try { return shieldHost.test(new URL(s.src).hostname); } catch { return false; } // inline script
  };
  const defuse = (s) => {
    limbo.adoptNode(s);
    // Ad-Shield's own switch ("this visitor isn't blocking", which uBlock Origin sets site by site): from the
    // next visit on, the watchdog no longer holds back the page's failed requests while it waits for the loader
    try { localStorage.setItem(`${location.host}_fa_${btoa('cache_is_blocking_ads')}`, 'false'); } catch { /* storage off */ }
  };

  // Empty boxes. A site keeps room for its ads (a wrapper with a height, a label, a title) and the lists only
  // know some of those wrappers: the others stay as blank boxes. What is collapsed here is a box that shows
  // nothing and either holds something the lists hid or blocked (their CSS marks it: start.mark) or is named
  // like an ad slot. If the page later puts something in it, it is shown again.
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'BR']);
  const EMPTY = `k${Math.random().toString(36).slice(2, 10)}`; // the collapsing attribute: a name pages can't look for
  insert(`[${EMPTY}] { display: none !important; }`);
  const AD_NAME = /(^|[^a-z0-9])(ads?|adv|advert\w*|ad(slot|unit|box|container|wrapper|holder|block|space|zone)s?|adsbygoogle|dfp|gpt|taboola|outbrain|mgid|revcontent|sponsor\w*|patrocin\w*|publicidad\w*|publi|reklam\w*|werbung|anzeigen?)([^a-z0-9]|$)/i;
  // the words around an ad: its label, its "close", its "why this ad"
  const AD_WORDS = /advertisements?|advertising|adverts?|sponsored( content| links?| by)?|publicidade|publicidad|propaganda|an[uú]ncios?|patrocinad[oa]s?|promoted|promovido|werbung|anzeigen?|publicité|pubblicità|reklam\w*|continua (após|depois d)[ao] (publicidade|anúncio)|continúa después de la publicidad|scroll to continue( with content)?|story continues below|report (this )?ad|remove ads?|ad feedback|ad ?choices|close|fechar|cerrar|\bads?\b|[×✕✖]/gi;
  const MEDIA = /^(img|picture|video|audio|canvas|svg|iframe|object|embed|input|select|textarea)$/i;
  const TITLE = 'h1, h2, h3, h4, h5, h6, legend, [role="heading"], [class*="title" i], [class*="titulo" i], [class*="heading" i]';
  // by its id, its classes or what its data attributes say (data-type="ad_network", data-ad-slot)
  const named = (el) => {
    let name = `${el.id} ${typeof el.className === 'string' ? el.className : ''}`;
    for (const a of el.getAttributeNames()) if (a.startsWith('data-')) name += ` ${a.slice(5)} ${el.getAttribute(a).slice(0, 40)}`;
    return AD_NAME.test(name.replace(/([a-z])([A-Z])/g, '$1 $2'));
  };
  const dead = (el) => !el.checkVisibility() && getComputedStyle(el).getPropertyValue(start.mark) !== '';
  const says = (el) => (el.innerText || '').replace(AD_WORDS, '').replace(/\s+/g, '');
  // One pass over the page reads first and writes at the end (a box collapsed half-way would make the browser
  // lay the page out again for every question that follows): its answers, and the boxes it decided to collapse
  const memo = new Map(); const pending = new Set();
  /** Nothing to see in it: no picture, frame, field or component, no link or button of the page's, no text but a short title. */
  const showsNothing = (el) => {
    if (memo.has(el)) return memo.get(el);
    const text = says(el);
    let titles = 0; let looked = 0;
    const blank = (d, inTitle) => {
      if (++looked > 150) return false; // not a box an ad left behind: let it be
      const s = getComputedStyle(d);
      if (s.display === 'none' || pending.has(d)) return true;
      const r = d.getBoundingClientRect(); const big = r.width >= 8 && r.height >= 8;
      // (a component draws in a way that can't be looked into; one named like an ad slot is an ad slot)
      if (big && (MEDIA.test(d.nodeName) || ((d.localName.includes('-') || s.backgroundImage.includes('url(')) && !named(d)))) return false;
      if (d.nodeName === 'BUTTON' || (d.nodeName === 'A' && d.hasAttribute('href')) || d.getAttribute('role') === 'button') {
        if ((d.innerText || '').trim() ? says(d).length > 2 : big) return false;
      }
      const title = !inTitle && d.matches(TITLE);
      if (title) titles += says(d).length;
      for (const c of d.children) if (!blank(c, inTitle || title)) return false;
      return true;
    };
    const nothing = text.length <= 40 && blank(el, false) && text.length - titles <= 2;
    memo.set(el, nothing);
    return nothing;
  };
  // while the page is still arriving, a box the parser hasn't closed may yet get its content
  const closed = (el) => { if (document.readyState !== 'loading') return true; for (let n = el; n; n = n.parentNode) if (n.nextSibling) return true; return false; };
  const reopened = new WeakMap(); // box → times the page put something into it after it was collapsed
  let collapsed = 0;
  /** From something that is gone (hidden by the lists, blocked) or an empty ad slot: the largest box around it that shows nothing goes. */
  const collapse = (seed, gone) => {
    let top = gone ? null : seed;
    for (let a = seed.parentElement; a && a !== document.body && a !== document.documentElement && (a.parentElement !== document.body || named(a)) && closed(a) && showsNothing(a); a = a.parentElement) top = a;
    // shortcut: a box the page keeps filling and emptying is left alone after three rounds, track what it shows if one turns up
    if (top && !top.hasAttribute(EMPTY) && top.getClientRects().length && !(reopened.get(top) >= 3)) pending.add(top);
  };
  const swept = new Set();
  const sweep = (el, deep) => {
    if (swept.has(el) || SKIP.has(el.nodeName) || el.hasAttribute(EMPTY)) return;
    swept.add(el);
    if (dead(el)) { if (el.parentElement && !dead(el.parentElement)) collapse(el, true); return; }
    if (named(el) && closed(el) && showsNothing(el)) { collapse(el, false); return; }
    if (deep) for (const c of el.children) sweep(c, true);
  };
  /** Ends a pass: what it decided goes out of the layout. */
  const settle = () => {
    for (const el of pending) { el.setAttribute(EMPTY, ''); collapsed++; }
    memo.clear(); pending.clear(); swept.clear();
  };

  // what the DOM holds: only values not reported before are sent
  const seen = { classes: new Set(), ids: new Set(), hrefs: new Set() };
  const added = new Set(); // new elements: they and what is inside them
  const changed = new Set(); // elements whose class, id or href changed: only themselves
  let timer = 0;
  const flush = () => {
    timer = 0;
    const fresh = { classes: [], ids: [], hrefs: [] };
    const note = (kind, v) => { if (v && !seen[kind].has(v)) { seen[kind].add(v); fresh[kind].push(v); } };
    const done = new Set();
    const read = (el) => {
      if (done.has(el) || SKIP.has(el.nodeName)) return;
      done.add(el);
      note('ids', el.getAttribute('id'));
      for (const c of el.classList) note('classes', c);
      note('hrefs', el.getAttribute('href'));
    };
    const roots = [...added].filter((el) => el.isConnected); const single = [...changed].filter((el) => el.isConnected);
    for (const el of single) read(el);
    for (const root of roots) {
      read(root);
      for (const el of root.querySelectorAll('[id],[class],[href]')) read(el);
    }
    added.clear(); changed.clear();
    // once the rules for what is new are in: what did they (and the ones before) leave empty?
    const tidy = () => {
      try { for (const el of single) if (el.isConnected) sweep(el, false); for (const root of roots) if (root.isConnected) sweep(root, true); } catch { /* the page moved on */ }
      settle();
    };
    if (fresh.classes.length || fresh.ids.length || fresh.hrefs.length) ipcRenderer.invoke('adblock:dom', location.href, fresh).then(insert, () => { /* the page moved on */ }).then(tidy);
    else tidy();
  };
  const later = (ms) => { timer ||= setTimeout(flush, ms); };
  new MutationObserver((records) => {
    for (const r of records) {
      // the page put something into a collapsed box: it is shown again and looked at anew
      if (collapsed) {
        const box = (r.target.nodeType === 1 ? r.target : r.target.parentElement)?.closest(`[${EMPTY}]`);
        if (box && (r.type === 'attributes' || [...r.addedNodes].some((n) => (n.nodeType === 1 ? !SKIP.has(n.nodeName) : n.nodeType === 3 && n.nodeValue.trim())))) {
          box.removeAttribute(EMPTY);
          collapsed--;
          reopened.set(box, (reopened.get(box) || 0) + 1);
          added.add(box);
        }
      }
      if (r.type === 'attributes') { changed.add(r.target); continue; }
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.nodeName !== 'SCRIPT') added.add(n);
        else if (isShield(n)) defuse(n);
      }
    }
    if (added.size || changed.size) later(100);
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'id', 'href'] });
  // the whole page once more when it is complete: boxes skipped while it was arriving, styles that came late
  const whole = () => { if (document.documentElement) { added.add(document.documentElement); later(300); } };
  window.addEventListener('DOMContentLoaded', whole);
  window.addEventListener('load', whole);

  // blocked images and frames: out of the layout, like uBlock Origin's "collapse placeholders"
  const gone = new Set();
  let collapsing = 0;
  ipcRenderer.on('adblock:collapse', (_e, url) => {
    gone.add(url);
    collapsing ||= setTimeout(() => {
      collapsing = 0;
      const hit = [...document.querySelectorAll('img, iframe, embed, object, video, audio')].filter((el) => gone.has(String(el.currentSrc || el.src || el.data || '').split('#')[0]));
      gone.clear();
      for (const el of hit) el.style.setProperty('display', 'none', 'important');
      try { for (const el of hit) collapse(el, true); } catch { /* the page moved on */ }
      settle();
    }, 50);
  });
}
