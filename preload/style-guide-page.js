'use strict';
// Injected by the Style guide (main/features/style-guide.js) into a page and its iframes, in a world of its own, out of
// reach of the site's scripts. Counts the colors the site declares for the text, backgrounds, borders and icons of what
// can be seen: each element counts once per color. And the styles its texts are written with, for the fonts.
// Reads a few milliseconds at a time (step), so the page goes on working.
globalThis.__konaStyleGuide = () => {
  // a PDF, a picture, a feed or a plain text opened on its own, and Chromium's error page: those colors are the browser's
  if (!/html/.test(document.contentType) || location.protocol === 'chrome-error:') return null;
  const INNER_SVG = new Set(['defs', 'symbol', 'clipPath', 'mask', 'marker', 'pattern', 'linearGradient', 'radialGradient', 'filter']); // only drawn where something uses them
  const SHAPES = 'path, rect, circle, ellipse, line, polygon, polyline';
  const NO_PSEUDO = new Set(['img', 'input', 'textarea', 'select', 'video', 'audio', 'canvas', 'iframe', 'embed', 'object', 'br', 'svg']);
  const NO_TEXT = /^(checkbox|radio|range|color|file|image|hidden)$/;
  const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
  // what Chromium gives a field or a button the site left alone, in light and dark, enabled and disabled, on Windows and Linux
  const NATIVE_BORDER = /^((inset|solid) rgb\((118, 118, 118|133, 133, 133)\)|outset rgb\((0, 0, 0|255, 255, 255)\)|(inset|solid|outset) rgba\((118, 118, 118|195, 195, 195), 0\.3\))$/;
  const NATIVE_BACK = /^rgba?\((255, 255, 255|239, 239, 239|240, 240, 240|59, 59, 59|107, 107, 107|19, 1, 1)(, 0\.3)?\)$/;
  const NATIVE_BARE = /^solid rgb\((0, 0, 0|255, 255, 255)\)$/; // the border of a color picker
  const NATIVE_PICKED = /^rgb\((16, 16, 16|128, 128, 128|170, 170, 170|206, 206, 206|84, 84, 84|25, 103, 210)\)$/; // the selected option of a list
  const NATIVE_HINT = 'rgb(117, 117, 117)'; // a placeholder
  const lists = [document.querySelectorAll('*')]; // the document's elements, then those of each open shadow root found
  const TEXTS = document.createExpression('text()[normalize-space()]'); // going through the children one by one held a page with 320,000 of them for 100 ms
  let places; // element → what placeOf found, for one step: the page may scroll before the next
  const frames = []; // the iframes that can be seen
  const faces = new Map(); // style and alphabet → { id, style, lang, text: a sample, n: elements, sizes }
  const MOST_FACES = 300, MOST_SIZES = 100; // a hostile page could make them up without end
  const mixed = new Map(), MOST_MIXED = 5000; // elements written with more than one face: their numbers → { own: the faces, n: elements }
  const MOST_TEXTS = 20; // looked at in one element, that a <br> or a link parts: they nearly always have the same font
  let at = 0, counts = new Map(), missed = false, ranked = [], samples = []; // ranked: the faces, the most used first; samples: where each of the faces is written, for Chromium to tell its font

  /** The color with an opacity declared apart (fill-opacity) in it. */
  const faded = (color, opacity) => {
    if (!(opacity < 1)) return color;
    const [, name, body, alpha = 1] = color.match(/^(rgb)a?\((.*?, .*?, [^,]*?)(?:, ([\d.e-]+))?\)$/) || color.match(/^(\w+)\((.*?)(?: \/ ([\d.e-]+))?\)$/) || [];
    return !name ? color : name === 'rgb' ? `rgba(${body}, ${alpha * opacity})` : `${name}(${body} / ${alpha * opacity})`;
  };
  /** Squashed to nothing by a transform, as an underline waiting for the mouse. */
  const flat = (st) => { if (/(^| )0( |$)/.test(st.scale)) return true; if (st.transform === 'none') return false; const m = new DOMMatrix(st.transform); return m.is2D && !(m.a * m.d - m.b * m.c); };
  /** Whether an element is not drawn, nor anything in it (gone), and how far back the scrolls around it go (x, y): what is
      above the window may be a scroll away, of the page or of a part of it. Follows where things are drawn: through slots. */
  const placeOf = (e) => {
    if (places.has(e)) return places.get(e);
    const root = e.getRootNode(), up = e.assignedSlot || e.parentElement || root.host, around = up && placeOf(up);
    const place = { gone: true, x: 0, y: 0 };
    places.set(e, place);
    if (around?.gone || INNER_SVG.has(e.localName) || e.localName.startsWith('kona-')) return place;
    const st = getComputedStyle(e);
    if (st.display !== 'contents') {
      if (!e.checkVisibility({ opacityProperty: true }) || flat(st)) return place;
      const { width, height } = e.getBoundingClientRect();
      if (!isPage(e) && st.overflow !== 'visible' && ((width <= 1 && height <= 1) || width < .5 || height < .5)) return place; // a closed accordion, or words only for screen readers; a 1px line is thinner than 1 at a display scale of 125%
    }
    place.gone = false;
    if (around && st.position !== 'fixed') {
      const ups = getComputedStyle(up); // these two start at their end, and scroll back from there
      place.x = around.x + up.scrollLeft + (ups.direction === 'rtl' ? up.scrollWidth - up.clientWidth : 0);
      place.y = around.y + up.scrollTop + (ups.flexDirection === 'column-reverse' ? up.scrollHeight - up.clientHeight : 0);
    }
    return place;
  };
  const isPage = (e) => e === document.documentElement || e === document.body;

  const colorsOf = (own) => {
    const add = (c) => { if (/^(rgb|color|lab|lch|okl)/.test(c) && !/^rgba\(.*, 0\)$|\/ 0\)$/.test(c)) own.add(c); };
    /** A fill or a stroke; of a gradient, the color of each stop. */
    const ink = (value, opacity, e) => {
      const id = value.match(/^url\("[^"]*#([^"]+)"\)/)?.[1];
      if (!id) { add(faded(value, opacity)); return; }
      let from = e.getRootNode().getElementById(id);
      for (let i = 0; i < 5 && from && !from.querySelector('stop'); i++) from = e.getRootNode().getElementById((from.href?.baseVal || '').split('#')[1] || ''); // one gradient may take the stops of another
      for (const stop of from?.matches('linearGradient, radialGradient') ? from.querySelectorAll('stop') : []) { const st = getComputedStyle(stop); add(faded(st.stopColor, st.stopOpacity * opacity)); }
    };
    return {
      add,
      /** field: a field or a button; what is Chromium's in it is left out, but a background only next to borders left alone too, or in one with none (bare: a slider, a checkbox). */
      box(st, field = false, bare = false) {
        const native = (s) => { const border = `${st[`border${s}Style`]} ${st[`border${s}Color`]}`; return field && (NATIVE_BORDER.test(border) || (bare && NATIVE_BARE.test(border))); };
        if (!(bare || SIDES.every(native)) || !NATIVE_BACK.test(st.backgroundColor)) add(st.backgroundColor);
        // of a gradient, each of its colors; never what a picture's address may have written in it
        if (st.backgroundImage.includes('gradient(')) for (const [c] of st.backgroundImage.replace(/url\("(?:[^"\\]|\\.)*"\)/g, '').matchAll(/\b(?:rgba?|color|lab|lch|oklab|oklch)\([^()]*\)/g)) add(c);
        for (const s of SIDES) if (!native(s) && parseFloat(st[`border${s}Width`]) && !/none|hidden/.test(st[`border${s}Style`])) add(st[`border${s}Color`]);
      },
      /** area: whether it has an inside to fill, that a straight line has not. */
      shape(e, st, area = true, of = (name) => st[name]) {
        if (area && e.localName !== 'line') ink(of('fill'), of('fill-opacity'), e);
        if (parseFloat(st.strokeWidth)) ink(of('stroke'), of('stroke-opacity'), e);
      },
    };
  };
  /** What a <use> paints a shape of its symbol with: the symbol's own color, or the one the <use> hands down. A
      stylesheet's color shows in the symbol by not being the one around it. (shortcut: one that is the same as around it can't be
      told from none, until a site's icons come out black for it) */
  const handed = (shape, symbol, name, st) => {
    for (let n = shape; n; n = n === symbol ? null : n.parentElement) {
      const own = n.style?.[name] || n.getAttribute(name);
      if (own && own !== 'inherit') return /^currentcolor$/i.test(own) ? st.color : getComputedStyle(n)[name];
      const here = getComputedStyle(n);
      if (n.parentElement && here[name] !== getComputedStyle(n.parentElement)[name]) return here[name] === here.color ? st.color : here[name]; // the symbol's text color: it said currentColor
    }
    return st[name];
  };
  const useOf = (e, st, paint) => {
    const [file, id] = (e.href.baseVal || '').split('#'), symbol = !file && id && e.getRootNode().getElementById(id);
    if (!symbol) { if (file && st.fill !== 'rgb(0, 0, 0)') paint.add(st.fill); return; } // in a file apart it can't be looked at: black is only what fill is when nobody sets it
    for (const shape of [...(symbol.matches(SHAPES) ? [symbol] : []), ...symbol.querySelectorAll(SHAPES)]) paint.shape(shape, getComputedStyle(shape), true, (name) => handed(shape, symbol, name, st));
  };
  /** Whether a text is of a disabled field or button, in the gray Chromium gives it. */
  const off = (e, color) => {
    if (!/^rgb\((84|109|128|170), \1, \1\)$|, 0\.3\)$/.test(color)) return false;
    const field = e.closest('button:disabled, input:disabled, textarea:disabled, select:disabled, option:disabled, optgroup:disabled');
    if (!field) return false;
    if (field.matches('button, [type=submit], [type=reset], [type=button]')) return color === 'rgba(16, 16, 16, 0.3)' || color === 'rgba(255, 255, 255, 0.3)';
    const own = getComputedStyle(field).colorScheme, scheme = own === 'normal' ? document.querySelector('meta[name="color-scheme"]')?.content || '' : own;
    if (/dark/.test(scheme) && (!/light/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches)) return color === 'rgb(170, 170, 170)';
    return /^(select|option|optgroup)$/.test(field.localName) ? color === 'rgb(128, 128, 128)' || color === 'rgb(109, 109, 109)' : color === 'rgb(84, 84, 84)';
  };
  /** What an element writes itself, [{ style, text, native: in a color of the browser }…]: a text in a component is drawn where its slot is. */
  const writes = (e, st) => {
    if (e.matches('video, audio, canvas, progress, meter')) return []; // their text is for browsers that don't know them
    if (e.localName === 'slot' && e.assignedNodes().length) return []; // its own text is only for when it gets none
    const texts = TEXTS.evaluate(e, XPathResult.UNORDERED_NODE_ITERATOR_TYPE), all = [];
    for (let n; all.length < MOST_TEXTS && (n = texts.iterateNext());) if (/\S/.test(n.data) && (!e.shadowRoot || n.assignedSlot)) all.push({ style: n.assignedSlot ? getComputedStyle(n.assignedSlot) : st, text: n.data });
    if (all.length || !e.matches('input, textarea, select') || NO_TEXT.test(e.type)) return all;
    if (e.value || /^(submit|reset)$/.test(e.type)) return [{ style: st, text: e.type === 'password' ? '•' : e.selectedOptions?.[0]?.text || e.value || e.type }];
    const style = e.placeholder && getComputedStyle(e, '::placeholder');
    return style ? [{ style, text: e.placeholder, native: style.webkitTextFillColor === NATIVE_HINT }] : [];
  };
  /** What a ::before or ::after writes: its strings, counters and quote marks, not its pictures nor the words for screen readers after a "/". */
  const written = ({ content, quotes }) => {
    const mark = quotes === 'none' ? '' : quotes.match(/"((?:[^"\\]|\\.)*)"/)?.[1] ?? '“';
    let text = '';
    for (const [all, string] of content.matchAll(/url\("(?:[^"\\]|\\.)*"\)|(?:counters?|attr)\([^)]*\)|"((?:[^"\\]|\\.)*)"|(?:no-)?(?:open|close)-quote|\//g)) { if (all === '/') break; text += string ?? (/^(url|no-)/.test(all) ? '' : all.endsWith('quote') ? mark : '1'); }
    return text;
  };
  /** The language a text is in, that chooses between fonts; it comes from outside of a component too. */
  const langOf = (e) => { for (let n = e; n; n = n.getRootNode().host) { const near = n.closest('[lang]'); if (near) return near.lang; } return ''; };

  /** The alphabet of a character: a font may have one and not another. Han and kana go together, and so do Latin's parts. */
  const alphabet = (p) => (p < 0x250 || (p >= 0x1e00 && p < 0x1f00) ? 0 : p < 0x2e80 ? p >> 8 : p < 0xa000 ? 0x2e : p >= 0xac00 && p < 0xd800 ? 0xac : p > 0xffff ? p >> 12 : p >> 8);
  /** Counts a text for the font it is drawn with: texts of the same style and alphabet have the same one. own: the faces its element already counts for. */
  const countText = (own, lang, st, all) => {
    const text = all.match(/\S[^]{0,99}/)?.[0];
    if (!text) return;
    let most = /[a-z]/i.test(text) ? 0 : -1; // -1: only numbers and signs
    if (/[^\x00-\x7f]/.test(text)) {
      const uses = new Map();
      for (const c of text.match(/[\p{L}\p{N}\p{Co}]/gu) || text.match(/\S/gu)) { const a = alphabet(c.codePointAt()); uses.set(a, (uses.get(a) || 0) + 1); }
      most = [...uses].sort((a, b) => b[1] - a[1])[0][0];
    }
    const style = { fontFamily: st.fontFamily, fontWeight: st.fontWeight, fontStyle: st.fontStyle, fontStretch: st.fontStretch }, key = [...Object.values(style), most, lang].join('\n');
    let face = faces.get(key);
    if (!face) {
      if (faces.size >= MOST_FACES) { missed = true; return; }
      faces.set(key, face = { id: faces.size, style, lang, text, n: 0, sizes: new Set() });
    }
    if (!own.has(face)) face.n++;
    own.add(face);
    if (text.length > face.text.length) face.text = text;
    const size = Math.round(parseFloat(st.fontSize) * 10) / 10;
    if (face.sizes.has(size) || face.sizes.size < MOST_SIZES) face.sizes.add(size); else missed = true;
  };

  /** The font of a sample, for a canvas. */
  const penFont = (sample) => { const st = getComputedStyle(sample); return `${st.fontStyle} ${st.fontWeight} 48px ${st.fontFamily}`; };

  /** Whether a ::before or ::after takes any room that way; one within the line has no size to tell (auto), only its text. */
  const thick = (ps, size, ...sides) => ps[size] === 'auto' || [ps[size], ...sides.flatMap((s) => [ps[`padding${s}`], ps[`border${s}Width`]])].some((v) => parseFloat(v) > 0);

  const visit = (e) => {
    const place = placeOf(e);
    if (place.gone) return;
    const st = getComputedStyle(e), boxless = st.display === 'contents';
    if (e.shadowRoot) lists.push(e.shadowRoot.querySelectorAll('*'));
    const page = isPage(e), { width, height, right, bottom } = e.getBoundingClientRect();
    const speck = width <= 1 && height <= 1;
    if (st.visibility !== 'visible') return; // what is inside may say otherwise
    if (!boxless && !page && (bottom + place.y <= 0 || right + place.x <= 0)) return; // kept out of the page, where no scroll goes
    const own = new Set(), paint = colorsOf(own), shape = e instanceof SVGElement && e.localName !== 'svg' && e.localName !== 'foreignObject';
    const texts = parseFloat(st.fontSize) ? writes(e, st) : [], [text] = texts, faced = new Set(), lang = langOf(e);
    for (const t of texts) countText(faced, lang, t.style, t.text);
    if (text && !shape && /block|flow-root|list-item|table-c/.test(st.display)) for (const p of ['::first-letter', '::first-line']) { // a drop cap
      const ps = getComputedStyle(e, p);
      if (['fontFamily', 'fontWeight', 'fontStyle', 'fontSize'].some((k) => ps[k] !== st[k]) && parseFloat(ps.fontSize)) countText(faced, lang, ps, p === '::first-letter' ? text.text.match(/\S/u)?.[0] || '' : text.text);
    }
    if (shape) {
      if (e.localName === 'use') useOf(e, st, paint);
      else if (text || ((width || height) && e.matches(SHAPES))) paint.shape(e, st, !!width && !!height);
    } else {
      if (text && !text.native && !off(e, text.style.webkitTextFillColor)) paint.add(text.style.webkitTextFillColor);
      if (page || (!boxless && !speck && width && height)) paint.box(st, st.appearance !== 'none' && e.matches('input, textarea, select, button'), e.localName === 'input' && NO_TEXT.test(e.type));
      if (!NO_PSEUDO.has(e.localName)) for (const p of ['::before', '::after']) {
        const ps = getComputedStyle(e, p);
        if (/^(none|normal)$/.test(ps.content) || ps.display === 'none' || ps.visibility !== 'visible' || ps.opacity === '0' || flat(ps)) continue;
        const words = written(ps);
        if (/\S/.test(words)) { paint.add(ps.webkitTextFillColor); if (parseFloat(ps.fontSize)) countText(faced, lang, ps, words); } // the icons of an icon font are written here
        if (thick(ps, 'width', 'Left', 'Right') && thick(ps, 'height', 'Top', 'Bottom')) paint.box(ps);
      }
      if (/^i?frame$/.test(e.localName) && !speck) frames.push(e);
    }
    if (faced.size > 1) {
      const key = [...faced].map((f) => f.id).join();
      if (mixed.has(key)) mixed.get(key).n++; else if (mixed.size < MOST_MIXED) mixed.set(key, { own: [...faced], n: 1 });
    }
    const picked = e.localName === 'option' && e.matches(':checked');
    for (const c of own) if (!picked || !NATIVE_PICKED.test(c)) counts.set(c, (counts.get(c) || 0) + 1);
  };

  return {
    frames,
    /** Reads for some milliseconds: { done, colors: [[color, elements]…], missed }, only what is new since the last time.
        missed: an element couldn't be read, as a form with a field named like what is asked of it ("matches"). */
    step(ms) {
      const end = performance.now() + ms;
      counts = new Map(); places = new WeakMap(); missed = false;
      while (lists.length && performance.now() < end) {
        if (at < lists[0].length) { try { visit(lists[0][at++]); } catch { missed = true; } } else { lists.shift(); at = 0; }
      }
      return { done: !lists.length, colors: [...counts], missed };
    },
    /** Writes a sample of each face in an element of its own, out of sight, and tells how it is used, the most used first:
        [{ n, weight, sizes }]. Asked of the page's own texts, Chromium first lists all that is around them: 6 s on a
        page with 320,000 elements, frozen meanwhile. */
    faces() {
      const host = document.createElement('div') /* a site can define an element of another name, and get in */, root = host.attachShadow({ mode: 'closed' });
      ranked = [...faces.values()].sort((a, b) => b.n - a.n);
      host.style.cssText = ['all:initial', 'display:flex' /* no ::first-letter of the site */, 'position:fixed', 'visibility:hidden', 'contain:strict', 'width:0', 'height:0'].map((s) => `${s}!important`).join(';');
      samples = ranked.map(({ style, lang, text }) => { const s = document.createElement('span'); if (lang) s.lang = lang; Object.assign(s.style, style, { whiteSpace: 'nowrap' }); s.textContent = text; root.append(s); return s; });
      document.documentElement.append(host);
      host.getBoundingClientRect(); // Chromium tells no font of what isn't laid out yet
      this.tidy = () => host.remove();
      setTimeout(this.tidy, 3000); // if nobody asks for it, when the reading ends (WAIT, in main/features/font-info.js)
      return ranked.map(({ n, style, sizes }) => ({ n, weight: +style.fontWeight, sizes: [...sizes] }));
    },
    /** The faces that share elements, [[their places in faces()], elements]…: the same font may draw them all. */
    mixed: () => { const places = new Map(ranked.map((f, i) => [f, i])); return [...mixed.values()].map(({ own, n }) => [own.map((f) => places.get(f)), n]); },
    sample: (i) => samples[i].firstChild,
    /** The sample with the font's name in it, in the installed font of that name if there is one, or null when a part of the font
        would have to be downloaded for it, or when it is a condensed or expanded one: a canvas would draw the normal one of its family. */
    rename([i, name]) {
      if (getComputedStyle(samples[i]).fontStretch !== '100%') return null;
      samples[i].textContent = ''; // or its text would download what the check below avoids
      samples[i].style.fontFamily = `"${name.replace(/["\\]/g, '\\$&')}", ${samples[i].style.fontFamily}`;
      if (!document.fonts.check(penFont(samples[i]), name)) return null;
      samples[i].textContent = name;
      samples[i].getBoundingClientRect();
      return samples[i].firstChild;
    },
    /** A picture of that name: the site's font stays in the page, and never gets into Kona's own interface. */
    draw(i) {
      const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'), name = samples[i].textContent;
      pen.font = penFont(samples[i]);
      const m = pen.measureText(name), up = Math.min(100, Math.ceil(m.fontBoundingBoxAscent)), down = Math.min(60, Math.ceil(m.fontBoundingBoxDescent)), left = Math.max(0, Math.ceil(m.actualBoundingBoxLeft));
      Object.assign(canvas, { width: Math.min(4000, left + Math.ceil(Math.max(m.width, m.actualBoundingBoxRight))), height: up + down });
      pen.font = penFont(samples[i]); // a canvas forgets it with its size
      pen.fillText(name, left, up);
      return canvas.toDataURL();
    },
  };
};
