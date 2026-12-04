// Runs in the page's isolated world (see main/features/live-text.js): the site's scripts can't reach it.
// window.__konaLiveText: at(x, y) — the visible piece of the image under the point, in CSS pixels of the
// viewport; show(lines) — the image's words laid over it, transparent and selectable (Esc or a click
// elsewhere closes); hide(). The layer lives in a closed shadow root, so the site's styles don't touch it,
// and it follows the image when the page scrolls or the layout changes.
(() => {
  if (window.__konaLiveText) return;
  let target = null, off = { x: 0, y: 0 }, size = { w: 0, h: 0 }; // the image; where its captured piece starts inside it, and its size
  let host = null, raf = 0;

  function at(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const img = el.closest('img, svg, canvas, picture') || el;
    const pic = img.tagName === 'PICTURE' ? img.querySelector('img') || img : img;
    const r = pic.getBoundingClientRect();
    // only what's on screen (the capture can't see the rest)
    const x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(innerWidth, r.right), y1 = Math.min(innerHeight, r.bottom);
    if (x1 - x0 < 8 || y1 - y0 < 8) return null;
    target = pic; off = { x: x0 - r.left, y: y0 - r.top }; size = { w: x1 - x0, h: y1 - y0 };
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  const CSS = `
    :host { all: initial; position: fixed; z-index: 2147483647; user-select: text; -webkit-user-select: text; }
    .ln { position: absolute; pointer-events: auto; cursor: text; border-radius: 3px; animation: glow 1.4s ease-out both; }
    .w { position: absolute; top: 0; white-space: pre; color: transparent; transform-origin: 0 0; line-height: 1;
      font: 400 10px/1 -apple-system, "Segoe UI", system-ui, sans-serif; }
    .br { position: absolute; right: 0; bottom: 0; font-size: 1px; line-height: 1px; color: transparent; white-space: pre; }
    ::selection { background: rgba(10, 132, 255, .38); color: transparent; }
    @keyframes glow {
      0% { background: rgba(255, 255, 255, 0); box-shadow: 0 0 0 0 rgba(255, 214, 120, 0); }
      30% { background: rgba(255, 255, 255, .45); box-shadow: 0 0 14px 2px rgba(255, 200, 90, .75); }
      100% { background: rgba(255, 255, 255, 0); box-shadow: 0 0 0 0 rgba(255, 214, 120, 0); }
    }
    @media (prefers-reduced-motion: reduce) { .ln { animation: none; } }`;

  function place() {
    raf = 0;
    if (!host) return;
    if (!target?.isConnected) { hide(); return; }
    const r = target.getBoundingClientRect();
    host.style.left = `${r.left + off.x}px`;
    host.style.top = `${r.top + off.y}px`;
  }
  const later = () => { if (!raf) raf = requestAnimationFrame(place); };

  function show(lines) {
    hide();
    if (!target) return false;
    host = document.createElement('kona-live-text');
    // the layer covers the image's captured piece: a drag that crosses the gaps between lines stays in it (over the
    // page's image the selection would get lost)
    host.style.cssText = `width:${size.w}px;height:${size.h}px`;
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    root.append(style);
    const spans = [];
    lines.forEach((ln, i) => {
      const x0 = Math.min(...ln.words.map((w) => w.x)), y0 = Math.min(...ln.words.map((w) => w.y));
      const x1 = Math.max(...ln.words.map((w) => w.x + w.w)), y1 = Math.max(...ln.words.map((w) => w.y + w.h));
      const div = document.createElement('div');
      div.className = 'ln';
      div.style.cssText = `left:${x0 - 2}px;top:${y0 - 2}px;width:${x1 - x0 + 4}px;height:${y1 - y0 + 4}px;animation-delay:${Math.min(i * 40, 600)}ms`;
      ln.words.forEach((w, k) => {
        const s = document.createElement('span');
        s.className = 'w';
        // a space after each word but the last, and the lines as blocks: copying gives back the text as it reads
        s.textContent = k < ln.words.length - 1 ? `${w.t} ` : w.t;
        s.style.cssText = `left:${w.x - x0 + 2}px;top:${w.y - y0 + 2}px;font-size:${Math.max(4, w.h)}px`;
        div.append(s);
        spans.push([s, w]);
      });
      // an invisible line break, so a selection over several lines copies them as lines
      if (i < lines.length - 1) { const br = document.createElement('span'); br.className = 'br'; br.textContent = '\n'; div.append(br); }
      root.append(div);
    });
    document.documentElement.append(host);
    // stretch each word to its box (measure everything first, then write)
    const sizes = spans.map(([s]) => s.getBoundingClientRect().width);
    spans.forEach(([s, w], k) => { if (sizes[k] > 0) s.style.transform = `scaleX(${w.w / sizes[k]})`; });
    place();
    addEventListener('scroll', later, true);
    addEventListener('resize', later);
    addEventListener('keydown', onKey, true);
    addEventListener('pointerdown', onDown, true);
    return true;
  }

  function onKey(e) { if (e.key === 'Escape') { hide(); e.stopPropagation(); } }
  function onDown(e) { if (!e.composedPath().includes(host)) hide(); }

  function hide() {
    removeEventListener('scroll', later, true);
    removeEventListener('resize', later);
    removeEventListener('keydown', onKey, true);
    removeEventListener('pointerdown', onDown, true);
    host?.remove();
    host = null;
  }

  window.__konaLiveText = { at, show, hide };
})();
