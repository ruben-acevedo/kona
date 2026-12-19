// What sits under the toolbar on this page, so the bar can take its color, as Safari does. The DOM tells *what* is
// there; the color comes from pixels whenever that thing holds still:
//   - a header pinned across the top edge (fixed/sticky, painted): "sample" — the UI copies its top row of pixels,
//     once, since the header stays put while the page scrolls under it (translucent, gradient or image headers
//     all come out right, which reading their CSS color doesn't);
//   - the top of the page: "sample" too (the page's own top edge);
//     With a "sample" goes `look`: the color those layers add up to by their CSS, when it can be told (plain colors, no
//     images). The bar takes it at once, and the pixels only confirm it a moment later;
//   - otherwise content is scrolling under the bar: the color of the full-width background behind it, read at the
//     page's sides (a page's body is often white under a gray wrapper), from the DOM, at no cost.
// The site's theme-color isn't used: it often isn't the color on screen (Reddit, GitHub, YouTube), and Safari 26
// dropped it for the same reason.
// Cheap: a few style reads per animation frame while scrolling, and a message only when the answer changes.
// Main frame only; it reports to the tab's <webview> (renderer/app.js, 'ipc-message' 'tint').
const { ipcRenderer } = require('electron');

if (process.isMainFrame) {
  const alpha = (c) => {
    if (!c || c === 'transparent') return 0;
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) { const a = c.match(/\/\s*([\d.]+)(%?)\s*\)$/); return a ? a[1] / (a[2] ? 100 : 1) : 1; } // oklch(… / .5), color(… / .5)
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    return p.length > 3 ? Number.parseFloat(p[3]) : 1;
  };
  const painted = (st) => st.backgroundImage !== 'none' || alpha(st.backgroundColor) > 0.05;
  // the pinned element over the top edge at x, if it (or something inside it, up to the hit) paints a background
  const ids = new WeakMap(); let nextId = 1, pinned = null;
  const headerAt = (x) => {
    const hit = document.elementFromPoint(x, 1);
    let paints = false;
    for (let e = hit; e && e.nodeType === 1 && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const st = getComputedStyle(e);
      paints ||= painted(st);
      if (st.position === 'fixed' || st.position === 'sticky') {
        if (!paints || e.getBoundingClientRect().top > 1) return null; // a clear overlay, or not at the edge yet
        if (!ids.has(e)) ids.set(e, nextId++);
        pinned = e;
        // its look in the key too: a header that changes style (turns solid once scrolled) is sampled again
        return `${ids.get(e)}:${st.backgroundColor}:${st.backgroundImage.length}`;
      }
    }
    return null;
  };
  // the background at the page's side, at x: the nearest full-width ancestor that paints a plain color
  const sideBg = (x) => {
    const w = innerWidth;
    for (let e = document.elementFromPoint(x, 1); e && e.nodeType === 1; e = e.parentElement) {
      if (e.getBoundingClientRect().width < w * 0.9) continue; // a card, an image: content, not the background
      const st = getComputedStyle(e);
      if (st.backgroundImage !== 'none') return null; // a photo or gradient band: only pixels could tell
      if (alpha(st.backgroundColor) > 0.9) return st.backgroundColor;
    }
    return null;
  };
  const pageBg = () => {
    const c = [document.body, document.documentElement].map((e) => e && getComputedStyle(e).backgroundColor).find((v) => alpha(v) > 0.05);
    if (c) return c;
    return getComputedStyle(document.documentElement).colorScheme.includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches ? 'rgb(18, 18, 18)' : 'rgb(255, 255, 255)';
  };
  const rgb = (c) => { const m = c.match(/^rgba?\(([^)]+)\)$/); return m && m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number); };
  // the color on screen at x: the layers there, from the top one down (only the pinned header's own, if there is one:
  // what scrolls under a glass header keeps changing). null when only pixels can tell.
  const lookAt = (x, within) => {
    const sum = [0, 0, 0]; let left = 1; // how much still shows through
    const add = (c) => {
      const a = alpha(c);
      if (a === 0) return true;
      if (a >= 1 && left === 1) { sum.solid = c; left = 0; return true; } // one opaque color: as written, in any color space
      const p = rgb(c);
      if (!p) return false;
      p.forEach((v, i) => { sum[i] += v * a * left; });
      left *= 1 - a;
      return true;
    };
    for (const e of document.elementsFromPoint(x, 1)) {
      if (left < 0.01) break;
      if (within && !within.contains(e)) continue;
      if (/^(img|video|canvas|iframe|embed|object|svg|picture)$/i.test(e.tagName) || e.ownerSVGElement) return null;
      const st = getComputedStyle(e);
      if (st.backgroundImage !== 'none' || st.opacity !== '1' || st.filter !== 'none' || st.mixBlendMode !== 'normal') return null;
      if (!add(st.backgroundColor)) return null;
    }
    if (left >= 0.01 && !add(pageBg())) return null;
    if (left >= 0.01) sum.forEach((v, i) => { sum[i] = v + 255 * left; }); // the white behind every page
    return sum.solid || `rgb(${sum.map(Math.round).join(', ')})`;
  };
  const look = (xs, within) => { // the color two of the three points agree on
    const [a, b, c] = xs.map((x) => lookAt(x, within));
    return a && (a === b || a === c) ? a : b && b === c ? b : null;
  };
  // the page's top is sampled only once something is painted (before that a capture is blank)
  let paintedOnce = performance.getEntriesByType('paint').some((p) => p.name === 'first-paint' || p.name === 'first-contentful-paint');
  if (!paintedOnce) {
    try {
      new PerformanceObserver((list) => {
        if (list.getEntries().some((p) => p.name === 'first-paint' || p.name === 'first-contentful-paint')) { paintedOnce = true; soon(); }
      }).observe({ type: 'paint', buffered: true });
    } catch { paintedOnce = true; }
  }
  const compute = () => {
    if (!paintedOnce) return null;
    pinned = null;
    const w = innerWidth, xs = [w * 0.1, w * 0.5, w * 0.9], hits = xs.map(headerAt);
    if (pinned && pinned !== watched) watch(pinned);
    // the key changes when another header comes: the UI samples again
    if (hits.every(Boolean)) return { kind: 'sample', key: `h${hits.join('.')}`, color: pageBg(), look: look(xs, new Set(hits).size === 1 ? pinned : null) };
    if (scrollY < 2) return { kind: 'sample', key: 'top', color: pageBg(), look: look(xs, null) };
    const l = sideBg(4), r = sideBg(w - 24); // past the scrollbar
    return { kind: 'color', color: l && l === r ? l : pageBg() };
  };
  let last = '', queued = false, follow = 0;
  const report = () => {
    queued = false;
    if (performance.now() < follow) soon();
    if (!document.documentElement) return;
    const r = compute();
    if (!r) return;
    const key = `${r.kind}|${r.key || ''}|${r.color}|${r.look || ''}`;
    if (key === last) return;
    last = key;
    ipcRenderer.sendToHost('tint', r);
  };
  const soon = () => { if (!queued) { queued = true; requestAnimationFrame(report); } };
  // changes without a scroll: a theme switch (a class on <html> or <body>), the pinned header changing style
  let watched = null;
  const looks = new MutationObserver(soon);
  const watch = (header) => {
    watched = header;
    looks.disconnect();
    for (const e of [document.documentElement, document.body, header]) if (e) looks.observe(e, { attributes: true });
  };
  addEventListener('DOMContentLoaded', () => watch(watched));
  // a background fading at the top edge: the bar fades along with it, instead of after it
  const fades = (e) => e.propertyName === 'background-color' && e.target.nodeType === 1 && e.target.getBoundingClientRect().top <= 1;
  addEventListener('transitionrun', (e) => { if (fades(e)) { follow = performance.now() + 1000; soon(); } }, { passive: true, capture: true });
  for (const ev of ['transitionend', 'transitioncancel']) addEventListener(ev, (e) => { if (fades(e)) follow = 0; soon(); }, { passive: true, capture: true });
  addEventListener('animationend', soon, { passive: true, capture: true });
  addEventListener('scroll', soon, { passive: true, capture: true });
  addEventListener('resize', soon, { passive: true });
  addEventListener('DOMContentLoaded', soon);
  addEventListener('load', soon);
  addEventListener('pageshow', () => { last = ''; soon(); }); // back/forward cache: the UI forgot this page
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', soon);
  setInterval(soon, 1000); // whatever none of the above tells (sites that build themselves late)
}
