// "Identify color" (right click on a page): the color a point of the page shows on the screen, what the contrast of the
// selected text is measured from, and the still picture the loupe works on. All from a capture of the page.
// The menu and the info card are drawn by Kona's window, not by the page, so they are never in the capture.
const { BrowserWindow, screen } = require('electron');
const { hideMarks } = require('./notes');
const { inkAt } = require('./font-info');

const WAIT = 3000; // a busy page never paints, a covered one is never captured
const PDF_VIEWER = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai';
const SAMPLES = 20000;
const CELL = 4; // captures start on multiples of it: at 125%, 150% or 175% those are whole pixels, so nothing is blended

// Selected and found text without its tint, and no words of Live Text (preload/live-text-page.js) over an image. The ids
// are only there to win over the site's own ::selection rules (shortcut: not over those inside a closed shadow tree, if a site ever has them).
const PLAIN = ['selection', 'search-text', 'search-text:current']
  .map((p) => `:not(#_#_#_)::${p} { background-color: transparent !important; color: currentcolor !important; }`)
  .concat('kona-live-text { opacity: 0 !important; }').join('\n');
// The selected letters away too: what is left is their background
const LETTERS = PLAIN.replace('color: currentcolor !important;', 'color: transparent !important; -webkit-text-fill-color: transparent !important; -webkit-text-stroke-color: transparent !important; fill: transparent !important; stroke: transparent !important; text-decoration-color: transparent !important;');
// A shadow is drawn under the selection, whose own rules don't reach it
const SHADOWS = '\n:not(#_#_#_) { text-shadow: none !important; transition: none !important; }';
// In every open shadow tree too, where a component may have rules of its own; ends when the page has painted without the tint
const HIDE = (css) => `(() => {
  const s = window[Symbol.for('kona.plain')] = new CSSStyleSheet(), roots = [document];
  s.replaceSync(${JSON.stringify(css)});
  for (const r of roots) { for (const e of r.querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot); r.adoptedStyleSheets.push(s); }
  s.roots = roots;
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
})()`;
const SHOW = `(() => {
  const k = Symbol.for('kona.plain'), s = window[k];
  delete window[k];
  for (const r of s?.roots || []) r.adoptedStyleSheets = r.adoptedStyleSheets.filter((x) => x !== s);
})()`;

/** The frames whose selection may tint the point: the clicked one and those around it, the page last. */
function framesOf(wc, clicked) {
  const list = [];
  for (let f = clicked; f?.parent; f = f.parent) list.push(f);
  return [...list, wc];
}

/** The page, or a box of it widened to whole cells: { left, top, width, height, scale, pixel(x, y) }, the last ones in screen pixels from its corner. */
async function capture(wc, box) {
  const down = (v) => Math.max(0, Math.floor(v / CELL) * CELL), left = box ? down(box[0]) : 0, top = box ? down(box[1]) : 0;
  const shot = await wc.capturePage(box && { x: left, y: top, width: down(box[2]) + CELL - left, height: down(box[3]) + CELL - top });
  if (shot.isEmpty()) return null;
  const scale = screen.getDisplayMatching(BrowserWindow.fromWebContents(wc.hostWebContents).getBounds()).scaleFactor;
  const { width, height } = shot.getSize(); // smaller at the edges of the page
  const data = shot.toBitmap();
  // see-through where the page paints nothing: on screen that's the white behind every page (the colors come already multiplied by the alpha)
  const pixel = (x, y) => { const i = (y * width + x) * 4, white = 255 - data[i + 3]; return [data[i + 2], data[i + 1], data[i]].map((v) => Math.min(255, v + white)); };
  return { left, top, width, height, scale, data, pixel };
}
async function captureColor(wc, x, y) {
  const shot = await capture(wc, [x, y, x, y]);
  // Chromium rounds the point of a right click up from its screen pixel: down again gives that one (at 125% or 150% it can be the next)
  const at = (v, size) => Math.min(Math.floor(v * shot.scale), size - 1);
  return shot && shot.pixel(at(x - shot.left, shot.width), at(y - shot.top, shot.height));
}
/** Up to SAMPLES pixels, evenly spread, of some boxes of the page: [r, g, b, r, g, b…], or null when there are none. */
async function captureBoxes(wc, boxes) {
  const edge = (i, pick) => pick(...boxes.map((b) => b[i]));
  const shot = boxes.length && await capture(wc, [edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)]);
  if (!shot) return null;
  const px = boxes.map(([l, t, r, b]) => { const x = (v) => Math.min(shot.width, Math.round((v - shot.left) * shot.scale)), y = (v) => Math.min(shot.height, Math.round((v - shot.top) * shot.scale)); return [x(l), y(t), x(r), y(b)]; });
  const step = Math.max(1, Math.ceil(Math.sqrt(px.reduce((n, [l, t, r, b]) => n + (r - l) * (b - t), 0) / SAMPLES))), out = [];
  for (const [l, t, r, b] of px) for (let y = t; y < b; y += step) for (let x = l; x < r; x += step) out.push(...shot.pixel(x, y));
  return out.length ? Uint8Array.from(out) : null;
}

/** What `take` gets from the page while the css is on it, or null. */
async function read(wc, { frame, selected }, css, take) {
  let timer, added, frames = [];
  try {
    if (selected && frame?.parent?.origin === PDF_VIEWER) return null; // it paints the selection itself: the tint can't be taken out
    frames = framesOf(wc, frame);
    // an iframe with its scripts off refuses: no matter, unless there is a tint to take out
    const hide = (f) => f.executeJavaScript(HIDE(css)).catch((e) => { if (selected) throw e; });
    added = wc.insertCSS(css); // reaches the closed shadow trees, by inheritance
    const plain = Promise.all([added, hideMarks(wc, true), ...frames.map(hide)]);
    return await Promise.race([
      // a capture may still get the frame before, with the tint, on a heavy page: the first one is thrown away
      plain.then(() => wc.capturePage({ x: 0, y: 0, width: CELL, height: CELL })).then(take),
      new Promise((done) => { timer = setTimeout(done, WAIT, null); }),
    ]);
  } catch { return null; } finally {
    clearTimeout(timer);
    // not waited for: a busy page does it when it can
    added?.then((key) => wc.removeInsertedCSS(key)).catch(() => {});
    hideMarks(wc, false).catch(() => {});
    for (const f of frames) try { f.executeJavaScript(SHOW).catch(() => {}); } catch { /* the frame is gone */ }
  }
}

const reading = new WeakMap(); // page → its last reading: the next waits, or the first to end would bring the tint back too soon
const inTurn = (wc, task) => {
  const next = Promise.resolve(reading.get(wc)).then(task);
  reading.set(wc, next);
  return next;
};
/**
 * What a point of the page (in the view's pixels, zoom included) shows on the screen, or null. clicked: { frame, selected } of the right click there.
 * [r, g, b]; on selected text { color, opacity, large, pixels }: its declared color, as CSS, and the pixels behind it; { point: [r, g, b] } when its contrast can't be measured.
 */
const colorAt = (wc, clicked, x, y) => inTurn(wc, async () => {
  const point = () => read(wc, clicked, PLAIN, () => captureColor(wc, x, y));
  if (!clicked.selected || clicked.frame?.parent?.origin === PDF_VIEWER) return point();
  const zoom = wc.getZoomFactor() || 1, since = Date.now(), ink = await inkAt(wc, clicked.frame, x / zoom, y / zoom);
  if (ink && !ink.lines) return point();
  if (ink?.lines.length) {
    const pixels = await read(wc, clicked, ink.shadow ? LETTERS + SHADOWS : LETTERS, () => captureBoxes(wc, ink.lines.map((b) => b.map((v) => v * zoom))));
    return pixels && { color: ink.color, opacity: ink.opacity, large: ink.size >= 24 || (ink.size >= 18.66 && ink.weight >= 700), pixels };
  }
  const rgb = Date.now() - since < WAIT ? await point() : null; // a page that didn't answer isn't waited for twice
  return rgb && { point: rgb };
});
/** The page as it is now, for the loupe: { width, height, data } in screen pixels (BGRA, multiplied by the alpha), or null. */
const stillOf = (wc, clicked) => inTurn(wc, () => read(wc, clicked, PLAIN, async () => {
  const shot = await capture(wc);
  return shot && { width: shot.width, height: shot.height, data: shot.data };
}));

module.exports = { colorAt, stillOf };
