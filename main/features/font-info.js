// The selected text at a right click: which font Chromium really drew it with ("Identify font"), and what its contrast
// is measured from ("Identify color", color-info.js). And how a page is asked, for the clicked image (image-info.js), the Style guide (style-guide.js) and screenshots (screenshot.js) too. Through the DevTools protocol (webContents.debugger). Connects, reads and always disconnects; works next to an open DevTools.

const WAIT = 3000; // a busy page, or one stopped at a breakpoint, never answers

/** A web font file without a name of use: Chromium writes "OTS derived font" where there is none, and foundries put "." or their copyright there so that nobody installs it. */
const nameless = (name) => /^\p{P}*$/u.test(name) || /^(OTS derived font$|copyright\b)/i.test(name);

// Document and every open shadow root inside it
const ALL_ROOTS = String.raw`() => { const all = [document]; for (const r of all) for (const e of r.querySelectorAll('*')) if (e.shadowRoot) all.push(e.shadowRoot); return all; }`;

// These run in a world of their own, out of reach of a page that replaces DOM functions.
// The selected text at a point, or the nearest to it (a line gap, a transparent layer on top); never text outside the
// selection. Follows the selection through open shadow roots, where each tree is selected from one boundary to the
// other, or wholly, as the element that holds it.
// Without a url it answers the iframe at the point instead: the clicked text is further in.
const PICK = String.raw`(x, y, url) => {
  let top = document.elementFromPoint(x, y);
  for (let e = top; e?.shadowRoot && (e = e.shadowRoot.elementFromPoint(x, y)) && e.getRootNode() === top.shadowRoot;) top = e;
  if (url === null) return top?.matches('iframe, frame, embed, object') ? top : null;
  if (url && url !== location.href) return null; // another frame took the clicked one's place (shortcut: not told apart when both have the same address)
  const roots = (${ALL_ROOTS})();
  const s = getSelection()?.getComposedRanges({ shadowRoots: roots.slice(1) })[0];
  if (!s || s.collapsed) return null;
  const within = (n, root) => { while (n && n.getRootNode() !== root) n = n.getRootNode().host; return n; };
  const selected = new Map(), part = document.createRange();
  let best = null, least = Infinity;
  for (const root of roots) {
    const a = within(s.startContainer, root), b = within(s.endContainer, root), outer = root.host && selected.get(root.host.getRootNode());
    let range = outer === true || (outer && outer.intersectsNode(root.host));
    if (a || b) {
      range = document.createRange();
      range.selectNodeContents(root);
      if (a === s.startContainer) range.setStart(a, s.startOffset); else if (a) range.setStartBefore(a);
      if (b === s.endContainer) range.setEnd(b, s.endOffset); else if (b) range.setEndAfter(b);
    }
    selected.set(root, range);
    if (!range) continue;
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = texts.nextNode());) {
      if (range !== true && !range.intersectsNode(n)) continue;
      const from = n === s.startContainer ? s.startOffset : 0, to = n === s.endContainer ? s.endOffset : n.length;
      if (!/\S/.test(n.data.slice(from, to))) continue;
      const el = n.parentElement || root.host;
      part.setStart(n, from); part.setEnd(n, to);
      for (const r of part.getClientRects()) {
        if (!r.width || !r.height) continue;
        const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        if (d > least || (d === least && el !== top)) continue;
        const st = getComputedStyle(el);
        if (st.visibility === 'visible' && st.userSelect !== 'none') { best = n; least = d; }
      }
    }
  }
  return best;
}`;
/** A font's name without its CSS quotes and escapes. STYLE takes it into the page: nothing from outside it. */
const unquoted = (f) => f.trim().replace(/^(["'])(.*)\1$/, '$2').replace(/\\(["\\])/g, '$1');
// What the site asked for; the name of a web font it loaded comes first, for a font file without a name
const STYLE = String.raw`function () {
  const st = getComputedStyle(this.assignedSlot || this.parentElement || this.parentNode.host);
  const bare = ${unquoted};
  const asked = (st.fontFamily.match(/"(?:[^"\\]|\\.)*"|[^,"]+/g) || []).map(bare).filter(Boolean);
  const loaded = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => bare(f.family).toLowerCase()));
  return { weight: +st.fontWeight, italic: st.fontStyle !== 'normal', stretch: parseFloat(st.fontStretch), size: parseFloat(st.fontSize), family: asked.find((f) => loaded.has(f.toLowerCase())) || asked[0], asked };
}`;

// What the boxes around an element do to what it paints: { box, opacity, clipped, group }, or null when an effect changes
// its colors. box: where they let it show; clipped: a background cut to the shape of the text; group: the outermost faded one.
const AROUND = String.raw`(el) => {
  let opacity = 1, clipped = false, group = null, box = [0, 0, innerWidth, innerHeight];
  for (let e = el; e; e = e.assignedSlot || e.parentElement || e.getRootNode().host) {
    const c = getComputedStyle(e);
    if (c.filter !== 'none' || c.mixBlendMode !== 'normal' || c.maskImage !== 'none') return null;
    if (c.webkitBackgroundClip.includes('text')) clipped = true;
    if (c.opacity !== '1') { opacity *= c.opacity; group = e; }
    if (c.overflow !== 'visible' && e !== document.documentElement && e !== document.body && c.display !== 'inline') {
      const b = e.getBoundingClientRect();
      box = [Math.max(box[0], b.left), Math.max(box[1], b.top), Math.min(box[2], b.right), Math.min(box[3], b.bottom)];
    }
  }
  return { box, opacity, clipped, group };
}`;
// Where the page lets an iframe show, in the page's pixels; null when the page changes its colors
const SHOWN = String.raw`function () { const a = (${AROUND})(this); return a && a.opacity === 1 ? a.box : null; }`;
// What the contrast needs: the color, how see-through its boxes make it, its size and where its selected part is, in the
// frame's pixels. {} when the point isn't on it; null when no single color draws it, or what the site paints changes it.
const INK = String.raw`function (x, y) {
  const el = this.assignedSlot || this.parentElement || this.parentNode.host, st = getComputedStyle(el), roots = [], part = document.createRange();
  for (let r = this.getRootNode(); r.host; r = r.host.getRootNode()) roots.push(r);
  const s = getSelection()?.getComposedRanges({ shadowRoots: roots })[0];
  if (!s) return null;
  part.selectNodeContents(this);
  if (s.startContainer === this) part.setStart(this, s.startOffset);
  if (s.endContainer === this) part.setEnd(this, s.endOffset);
  const all = [...part.getClientRects()].filter((r) => r.width && r.height), size = parseFloat(st.fontSize) || 16, room = parseFloat(st.lineHeight) || 0;
  // near a line's edges (trailing selection, italic overhang) or between two lines is still on the text
  const padX = Math.max(5, Math.min(8, size * 0.35));
  if (!all.some((r) => { const padY = Math.max(4, (room - r.height) / 2 + 1); return x >= r.left - padX && x <= r.right + padX && y >= r.top - padY && y <= r.bottom + padY; })) return {};
  const svg = el instanceof SVGElement, color = svg ? st.fill : st.webkitTextFillColor;
  const alpha = color.startsWith('rgba(') || color.includes('/') ? parseFloat(color.match(/[\d.]+(?=\)$)/)) : 1;
  const around = (${AROUND})(el);
  if (!around || !/^(rgb|color|lab|lch|okl)/.test(color)) return null;
  const { box, clipped, group } = around, opacity = around.opacity * (svg ? st.fillOpacity : 1);
  if (!alpha || !opacity || (clipped && alpha < 1)) return null;
  // the height of the letters, without the room above and below them, that may be outside of a tight box; in view
  const seen = all.map((r) => [Math.max(box[0], r.left), Math.max(box[1], r.top + r.height * .15), Math.min(box[2], r.right), Math.min(box[3], r.bottom - r.height * .15)])
    .filter(([l, t, r, b]) => r > l && b > t).slice(0, 200);
  const clear = (v) => /^rgba\(.*, 0\)$|\/ 0\)$/.test(v);
  const visible = (e) => {
    if (getComputedStyle(e).visibility !== 'visible') return false;
    for (let p = e; p; p = p.assignedSlot || p.parentElement || p.getRootNode().host) if (getComputedStyle(p).opacity === '0') return false;
    return true;
  };
  const paints = (e, pseudo) => { const c = getComputedStyle(e, pseudo); return (!pseudo || c.content !== 'none') && c.opacity !== '0' && c.visibility === 'visible' && (c.backgroundImage !== 'none' || c.backdropFilter !== 'none' || !clear(c.backgroundColor)); };
  const inked = (c, paint) => c[paint] !== 'none' && c[paint + 'Opacity'] !== '0' && !clear(c[paint]);
  const drawn = (e) => { const c = getComputedStyle(e); return c.opacity !== '0' && (inked(c, 'fill') || inked(c, 'stroke')); }; // charts have clear shapes, only for the mouse
  const paintsSelf = (e) => (e.matches('img, picture, video, canvas, svg, iframe, embed, object, image, use') && !e.contains(el)) || (e.matches('rect, path, circle, ellipse, line, polygon, polyline') && drawn(e)) || paints(e);
  const shows = (e) => visible(e) && (paintsSelf(e) || paints(e, '::before') || paints(e, '::after'));
  // a background faded together with its text: what is behind both can't be told
  if (group) {
    const inside = [group, ...group.querySelectorAll('*')];
    if (inside.length > 2000 || inside.some((e) => e !== el && shows(e) && (() => { const b = e.getBoundingClientRect(); return seen.some(([l, t, r, d]) => b.left < r && b.right > l && b.top < d && b.bottom > t); })()) || (!clipped && shows(el))) return null;
  }
  // not where something else is painted over any part of a line, pointer-events: none layers included
  const sheetRoots = (${ALL_ROOTS})(), sheet = (css) => { const s = new CSSStyleSheet(); s.replaceSync(css); return s; };
  const hit = sheet('*, *::before, *::after { pointer-events: auto !important; }');
  const pseudos = ['::before', '::after'];
  const pseudoSheets = { '::before': sheet('* { pointer-events: none !important; } *::before { pointer-events: auto !important; }'), '::after': sheet('* { pointer-events: none !important; } *::after { pointer-events: auto !important; }') };
  const allSheets = new Set([hit, ...Object.values(pseudoSheets)]);
  const chain = [];
  for (let p = el; p; p = p.assignedSlot || p.parentElement || p.getRootNode().host) chain.push(p);
  const ancestors = new Set(chain);
  let root = this.getRootNode();
  for (let p = this; p; p = p.assignedSlot || p.parentElement) if (p.assignedSlot) root = p.assignedSlot.getRootNode();
  const totalW = seen.reduce((n, [l, , r]) => n + (r - l), 0), stepX = Math.max(12, totalW / 80);
  const swap = (off, on) => { for (const r of sheetRoots) { r.adoptedStyleSheets = r.adoptedStyleSheets.filter((x) => x !== off); if (on) r.adoptedStyleSheets.push(on); } };
  const visCache = new Map(), selfCache = new Map(), pseudoCache = { '::before': new Map(), '::after': new Map() };
  const isVisible = (e) => { if (!visCache.has(e)) visCache.set(e, visible(e)); return visCache.get(e); };
  const isSelf = (e) => { if (!selfCache.has(e)) selfCache.set(e, paintsSelf(e)); return selfCache.get(e); };
  const hasPseudo = (e, p, own) => {
    const m = pseudoCache[p];
    let v = m.get(e);
    if (v === undefined) { v = paints(e, p) ? (parseInt(getComputedStyle(e, p).zIndex, 10) < 0 ? 1 : 3) : 0; m.set(e, v); }
    return (v & (own ? 2 : 1)) !== 0;
  };
  const covered = new Array(seen.length).fill(false), pending = { '::before': [], '::after': [] };
  let lines;
  swap(null, hit);
  try {
    for (let i = 0; i < seen.length; i++) {
      const [l, t, r, b] = seen[i];
      const x0 = Math.min(l + 1, (l + r) / 2), x1 = Math.max(r - 1, (l + r) / 2);
      const y0 = Math.min(t + 1, (t + b) / 2), y1 = Math.max(b - 1, (t + b) / 2);
      const ys = y1 - y0 > 2 ? (seen.length <= 10 ? [y0, (t + b) / 2, y1] : [y0, y1]) : [(t + b) / 2];
      const xs = [x0];
      for (let px = x0 + stepX; px < x1; px += stepX) xs.push(px);
      if (x1 > x0) xs.push(x1);
      line: for (const py of ys) for (const px of xs) {
        const stack = root.elementsFromPoint(px, py), stopAt = chain.find((a) => stack.includes(a));
        for (const e of stack) {
          if (e === stopAt) {
            if (isVisible(e)) for (const p of pseudos) if (hasPseudo(e, p, true)) pending[p].push([i, e, px, py]);
            break;
          }
          if (ancestors.has(e)) {
            if (isVisible(e)) for (const p of pseudos) if (hasPseudo(e, p, true)) pending[p].push([i, e, px, py]);
            continue;
          }
          if (!isVisible(e)) continue;
          if (isSelf(e)) { covered[i] = true; break line; }
          for (const p of pseudos) if (hasPseudo(e, p, false)) pending[p].push([i, e, px, py]);
        }
      }
    }
    // at most one stylesheet pass per pseudo-element across all sampled points
    let active = hit;
    for (const p of pseudos) {
      const list = pending[p].filter(([i]) => !covered[i]);
      if (!list.length) continue;
      swap(active, pseudoSheets[p]);
      active = pseudoSheets[p];
      for (const [i, e, px, py] of list) if (!covered[i] && root.elementsFromPoint(px, py).includes(e)) covered[i] = true;
    }
    lines = seen.filter((_, i) => !covered[i]);
  } finally { for (const r of sheetRoots) r.adoptedStyleSheets = r.adoptedStyleSheets.filter((x) => !allSheets.has(x)); }
  // a shadow is drawn under the selection, whose own colors don't reach it: away for as long as a reading may take (SHOW, in color-info.js, brings it back sooner)
  if (st.textShadow !== 'none') el.animate([{ textShadow: 'none' }, { textShadow: 'none' }], { duration: ${WAIT}, id: 'kona.plain' });
  return { color, opacity, size: parseFloat(st.fontSize), weight: +st.fontWeight, lines };
}`;

/** A name made by the site: no control or text-direction characters, and not endless. */
const clean = (s) => [...String(s || '').replace(/\p{Z}|\s/gu, ' ').replace(/\p{C}/gu, '').replace(/ +/g, ' ').trim()].slice(0, 100).join('');

/** A point of the session's view, in the pixels of a frame drawn there as the quad [x, y, ...] from its top left corner. */
function into([ax, ay, bx, by, , , dx, dy], [w, h], [x, y]) { // shortcut: no perspective, if pages with 3D iframes ever matter
  const ux = bx - ax, uy = by - ay, vx = dx - ax, vy = dy - ay, px = x - ax, py = y - ay, area = ux * vy - uy * vx;
  return [(px * vy - py * vx) / area * w, (ux * py - uy * px) / area * h];
}

/** A box of a frame, in the pixels of the session's view where the frame is drawn as that quad. */
function outOf([ax, ay, bx, by, , , dx, dy], [w, h], [left, top, right, bottom]) {
  const xs = [], ys = [];
  for (const px of [left / w, right / w]) for (const py of [top / h, bottom / h]) { xs.push(ax + px * (bx - ax) + py * (dx - ax)); ys.push(ay + px * (by - ay) + py * (dy - ay)); }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** What `answer` tells of what `pick` finds at a point of the page (CSS pixels), in the frame clicked there: goes down through the iframes to its depth.
    Without a click, as deep as there are iframes: `answer` hears of each on the way, and tells its box in the page's pixels (null: stop there). */
async function query(command, join, clicked, x, y, answer, pick) {
  let depth = clicked ? 0 : Infinity;
  for (let f = clicked; f?.parent; f = f.parent) depth++;
  const { frameTree } = await command('Page.getFrameTree');
  let frameId = frameTree.frame.id, session, own, quad, views = []; // views: the frames whose own view holds the session's, from the inside out
  const clips = []; // where the frames around let the text show, in the page's pixels
  let at = [x, y]; // in the session's view: the page, or the last iframe that runs in a process of its own
  const send = (method, params) => command(method, params, session);
  for (let level = 0; ; level++) {
    if (own) session = own;
    const { executionContextId: contextId } = await send('Page.createIsolatedWorld', { frameId });
    const run = async (expression, returnByValue = false) => (await send('Runtime.evaluate', { expression, contextId, returnByValue })).result;
    const size = quad && (await run('[innerWidth, innerHeight]', true)).value, point = quad ? into(quad, size, at) : at;
    const around = quad ? [[quad, size], ...views] : [];
    if (own) { at = point; views = around; }
    // an about: frame may have been written by the page, and then it carries the page's address
    const url = level < depth ? null : !level || clicked.url.startsWith('about:') ? '' : clicked.url;
    const { objectId } = await run(`(${clicked && level < depth ? PICK : pick})(${point.join(', ')}, ${JSON.stringify(url)})`);
    if (!objectId) return null;
    const outward = (box) => around.reduce((b, [q, s]) => outOf(q, s, b), box);
    if (level === depth) return answer(send, objectId, { point, outward, clips, frameId });
    if (!clicked) {
      const box = await answer(send, objectId, { outward, clips });
      if (!box) return null;
      clips.push(box);
    }
    if (answer === inkOf) {
      const { result: { value: box } } = await send('Runtime.callFunctionOn', { objectId, functionDeclaration: SHOWN, returnByValue: true });
      if (!box) return null;
      clips.push(outward(box));
    }
    const { node } = await send('DOM.describeNode', { objectId });
    if (!clicked && (!node.frameId || node.frameId === frameId)) return null; // not an iframe
    ({ frameId } = node);
    quad = (await send('DOM.getBoxModel', { objectId })).model.content;
    own = await join(frameId);
  }
}

const STYLE_WORD = / (?:(?:Extra|Ultra|Semi|Demi)? ?(?:Light|Bold)|Thin|Hairline|Regular|Medium|Black|Heavy|\d+pt)$/i;
/** The family of a font in Google Fonts, as it is spelled there (google-fonts.json, updated by scripts/google-fonts.js
    before each release), or null. The files Google serves have the weight in their name ("Lato Black"): it goes, word by
    word, until a family is found, so that "Archivo Black", which is one, stays whole; unless the site asked for
    Archivo, whose weight 900 has that same name. */
function onGoogle(name, asked = []) {
  const find = (names, n) => names.find((f) => f.toLowerCase() === n.toLowerCase());
  const whole = find(require('./google-fonts.json'), name), shorter = name.replace(STYLE_WORD, '');
  if (shorter === name || (whole && (find(asked, name) || !find(asked, shorter)))) return whole || null;
  return onGoogle(shorter, asked) || whole || null;
}

/** The answers of some commands ([method, params]). Starting them downloads again the stylesheets the cache didn't keep: refused just while they start (the page sends nothing meanwhile). */
async function withoutLoading(send, ...commands) {
  const [, , ...answers] = await Promise.all([send('Network.enable'), send('Network.setBlockedURLs', { urls: ['*'] }), ...commands.map((c) => send(...c)), send('Network.setBlockedURLs', { urls: [] })]);
  return answers;
}

/** Before drawnFont: gets a page or an iframe ready to tell its fonts. */
async function startFonts(send) {
  await send('DOM.enable');
  await withoutLoading(send, ['CSS.enable']);
  await send('DOM.getDocument', { depth: 0 }); // node ids only exist after it
}

/** What the site asked for a text node (STYLE), the name of the font that draws most of it, and whether that is a web font; or null. */
async function drawnBy(send, objectId) {
  const { nodeId } = await send('DOM.requestNode', { objectId });
  const { result: { value: style } } = await send('Runtime.callFunctionOn', { objectId, functionDeclaration: STYLE, returnByValue: true });
  const { fonts } = await send('CSS.getPlatformFontsForNode', { nodeId });
  if (!style || !fonts.length) return null;
  const letters = new Map(); // a web font split into files comes once per file
  for (const f of fonts) letters.set(f.familyName, (letters.get(f.familyName) || 0) + f.glyphCount);
  const [drawn] = [...letters].sort((a, b) => b[1] - a[1])[0];
  return { style, drawn, web: fonts.some((f) => f.familyName === drawn && f.isCustomFont) };
}

/** The font that draws a text node. */
async function drawnFont(send, objectId) {
  const { style, drawn } = await drawnBy(send, objectId) || {};
  if (!style) return null;
  const own = clean(drawn);
  const name = !nameless(own) ? own : clean(style.family);
  return name ? { name, weight: style.weight, size: style.size, google: onGoogle(name, style.asked) } : null;
}

const fontOf = async (send, objectId) => { await startFonts(send); return drawnFont(send, objectId); };

/** What two boxes have in common. */
const within = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
/** The color and the place of a text node, in the page's pixels (INK). */
async function inkOf(send, objectId, { point: [x, y], outward, clips }) {
  const { result: { value } } = await send('Runtime.callFunctionOn', { objectId, functionDeclaration: INK, arguments: [{ value: x }, { value: y }], returnByValue: true });
  if (!value?.lines) return value || null;
  return { ...value, lines: value.lines.map((line) => clips.reduce(within, outward(line))).filter(([l, t, r, b]) => r > l && b > t) };
}

/** What a task tells of a page through its debugger, (command, join) => answer, or null after `wait` (0: as long as it takes). */
async function connected(wc, task, wait) {
  const joined = [];
  let dbg, ours = false, timer;
  try {
    dbg = wc.debugger;
    if (!dbg.isAttached()) { dbg.attach('1.3'); ours = true; }
    const command = (method, params = {}, session = undefined) => dbg.sendCommand(method, params, session);
    /** The session of an iframe in another process; none for one in its parent's, which is no target. */
    const join = async (targetId) => {
      const { targetInfos } = await command('Target.getTargets'); // also what makes Chromium prepare them: before it, none can be attached
      if (!targetInfos.some((t) => t.targetId === targetId)) return undefined;
      const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
      joined.push(sessionId);
      return sessionId;
    };
    return await Promise.race([
      task(command, join),
      new Promise((done) => { if (wait) timer = setTimeout(done, wait, null); }),
    ]);
  } catch { return null; } finally {
    clearTimeout(timer);
    // disconnecting the page disconnects its iframes; from someone else's connection, only the iframes are ours
    if (ours) try { dbg.detach(); } catch { /* the page is gone */ }
    else for (const sessionId of joined) dbg.sendCommand('Target.detachFromTarget', { sessionId }).catch(() => {});
  }
}

/** (page, task): the page's tasks one after the other, each answering null if it fails. */
function oneAtATime() {
  const last = new WeakMap();
  return (wc, task) => { const next = Promise.resolve(last.get(wc)).then(task).catch(() => null); last.set(wc, next); return next; };
}
const inTurn = oneAtATime(); // or the first reading to end would disconnect both
/** The same, after the page's other tasks. */
const withPage = (wc, task, wait = WAIT) => inTurn(wc, () => connected(wc, task, wait));
/** What `answer` tells of what `pick` finds (the selected text, if not said) at a point of the page, or null (query). */
const askPage = async (wc, clicked, x, y, answer, pick = PICK) => (!clicked ? null : withPage(wc, (command, join) => query(command, join, clicked, x, y, answer, pick)));
/** { name, weight, size, google } of the selected text at a point of the page (CSS pixels), in the frame clicked there, or null. */
const fontAt = (wc, clicked, x, y) => askPage(wc, clicked, x, y, fontOf);
/** { color, opacity, size, weight, lines } of that text, {} when the point isn't on it, or null when its color can't be told. */
const inkAt = (wc, clicked, x, y) => askPage(wc, clicked, x, y, inkOf);

module.exports = { fontAt, inkAt, askPage, query, withPage, within, startFonts, drawnFont, drawnBy, unquoted, withoutLoading, oneAtATime, WAIT };
