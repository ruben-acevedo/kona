// Hide distracting items (D10, like Safari's): runs in an isolated world (1995) of the page, injected by
// main/features/distractions.js only when the person asks. While picking, a transparent layer (closed
// shadow root) takes the mouse: the page under it gets no clicks, the element under the pointer is outlined
// and a click makes it vanish. Each hidden element becomes a CSS selector that Kona keeps per site and
// applies again on the next visits (insertCSS), so banners that come back on reload stay hidden.
(() => {
  if (window.__konaHide) return;
  const MAX_DEPTH = 7;
  const esc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^\w-]/g, '\\$&'));
  // generated class names (css-1x2y3z, sc-abc123, _3kd9) change between visits: they don't make a selector
  const stableClass = (c) => /^[a-z][\w-]{1,40}$/i.test(c) && !/\d{3,}|^(css|sc|jsx|emotion|styled)-|[a-z]+_[a-z0-9]{5,}$/i.test(c);
  const stableId = (id) => /^[a-z][\w-]{0,60}$/i.test(id) && !/\d{4,}/.test(id);
  const unique = (sel) => { try { return document.querySelectorAll(sel).length === 1; } catch { return false; } };

  /** A selector for el, as short as possible: an id, classes, or a path of :nth-of-type up from the nearest id. */
  function selectorFor(el) {
    if (!(el instanceof Element) || el === document.body || el === document.documentElement) return null;
    if (el.id && stableId(el.id) && unique('#' + esc(el.id))) return '#' + esc(el.id);
    const parts = [];
    let node = el;
    for (let depth = 0; node && node !== document.body && node !== document.documentElement && depth < MAX_DEPTH; depth++) {
      let part = node.localName;
      if (node.id && stableId(node.id)) { parts.unshift('#' + esc(node.id)); break; }
      const classes = [...node.classList].filter(stableClass).slice(0, 2);
      if (classes.length) part += classes.map((c) => '.' + esc(c)).join('');
      const parent = node.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.localName === node.localName);
        if (same.length > 1 && !(classes.length && same.filter((c) => classes.every((k) => c.classList.contains(k))).length === 1)) part += `:nth-of-type(${same.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      const sel = parts.join(' > ');
      if (unique(sel)) return sel;
      node = parent;
    }
    const sel = parts.join(' > ');
    return sel && unique(sel) ? sel : null;
  }

  /** What makes sense to hide under a point: not the whole page, not a tiny piece of text. */
  function targetAt(x, y, layer) {
    const list = document.elementsFromPoint(x, y).filter((e) => e !== layer && !layer.contains(e) && e !== document.documentElement && e !== document.body);
    let el = list[0] || null;
    if (!el) return null;
    // a word or an icon inside a banner: go up to a block big enough to be "an item"
    const vw = innerWidth, vh = innerHeight;
    while (el.parentElement && el.parentElement !== document.body) {
      const r = el.getBoundingClientRect();
      if (r.width * r.height >= 6000 && getComputedStyle(el).display !== 'inline') break;
      el = el.parentElement;
    }
    const r = el.getBoundingClientRect();
    if (r.width >= vw * 0.98 && r.height >= vh * 0.9) return null; // the whole page: nothing to hide
    return el;
  }

  let layer = null, box = null, current = null, picked = [], undo = [];
  function start() {
    if (layer) return true;
    const host = document.createElement('kona-hide');
    host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; cursor: crosshair;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      .box { position: fixed; pointer-events: none; border-radius: 8px; background: rgba(255, 69, 58, .16);
        box-shadow: 0 0 0 2px rgba(255, 69, 58, .9), 0 0 0 9999px rgba(0, 0, 0, .12); transition: all .12s cubic-bezier(.2, .8, .2, 1); opacity: 0; }
      .box.on { opacity: 1; }
    </style><div class="box"></div>`;
    box = root.querySelector('.box');
    host.addEventListener('mousemove', (e) => mark(targetAt(e.clientX, e.clientY, host)), true);
    host.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
    host.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); hide(targetAt(e.clientX, e.clientY, host)); }, true);
    host.addEventListener('wheel', () => mark(null), { passive: true });
    (document.body || document.documentElement).appendChild(host);
    layer = host;
    return true;
  }
  function mark(el) {
    current = el;
    if (!el) { box.classList.remove('on'); return; }
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` });
    box.classList.add('on');
  }
  /** The "snap": the item crumbles (blur, shrinks, fades) and leaves its space; then it's display: none. */
  function hide(el) {
    if (!el) return null;
    const sel = selectorFor(el);
    if (!sel) return null;
    mark(null);
    const prev = el.getAttribute('style');
    el.animate([
      { opacity: 1, filter: 'blur(0)', transform: 'scale(1)' },
      { opacity: 0, filter: 'blur(8px)', transform: 'scale(.92) translateY(-6px)' },
    ], { duration: 420, easing: 'cubic-bezier(.4, 0, .2, 1)' }).finished.then(() => {
      el.style.setProperty('display', 'none', 'important');
    }, () => el.style.setProperty('display', 'none', 'important'));
    picked.push(sel);
    undo.push({ el, prev, sel });
    return sel;
  }
  /** Ctrl+Z while picking: the last item comes back. */
  function back() {
    const u = undo.pop();
    if (!u) return null;
    if (u.prev == null) u.el.removeAttribute('style'); else u.el.setAttribute('style', u.prev);
    picked = picked.filter((s) => s !== u.sel);
    return u.sel;
  }
  function stop() { layer?.remove(); layer = null; box = null; current = null; undo = []; return true; }
  /** The selectors hidden since the last call (main asks after each click). */
  function take() { const out = picked; picked = []; return out; }
  window.__konaHide = { start, stop, take, back, picking: () => !!layer, selectorFor };
})();
