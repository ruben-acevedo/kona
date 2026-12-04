// Runs in the page's isolated world (see main/features/notes.js): the site's scripts can't reach it.
// window.__konaNotes: capture() — the selected passage with a little text before and after it;
// paint(items) — paints the saved passages with the browser's own text highlights (the page's HTML isn't
// touched) and returns the ids it couldn't find; at(x, y) — the id of the highlight under a point;
// show(id) — scrolls to a highlight; rect(id) — where a highlight is on screen; pick() — after a click: the
// selection's place (for the floating bar, with the highlight it touches, if any) or the highlight that was clicked.
(() => {
  const AROUND = 32; // characters kept before and after the passage, to find it again

  /**
   * Where a saved passage is in the page's text now: the exact text, and when it shows up more than once,
   * the place whose neighbours look most like the saved ones. -1 if the text is gone.
   */
  function locate(full, { text, before = '', after = '' }) {
    if (!text) return -1;
    let best = -1, bestScore = -1;
    for (let i = full.indexOf(text); i >= 0; i = full.indexOf(text, i + 1)) {
      let score = 0;
      for (let k = 1; k <= before.length && full[i - k] === before[before.length - k]; k++) score++;
      for (let k = 0; k < after.length && full[i + text.length + k] === after[k]; k++) score++;
      if (score > bestScore) { best = i; bestScore = score; }
    }
    return best;
  }
  if (typeof module !== 'undefined') module.exports = { locate };
  if (typeof window === 'undefined' || window.__konaNotes) return;

  let painted = new Map(); // id → Range
  let last = null; // where the pointer last went up (only real clicks count)
  addEventListener('pointerup', (e) => { if (e.isTrusted) last = [e.clientX, e.clientY]; }, true);
  const box = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });

  /** The page's text as one string, and the text nodes it came from (with where each starts). */
  function pageText() {
    const nodes = []; let full = '';
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(n.parentElement?.tagName || '') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n; (n = walker.nextNode());) { nodes.push([n, full.length]); full += n.data; }
    return { nodes, full };
  }
  const offsetOf = (nodes, node, offset) => { const hit = nodes.find(([n]) => n === node); return hit ? hit[1] + offset : -1; };
  function pointAt(nodes, pos, end) { // end: a position on a node's edge belongs to the node before it
    for (let i = nodes.length - 1; i >= 0; i--) {
      const [n, start] = nodes[i];
      if (pos > start || (pos === start && (!end || i === 0))) return [n, Math.min(pos - start, n.data.length)];
    }
    return nodes.length ? [nodes[0][0], 0] : null;
  }

  function capture() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    const { nodes, full } = pageText();
    // the selection's ends may sit on elements: the first and last text node inside it
    const inside = nodes.filter(([n]) => r.intersectsNode(n));
    if (!inside.length) return null;
    let a = r.startContainer.nodeType === 3 ? offsetOf(nodes, r.startContainer, r.startOffset) : inside[0][1];
    let b = r.endContainer.nodeType === 3 ? offsetOf(nodes, r.endContainer, r.endOffset) : inside.at(-1)[1] + inside.at(-1)[0].data.length;
    if (a < 0 || b < 0) return null;
    while (a < b && /\s/.test(full[a])) a++;
    while (b > a && /\s/.test(full[b - 1])) b--;
    if (b <= a) return null;
    sel.removeAllRanges();
    return { text: full.slice(a, b), before: full.slice(Math.max(0, a - AROUND), a), after: full.slice(b, b + AROUND) };
  }

  function paint(items) {
    painted = new Map();
    const missing = [];
    const byColor = new Map(); const withNote = [];
    const { nodes, full } = pageText();
    for (const it of items) {
      const i = locate(full, it);
      const a = i >= 0 && pointAt(nodes, i, false), b = i >= 0 && pointAt(nodes, i + it.text.length, true);
      if (!a || !b) { missing.push(it.id); continue; }
      const r = document.createRange();
      r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]);
      painted.set(it.id, r);
      if (!byColor.has(it.color)) byColor.set(it.color, []);
      byColor.get(it.color).push(r);
      if (it.note) withNote.push(r);
    }
    for (const name of [...CSS.highlights.keys()]) if (name.startsWith('kona-note-')) CSS.highlights.delete(name);
    for (const [color, ranges] of byColor) CSS.highlights.set(`kona-note-${color}`, new Highlight(...ranges));
    if (withNote.length) CSS.highlights.set('kona-note-written', new Highlight(...withNote));
    return missing;
  }

  function at(x, y) {
    const p = document.caretPositionFromPoint?.(x, y);
    if (!p?.offsetNode) return null;
    for (const [id, r] of painted) {
      // the caret lands on the nearest character even when the click is far from the text: the point has to be over it
      if (r.isPointInRange(p.offsetNode, p.offset) && [...r.getClientRects()].some((c) => x >= c.left - 2 && x <= c.right + 2 && y >= c.top - 2 && y <= c.bottom + 2)) return id;
    }
    return null;
  }

  /** The id of the first highlight a range touches. */
  function over(range) {
    for (const [id, r] of painted) if (r.compareBoundaryPoints(Range.START_TO_END, range) > 0 && r.compareBoundaryPoints(Range.END_TO_START, range) < 0) return id;
    return null;
  }

  function show(id) {
    const r = painted.get(id);
    if (!r) return false;
    const el = r.startContainer.parentElement;
    el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return true;
  }

  function rect(id) {
    const r = painted.get(id)?.getBoundingClientRect();
    return r && (r.width || r.height) && r.bottom > 0 && r.top < innerHeight ? box(r) : null;
  }

  function pick() {
    const sel = getSelection();
    const node = sel?.anchorNode;
    const el = node?.nodeType === 3 ? node.parentElement : node;
    if (sel && !sel.isCollapsed && sel.rangeCount && sel.toString().trim() && !el?.isContentEditable && !el?.closest?.('input, textarea')) {
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r.width || r.height) return { sel: box(r), on: over(sel.getRangeAt(0)) };
    }
    return { hit: last ? at(last[0], last[1]) : null };
  }

  window.__konaNotes = { capture, paint, at, show, rect, pick };
})();
