'use strict';
// Injected by the Style guide (main/features/style-guide.js) into a page and its iframes, in a world of its own, out of
// reach of the site's scripts. Counts the colors the site declares for the text, backgrounds, borders and icons of what
// can be seen: each element counts once per color. Reads a few milliseconds at a time (step), so the page goes on working.
globalThis.__konaStyleGuide = () => {
  // a PDF, a picture or a plain text opened on its own, and Chromium's error page: those colors are the browser's
  if (!/html|xml/.test(document.contentType) || location.protocol === 'chrome-error:') return null;
  const INNER_SVG = new Set(['defs', 'symbol', 'clipPath', 'mask', 'marker', 'pattern', 'linearGradient', 'radialGradient', 'filter']); // only drawn where something uses them
  const SHAPES = 'path, rect, circle, ellipse, line, polygon, polyline';
  const NO_PSEUDO = new Set(['img', 'input', 'textarea', 'select', 'video', 'audio', 'canvas', 'iframe', 'embed', 'object', 'br', 'svg']);
  const NO_TEXT = /^(checkbox|radio|range|color|file|image|hidden)$/;
  const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
  const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
  const lists = [document.querySelectorAll('*')]; // the document's elements, then those of each open shadow root found
  const gone = new WeakSet(); // not drawn, and nothing inside them is
  const frames = []; // the iframes that can be seen
  let at = 0, counts = new Map();

  const colorsOf = (own) => {
    const add = (c) => { if (/^(rgb|color|lab|lch|okl)/.test(c) && !/^rgba\(.*, 0\)$|\/ 0\)$/.test(c)) own.add(c); };
    return {
      add,
      box(st) {
        add(st.backgroundColor);
        // of a gradient, each of its colors; never what a picture's address may have written in it
        if (st.backgroundImage.includes('gradient(')) for (const [c] of st.backgroundImage.replace(/url\("(?:[^"\\]|\\.)*"\)/g, '').matchAll(/\b(?:rgba?|color|lab|lch|oklab|oklch)\([^()]*\)/g)) add(c);
        for (const s of SIDES) if (parseFloat(st[`border${s}Width`]) && !/none|hidden/.test(st[`border${s}Style`])) add(st[`border${s}Color`]);
      },
      shape(st, fill = st.fill, stroke = st.stroke) {
        if (st.fillOpacity !== '0') add(fill);
        if (st.strokeOpacity !== '0' && parseFloat(st.strokeWidth)) add(stroke);
      },
    };
  };
  /** What a <use> paints a shape of its symbol with: the symbol's own color, or the one the <use> hands down. (shortcut: the
      symbol's colors are looked for in its attributes, not in the site's stylesheets, until a site paints its icons that way) */
  const handed = (shape, symbol, name, st) => {
    for (let n = shape; n; n = n === symbol ? null : n.parentElement) {
      const own = n.style?.[name] || n.getAttribute(name);
      if (own && own !== 'inherit') return /^currentcolor$/i.test(own) ? st.color : getComputedStyle(n)[name];
    }
    return st[name];
  };
  const useOf = (e, st, paint) => {
    const [file, id] = (e.href.baseVal || '').split('#'), symbol = !file && id && e.getRootNode().getElementById(id);
    if (!symbol) { if (file && st.fill !== 'rgb(0, 0, 0)') paint.add(st.fill); return; } // in a file apart it can't be looked at: black is only what fill is when nobody sets it
    for (const shape of [...(symbol.matches(SHAPES) ? [symbol] : []), ...symbol.querySelectorAll(SHAPES)]) paint.shape(getComputedStyle(shape), handed(shape, symbol, 'fill', st), handed(shape, symbol, 'stroke', st));
  };
  /** The style of what an element writes itself, or null: a text in a component is drawn where its slot is. */
  const writes = (e, st) => {
    if (e.localName === 'slot' && e.assignedNodes().length) return null; // its own text is only for when it gets none
    for (const n of e.childNodes) if (n.nodeType === 3 && /\S/.test(n.data) && (!e.shadowRoot || n.assignedSlot)) return n.assignedSlot ? getComputedStyle(n.assignedSlot) : st;
    if (e.matches('input, textarea, select') && !NO_TEXT.test(e.type)) return e.value || /^(submit|reset)$/.test(e.type) ? st : e.placeholder ? getComputedStyle(e, '::placeholder') : null;
    return null;
  };

  const visit = (e) => {
    if (gone.has(e.parentElement) || INNER_SVG.has(e.localName) || e.localName.startsWith('kona-')) { gone.add(e); return; }
    const st = getComputedStyle(e), boxless = st.display === 'contents';
    if (!boxless && !e.checkVisibility({ opacityProperty: true })) { gone.add(e); return; }
    if (e.shadowRoot) lists.push(e.shadowRoot.querySelectorAll('*'));
    const page = e === document.documentElement || e === document.body, { width, height, right, bottom } = e.getBoundingClientRect();
    const speck = width <= 1 && height <= 1;
    if (!boxless && !page && st.overflow !== 'visible' && (speck || width < 1 || height < 1)) { gone.add(e); return; } // a closed accordion, or words only for screen readers
    if (st.visibility !== 'visible') return; // what is inside may say otherwise
    if (!boxless && !page && (bottom + scrollY <= 0 || (!rtl && right + scrollX <= 0))) return; // kept out of the page, where no scroll goes
    const own = new Set(), paint = colorsOf(own), shape = e instanceof SVGElement && e.localName !== 'svg' && e.localName !== 'foreignObject';
    const text = parseFloat(st.fontSize) && writes(e, st);
    if (shape) {
      if (e.localName === 'use') useOf(e, st, paint);
      else if (text || ((width || height) && e.matches(SHAPES))) paint.shape(st);
    } else {
      if (text) paint.add(text.webkitTextFillColor);
      if (page || (!boxless && !speck)) paint.box(st);
      if (!NO_PSEUDO.has(e.localName)) for (const p of ['::before', '::after']) {
        const ps = getComputedStyle(e, p);
        if (/^(none|normal)$/.test(ps.content) || ps.display === 'none' || ps.visibility !== 'visible' || ps.opacity === '0') continue;
        if (/"[^"]*[^\s"][^"]*"|counter|attr/.test(ps.content)) paint.add(ps.webkitTextFillColor); // the icons of an icon font are written here
        paint.box(ps);
      }
      if (/^i?frame$/.test(e.localName) && !speck) frames.push(e);
    }
    for (const c of own) counts.set(c, (counts.get(c) || 0) + 1);
  };

  return {
    frames,
    /** Reads for some milliseconds: { done, colors: [[color, elements]…] }, only what is new since the last time. */
    step(ms) {
      const end = performance.now() + ms;
      counts = new Map();
      while (lists.length && performance.now() < end) {
        if (at < lists[0].length) visit(lists[0][at++]); else { lists.shift(); at = 0; }
      }
      return { done: !lists.length, colors: [...counts] };
    },
  };
};
