// "Take screenshot" (renderer/screenshot.js): finds the element under the mouse and copies it, an area, what is on the screen or the whole page, as an image.
// The dark layer is drawn by Kona's window, not by the page, so it is never in the picture. Nothing is written to the disk until the person saves the thumbnail or drags it out.
const { app, BrowserWindow, clipboard, ClipboardItem, dialog, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');
const { domainToUnicode } = require('url');
const { onUi, handleUi } = require('../ipc');
const { uniquePath } = require('./downloads');
const { writeWhole } = require('./image-save');
const { query, withPage, within, WAIT } = require('./font-info');

const LIMIT = 16384; // pixels a side, that a graphics card and the programs it is pasted in can hold
const PATIENCE = 20000; // a heavy page may take seconds to draw a piece
const PRELOADS = 999; // the isolated world Electron runs them in
const MOST = 2 ** 26; // pixels in all (256 MB): a page as wide as a 4K screen still reaches the limit

// The smallest element that can be seen at a point, in open shadow trees too. Not a layer with nothing in it, there only to
// catch the mouse; nor one whose box is elsewhere (a card's link that covers it all). A drawing counts as a whole, not each of its lines.
// Buttons and links the mouse goes through (a disabled one, often) count too: an animation lets it stop at them meanwhile, no attribute changes.
const PICK = String.raw`(x, y) => {
  const holds = (e) => { const r = e.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  const woken = [], wake = (e) => { if (holds(e) && getComputedStyle(e).pointerEvents === 'none') woken.push(e.animate([{ pointerEvents: 'auto' }, { pointerEvents: 'auto' }], 1000)); };
  const under = (root) => { root.querySelectorAll('button, a, input, select, textarea').forEach(wake); return root.elementsFromPoint(x, y); };
  const at = (root) => under(root).filter((e) => e.getRootNode() === root).flatMap((e) => (e.shadowRoot ? [...at(e.shadowRoot), e] : [e]));
  const clear = (v) => /^rgba\(.*, 0\)$|\/ 0\)$/.test(v);
  const empty = (e) => {
    const c = getComputedStyle(e);
    return !e.shadowRoot && !e.childNodes.length && !e.matches('img, video, canvas, svg, iframe, frame, embed, object, input, textarea, select, hr, progress, meter, audio')
      && clear(c.backgroundColor) && [c.backgroundImage, c.boxShadow, c.backdropFilter].every((v) => v === 'none') && ['Top', 'Right', 'Bottom', 'Left'].every((s) => !parseFloat(c['border' + s + 'Width']))
      && ['::before', '::after'].every((p) => getComputedStyle(e, p).content === 'none');
  };
  const whole = (e) => { while (e.ownerSVGElement) e = e.ownerSVGElement; return e; };
  try { return at(document).map(whole).find((e) => holds(e) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !empty(e)) || document.documentElement; } finally { for (const a of woken) a.cancel(); }
}`;

const ROOT = '() => document.documentElement';

// Where it is, in the frame's pixels, without what the boxes around it cut: for the page itself, all of it. In an iframe, only what it shows.
const BOX = String.raw`function (pageX) {
  const root = document.documentElement, all = document.scrollingElement || root, top = window === window.top, st = (e) => getComputedStyle(e);
  const cut = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])], of = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const view = [visualViewport.width * visualViewport.scale, visualViewport.height * visualViewport.scale]; // exact: the sizes below are rounded
  const back = pageX - scrollX >= 1 ? all.scrollWidth - all.clientWidth : 0; // how far a page that goes to the left does so: its pixels (pageX) are counted from there
  const flow = st(root).overflowX === 'visible' && document.body ? st(document.body).overflowX : st(root).overflowX; // the page's own, wherever it is set
  // what a page keeps past its side edge and doesn't let anybody scroll to (a closed menu, often) isn't part of it
  const held = /hidden|clip/.test(flow), wide = all.scrollWidth > all.clientWidth ? all.scrollWidth : view[0], high = all.scrollHeight > all.clientHeight ? all.scrollHeight : view[1];
  const [start, end] = !held ? [-back, wide - back] : back ? [scrollX, view[0]] : [0, view[0] + scrollX];
  let box = top ? [start - scrollX, -scrollY, end - scrollX, high - scrollY] : [0, 0, innerWidth, innerHeight];
  if (this !== root) {
    box = cut(box, of(this));
    let place = st(this).position;
    const above = (e) => e.matches(':modal, :popover-open, :fullscreen'); // drawn over the whole page: nothing around cuts it
    for (let e = this; !above(e) && (e = e.assignedSlot || e.parentElement || e.getRootNode().host) && e !== root;) {
      const c = st(e), moved = ['transform', 'translate', 'rotate', 'scale', 'filter', 'backdropFilter', 'perspective'].some((p) => c[p] !== 'none') || /transform|translate|rotate|scale|filter|perspective/.test(c.willChange) || /paint|layout|strict|content/.test(c.contain);
      if (place === 'fixed' ? !moved : place === 'absolute' && c.position === 'static' && !moved) continue; // it isn't laid out in this one
      place = c.position;
      if (c.display !== 'inline' && c.overflow !== 'visible' && !(e === document.body && st(root).overflow === 'visible')) box = cut(box, of(e));
    }
  }
  return { box, scroll: [scrollX, scrollY], from: [scrollX + back, scrollY], view };
}`;

// To draw a part out of view, Chromium draws the whole page, and that holds a long article for 9 seconds at each piece. So what is far
// from the piece and out of view is hidden meanwhile, by an animation: no layout nor attribute changes. Without a piece, it all comes back.
// It also hides every scrollbar, and what they leave free would move the page: their room is kept.
const ONLY = String.raw`(from, to) => {
  for (const a of globalThis.konaAway || []) a.cancel();
  // a page that animates everything, with a delay, would only show it again after that
  // shortcut: not in closed shadow trees, that can't be read from here; when one leaves holes in a picture, go through them with the DOM domain
  const roots = globalThis.konaRoots ||= [document];
  for (let round = 0, late = true; late && round < 100; round++) { // one inside another only starts when the outer one ends
    late = false;
    for (const root of roots) for (const t of root.getAnimations()) if (t.transitionProperty === 'visibility') { t.finish(); late = true; }
  }
  roots.length = 1;
  const away = globalThis.konaAway = [], ROOM = 300; // shadows, and letters taller than their line
  if (from === undefined) return;
  const all = document.scrollingElement || document.documentElement, bars = innerWidth - all.clientWidth > 1 ? [[document.documentElement, { scrollbarGutter: 'stable' }]] : [];
  const bar = (e) => {
    const wide = e.offsetWidth - e.clientWidth, high = e.offsetHeight - e.clientHeight;
    if (e === all || !e.clientWidth || !(wide > 1 || high > 1)) return;
    const c = getComputedStyle(e), sum = (...names) => names.reduce((n, name) => n + parseFloat(c[name]), 0);
    if (wide - sum('borderLeftWidth', 'borderRightWidth') > 1) bars.push([e, { scrollbarGutter: 'stable' }]);
    if (high - sum('borderTopWidth', 'borderBottomWidth') > 1) { // no gutter is kept for this one
      const exact = e.getBoundingClientRect().height, tall = Math.abs(exact - e.offsetHeight) < 1 ? exact : e.offsetHeight; // the whole number only where a transform resizes it
      bars.push([e, { height: tall - (c.boxSizing === 'border-box' ? 0 : sum('borderTopWidth', 'borderBottomWidth', 'paddingTop', 'paddingBottom')) + 'px' }]);
    }
  };
  const inside = (e) => (e instanceof SVGElement ? [] : [...(e.shadowRoot?.children || []), ...e.children]);
  const reach = new Map(); // element → from where to where it and all inside it go
  const measure = (e) => {
    if (e.shadowRoot) roots.push(e.shadowRoot);
    bar(e);
    const r = e.getBoundingClientRect(), h = Math.max(r.height, e.scrollHeight);
    let own = h ? [r.top + scrollY, r.top + scrollY + h] : [Infinity, -Infinity];
    for (const c of inside(e)) { const [a, b] = measure(c); own = [Math.min(own[0], a), Math.max(own[1], b)]; }
    reach.set(e, own);
    return own;
  };
  const hide = (e) => {
    const [a, b] = reach.get(e);
    if (a > b) return;
    const far = (start, end) => b < start - ROOM || a > end + ROOM;
    // what has the keyboard would lose it; and it ends by itself, should Kona be gone by then
    if (far(from, to) && far(scrollY, scrollY + innerHeight) && !e.contains(document.activeElement)) away.push(e.animate([{ visibility: 'hidden' }, { visibility: 'hidden' }], { duration: ${PATIENCE} }));
    else for (const c of inside(e)) hide(c);
  };
  measure(document.body); for (const c of document.body.children) hide(c);
  for (const [e, kept] of bars) away.push(e.animate([kept, kept], { duration: ${PATIENCE} }));
}`;

/** A box in whole screen pixels, as Chromium rounds the edges of what it paints. */
function pixelsOf(box, scale) {
  const [x, y, right, bottom] = box.map((v) => Math.round(v * scale));
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}
/** The same, no larger than an image may be. */
function limited(px) {
  const width = Math.min(px.width, LIMIT);
  return { ...px, width, height: Math.min(px.height, LIMIT, Math.floor(MOST / width)) };
}
/** The pieces of it that fit in the view, that together make it whole. */
function strips({ x, y, width, height }, [w, h]) {
  if (!(width * height <= 1000 * w * h)) throw new Error('no view to draw it in'); // the page tells its size: with none, this would never end
  const list = [];
  for (let top = 0; top < height; top += h) for (let left = 0; left < width; left += w) list.push({ x: x + left, y: y + top, width: Math.min(w, width - left), height: Math.min(h, height - top) });
  return list;
}
/** A part of a picture: { width, height, data (BGRA) }, or null outside of it. */
function crop(shot, px) {
  const size = shot.getSize(), x = Math.max(0, px.x), y = Math.max(0, px.y);
  const width = Math.min(size.width, px.x + px.width) - x, height = Math.min(size.height, px.y + px.height) - y;
  return width > 0 && height > 0 ? { width, height, data: shot.crop({ x, y, width, height }).toBitmap() } : null;
}
/** Colors come already multiplied by their alpha. */
function onWhite(data) {
  for (let i = 3; i < data.length; i += 4) {
    const white = 255 - data[i];
    if (!white) continue;
    for (let k = i - 3; k < i; k++) data[k] = Math.min(255, data[k] + white);
    data[i] = 255;
  }
  return data;
}

/** A page that doesn't answer isn't waited for. */
function soon(answer, wait = WAIT) {
  let timer;
  return Promise.race([answer, new Promise((_ok, no) => { timer = setTimeout(no, wait, new Error('no answer')); })]).finally(() => clearTimeout(timer));
}

const layers = new WeakMap(); // page → its open layer: one connection to its debugger for as long as the mouse looks for an element
function layerOf(wc) {
  if (layers.has(wc)) return layers.get(wc);
  const layer = { over: false, work: null }, kept = new Map(); // the session of each iframe in a process of its own and the world of each frame, that every question would make again
  let done;
  const closed = new Promise((ok) => { done = ok; });
  layer.left = new Promise((ok) => { layer.end = () => { layer.over = true; layers.delete(wc); ok(); Promise.resolve(layer.work).catch(() => {}).then(done); }; }); // a page being drawn is put back first
  layer.page = new Promise((ok, no) => {
    withPage(wc, (command, join) => {
      const once = async (key, make) => { if (!kept.has(key)) { const made = await make(); if (made) kept.set(key, made); return made; } return kept.get(key); };
      ok({ kept, join: (id) => once(id, () => join(id)),
        command: (method, params, session) => (method === 'Page.createIsolatedWorld' ? once(`${session} ${params.frameId}`, () => command(method, params, session)) : command(method, params, session)) });
      return closed;
    }, 0).then(() => no(new Error('not connected')));
  });
  layer.page.catch(() => {});
  layers.set(wc, layer);
  return layer;
}

/** The element at a point of the view (with ROOT as `pick`, the page itself, whatever the point): its box in the view, how the page is scrolled and where in the page's pixels the view starts. */
async function elementAt(wc, x, y, scale, pick = PICK) {
  const { command, join, kept } = await layerOf(wc).page, zoom = wc.getZoomFactor() || 1;
  const { cssLayoutViewport: { pageX } } = await command('Page.getLayoutMetrics');
  let found = null;
  const answer = async (send, objectId, { outward, clips }) => {
    const { result: { value } } = await send('Runtime.callFunctionOn', { objectId, functionDeclaration: BOX, arguments: [{ value: pageX }], returnByValue: true });
    const [left, top] = outward([0, 0, 0, 0]).map((v) => Math.round(v * zoom * scale) / (zoom * scale) - v); // an iframe starts on a whole screen pixel
    const [l, t, r, b] = outward(value.box), box = clips.reduce(within, [l + left, t + top, r + left, b + top]);
    if (box[2] <= box[0] || box[3] <= box[1]) return null;
    found = { ...(found || value), box, zoom };
    return box;
  };
  try { await query(command, join, null, x / zoom, y / zoom, answer, pick); } catch (e) { kept.clear(); if (!found) throw e; } // an iframe that left or can't be read: itself
  return found;
}

/** For the layer: { box: { x, y, width, height } in screen pixels of the view, or null when the mouse isn't over it, scroll, at: the point }, or null.
    Without a point (the mouse hasn't moved since the layer opened), where the mouse is over the view ({ left, top, width, height } in the window). */
async function outlineAt(wc, { x, y, view, scale }) {
  let over = true;
  if (view) {
    const mouse = screen.getCursorScreenPoint(), window = BrowserWindow.fromWebContents(wc.hostWebContents).getContentBounds();
    x = mouse.x - window.x - view.left; y = mouse.y - window.y - view.top;
    over = x >= 0 && y >= 0 && x < view.width && y < view.height;
  }
  const at = over ? { x, y } : { x: 0, y: 0 };
  const found = await soon(elementAt(wc, at.x, at.y, scale)).catch(() => null);
  return found && { box: over ? pixelsOf(found.box, found.zoom * scale) : null, scroll: found.scroll.join(), at };
}

/** A box of the page, wherever it's scrolled to, in pieces: Chromium can draw another part of a page without moving or resizing it,
    but only as much as fits in the view (asked for more, it repeats that much). */
async function drawn(wc, layer, px, view, scale, zoom) {
  const { command } = await layer.page, data = Buffer.alloc(px.width * px.height * 4);
  const { frameTree: { frame: { id: frameId } } } = await soon(command('Page.getFrameTree'));
  const { executionContextId: contextId } = await soon(command('Page.createIsolatedWorld', { frameId }));
  const only = async (piece, wait) => {
    // Chromium tells the page of a new size at each piece, and an open menu would close: it isn't let to hear it (preload/page-preload.js)
    await soon(wc.executeJavaScriptInIsolatedWorld(PRELOADS, [{ code: `konaDeaf(${piece.length ? PATIENCE : 200})` }])).catch(() => {});
    return soon(command('Runtime.evaluate', { expression: `(${ONLY})(${piece.join()})`, contextId }), wait);
  };
  let shooting = null;
  try {
    for (const s of strips(px, view)) {
      if (layer.over) return null;
      await Promise.race([only([s.y, s.y + s.height].map((v) => v / scale / zoom), PATIENCE), layer.left]);
      const clip = { x: s.x / scale, y: s.y / scale, width: s.width / scale, height: s.height / scale, scale: 1 };
      shooting = soon(command('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, captureBeyondViewport: true, clip }), PATIENCE);
      const shot = await Promise.race([shooting, layer.left]);
      if (!shot) return null;
      const piece = crop(nativeImage.createFromBuffer(Buffer.from(shot.data, 'base64')), { x: 0, y: 0, width: s.width, height: s.height });
      if (piece?.width !== s.width || piece.height !== s.height) throw new Error('a piece is missing');
      for (let row = 0; row < s.height; row++) piece.data.copy(data, ((s.y - px.y + row) * px.width + s.x - px.x) * 4, row * s.width * 4, (row + 1) * s.width * 4);
    }
  } finally {
    await shooting?.catch(() => {}); // left halfway, the tab would never get its scrollbars back
    await only([], WAIT).catch(() => {});
  }
  return { width: px.width, height: px.height, data };
}

/** Copies the element at a point (x, y), an area ({ x, y, width, height } in screen pixels of the view) or the page ('visible': what is on the screen; 'full': all that has loaded). { cut: it was too long }, or null when it failed or the layer closed meanwhile. */
async function capture(wc, { x = 0, y = 0, area, page, scale }) {
  const layer = layerOf(wc);
  try {
    let picture, cut = false;
    const view = async (px) => crop(await soon(wc.capturePage()), px);
    if (page === 'visible') area = { x: 0, y: 0, width: Infinity, height: Infinity };
    if (area) picture = await view(area);
    else {
      const { box, from, view: size, zoom } = await soon(elementAt(wc, x, y, scale, page ? ROOT : PICK)), k = zoom * scale;
      if (box[0] >= 0 && box[1] >= 0 && box[2] <= size[0] && box[3] <= size[1]) picture = await view(pixelsOf(box, k));
      else {
        const whole = pixelsOf(box.map((v, i) => v + from[i % 2]), k), px = limited(whole);
        cut = px.width < whole.width || px.height < whole.height;
        picture = await (layer.work = drawn(wc, layer, px, size.map((v) => Math.round(v * k)), scale, zoom));
      }
    }
    if (!picture) return null;
    const image = nativeImage.createFromBitmap(onWhite(picture.data), { width: picture.width, height: picture.height }), png = image.toPNG();
    await new Promise((r) => setTimeout(r, 50)); // making the PNG of a long page holds Kona: an Esc pressed meanwhile arrives now
    if (layer.over) return null;
    await copyPng(png);
    const thumb = thumbOf(image), { width, height } = thumb.getSize(), small = Math.min(1, 120 / width);
    keep(wc.hostWebContents, { png, name: fileNameOf(wc.getURL(), new Date()), icon: thumb.resize({ width: Math.round(width * small), height: Math.max(1, Math.round(height * small)) }) }); // a line keeps a pixel: with none, it can't be dragged
    return { cut, thumb: thumb.toDataURL() };
  } catch { return null; }
}
const endCapture = (wc) => { layers.get(wc)?.end(); };

const copyPng = (png) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);

/** A small picture of it, sharp at twice its size on the screen; of a long one, its start. */
function thumbOf(image) {
  const { width, height } = image.getSize(), w = Math.min(width, Math.max(height * 3, 440)), h = Math.min(height, Math.max(width, 320));
  const part = image.crop({ x: 0, y: 0, width: w, height: h });
  return w > 440 ? part.resize({ width: 440 }) : part;
}
/** "example.com 2026-12-29 17.05.33.png" */
function fileNameOf(url, when) {
  let host = '';
  try { host = domainToUnicode(new URL(url).hostname); } catch { /* no address */ }
  host = host.replace(/^www\./, '').replace(/[\\/:*?"<>|%[\]\p{C}]+/gu, ' ').trim().slice(0, 120)
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)\./i, '$1_'); // Windows takes these for devices
  return `${host || 'Screenshot'} ${when.toLocaleString('sv').replaceAll(':', '.')}.png`;
}

/* ───────────── The thumbnail: saved or dragged out ───────────── */
const DRAG_LIFE = 10 * 60000; // the program it was dropped in may read the file only when a message is sent
const kept = new WeakMap(); // window → { shot: { png, name, icon } while its thumbnail shows, folders: of the files dragged out of it }
const dragDir = () => path.join(app.getPath('userData'), 'Screenshot-drag');
const remove = (folder) => fs.rm(folder, { recursive: true, force: true }, () => {}); // in use: gone when Kona closes, or the next time it opens
function keep(ui, shot) {
  if (!kept.has(ui)) {
    const folders = new Set();
    kept.set(ui, { folders });
    ui.once('destroyed', () => folders.forEach(remove));
  }
  kept.get(ui).shot = shot;
}
/** As the person wants downloads. true: saved; false: it failed; null: the person gave up. */
async function saveShot(ui, shot, { dir, ask }) {
  if (!shot) return false;
  let file = uniquePath(dir, shot.name);
  if (ask) {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(ui), { defaultPath: file, filters: [{ name: 'PNG', extensions: ['png'] }] });
    if (r.canceled || !r.filePath) return null;
    file = r.filePath;
  }
  try { await writeWhole(file, shot.png); return true; } catch { return false; }
}
/** Windows only drags files that exist: one is made now, and doesn't stay. On Windows it returns when the drag ends. */
function dragShot(ui) {
  const { shot, folders } = kept.get(ui) || {};
  if (!shot) return false;
  const folder = path.join(dragDir(), randomUUID()), file = path.join(folder, shot.name);
  folders.add(folder);
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(file, shot.png);
    ui.startDrag({ file, icon: shot.icon });
    return true;
  } catch { return false; } finally { setTimeout(() => { folders.delete(folder); remove(folder); }, DRAG_LIFE); }
}
function registerScreenshot({ downloadsFor }) {
  app.whenReady().then(() => remove(dragDir())); // Kona didn't get to close; one opened over another never gets here
  app.on('will-quit', () => { try { fs.rmSync(dragDir(), { recursive: true, force: true }); } catch { /* in use */ } });
  handleUi('shot:save', (e) => saveShot(e.sender, kept.get(e.sender)?.shot, downloadsFor(e.sender)));
  handleUi('shot:drag', (e) => dragShot(e.sender));
  onUi('shot:forget', (e) => { const own = kept.get(e.sender); if (own) own.shot = null; });
  // a quote card (renderer/quote-card.js), drawn by Kona's window
  handleUi('quote:copy', (_e, png) => copyPng(png).then(() => true, () => false));
  handleUi('quote:save', (e, png, url) => saveShot(e.sender, { png, name: fileNameOf(url, new Date()) }, downloadsFor(e.sender)));
}

module.exports = { outlineAt, capture, endCapture, registerScreenshot, pixelsOf, limited, strips, crop, onWhite, fileNameOf };
