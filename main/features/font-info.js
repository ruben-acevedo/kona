// "Identify font" (right click on selected text): which font Chromium really drew at a point of a page, through the
// DevTools protocol (webContents.debugger). Connects, reads and always disconnects; works next to an open DevTools.

const WAIT = 3000; // a busy page, or one stopped at a breakpoint, never answers

const NAMELESS = 'OTS derived font'; // what Chromium writes in a web font file that has no name

// Both run in a world of their own, out of reach of a page that replaces DOM functions.
// The selected text at a point, or the nearest to it (a line gap, a transparent layer on top); never text outside the
// selection. Follows the selection through open shadow roots, where each tree is selected from one boundary to the
// other, or wholly, as the element that holds it.
// Without a url it answers the iframe at the point instead: the clicked text is further in.
const PICK = String.raw`(x, y, url) => {
  let top = document.elementFromPoint(x, y);
  for (let e = top; e?.shadowRoot && (e = e.shadowRoot.elementFromPoint(x, y)) && e.getRootNode() === top.shadowRoot;) top = e;
  if (url === null) return top?.matches('iframe, frame, embed, object') ? top : null;
  if (url && url !== location.href) return null; // another frame took the clicked one's place (shortcut: not told apart when both have the same address)
  const roots = [document];
  for (const r of roots) for (const e of r.querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot);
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
// What the site asked for; the name of a web font it loaded comes first, for a font file without a name
const STYLE = String.raw`function () {
  const st = getComputedStyle(this.assignedSlot || this.parentElement || this.parentNode.host);
  const bare = (f) => f.trim().replace(/^(["'])(.*)\1$/, '$2');
  const asked = (st.fontFamily.match(/"(?:[^"\\]|\\.)*"|[^,"]+/g) || []).map(bare).filter(Boolean);
  const loaded = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => bare(f.family).toLowerCase()));
  return { weight: +st.fontWeight, size: parseFloat(st.fontSize), family: asked.find((f) => loaded.has(f.toLowerCase())) || asked[0] };
}`;

/** A name made by the site: no control or text-direction characters, and not endless. */
const clean = (s) => [...String(s || '').replace(/\p{Z}|\s/gu, ' ').replace(/\p{C}/gu, '').replace(/ +/g, ' ').trim()].slice(0, 100).join('');

/** A point of the session's view, in the pixels of a frame drawn there as the quad [x, y, ...] from its top left corner. */
function into([ax, ay, bx, by, , , dx, dy], [w, h], [x, y]) { // shortcut: no perspective, if pages with 3D iframes ever matter
  const ux = bx - ax, uy = by - ay, vx = dx - ax, vy = dy - ay, px = x - ax, py = y - ay, area = ux * vy - uy * vx;
  return [(px * vy - py * vx) / area * w, (ux * py - uy * px) / area * h];
}

/** The font at a point of the page (CSS pixels), in the frame clicked there: goes down through the iframes to its depth. */
async function query(command, join, clicked, x, y) {
  let depth = 0;
  for (let f = clicked; f.parent; f = f.parent) depth++;
  const { frameTree } = await command('Page.getFrameTree');
  let frameId = frameTree.frame.id, session, own, quad;
  let at = [x, y]; // in the session's view: the page, or the last iframe that runs in a process of its own
  const send = (method, params) => command(method, params, session);
  for (let level = 0; ; level++) {
    if (own) session = own;
    const { executionContextId: contextId } = await send('Page.createIsolatedWorld', { frameId });
    const run = async (expression, returnByValue = false) => (await send('Runtime.evaluate', { expression, contextId, returnByValue })).result;
    const point = quad ? into(quad, (await run('[innerWidth, innerHeight]', true)).value, at) : at;
    if (own) at = point;
    // an about: frame may have been written by the page, and then it carries the page's address
    const url = level < depth ? null : !level || clicked.url.startsWith('about:') ? '' : clicked.url;
    const { objectId } = await run(`(${PICK})(${point.join(', ')}, ${JSON.stringify(url)})`);
    if (!objectId) return null;
    if (level === depth) return fontOf(send, objectId);
    ({ node: { frameId } } = await send('DOM.describeNode', { objectId }));
    quad = (await send('DOM.getBoxModel', { objectId })).model.content;
    own = await join(frameId);
  }
}

/** The font that draws a text node. */
async function fontOf(send, objectId) {
  await send('DOM.enable');
  // CSS.enable downloads again the stylesheets the cache didn't keep: refused just while it starts (the page sends nothing meanwhile)
  await Promise.all([send('Network.enable'), send('Network.setBlockedURLs', { urls: ['*'] }), send('CSS.enable'), send('Network.setBlockedURLs', { urls: [] })]);
  await send('DOM.getDocument', { depth: 0 }); // node ids only exist after it
  const { nodeId } = await send('DOM.requestNode', { objectId });
  const { result: { value: style } } = await send('Runtime.callFunctionOn', { objectId, functionDeclaration: STYLE, returnByValue: true });
  const { fonts } = await send('CSS.getPlatformFontsForNode', { nodeId });
  if (!style || !fonts.length) return null;
  const letters = new Map(); // a web font split into files comes once per file
  for (const f of fonts) letters.set(f.familyName, (letters.get(f.familyName) || 0) + f.glyphCount);
  const [drawn] = [...letters].sort((a, b) => b[1] - a[1])[0];
  const own = clean(drawn);
  const name = own && own !== NAMELESS ? own : clean(style.family);
  return name ? { name, weight: style.weight, size: style.size } : null;
}

async function read(wc, clicked, x, y) {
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
      query(command, join, clicked, x, y),
      new Promise((done) => { timer = setTimeout(done, WAIT, null); }),
    ]);
  } catch { return null; } finally {
    clearTimeout(timer);
    // disconnecting the page disconnects its iframes; from someone else's connection, only the iframes are ours
    if (ours) try { dbg.detach(); } catch { /* the page is gone */ }
    else for (const sessionId of joined) dbg.sendCommand('Target.detachFromTarget', { sessionId }).catch(() => {});
  }
}

const reading = new WeakMap(); // page → its last reading: the next waits, or the first to end would disconnect both
/** { name, weight, size } of the selected text at a point of the page (CSS pixels), in the frame clicked there, or null. */
function fontAt(wc, clicked, x, y) {
  const next = Promise.resolve(reading.get(wc)).then(() => read(wc, clicked, x, y));
  reading.set(wc, next);
  return next;
}

module.exports = { fontAt };
