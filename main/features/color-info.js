// "Identify color" (right click on a page): the color a point of the page shows on the screen, from a capture of it.
// The menu and the info card are drawn by Kona's window, not by the page, so they are never in the capture.
const { BrowserWindow, screen } = require('electron');
const { hideMarks } = require('./notes');

const WAIT = 3000; // a busy page never paints, a covered one is never captured
const PDF_VIEWER = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai';
const CELL = 4; // captures start on multiples of it: at 125%, 150% or 175% those are whole pixels, so nothing is blended

// Selected and found text without its tint, and no words of Live Text (preload/live-text-page.js) over an image. The ids
// are only there to win over the site's own ::selection rules (shortcut: not over those inside a closed shadow tree, if a site ever has them).
const PLAIN = ['selection', 'search-text', 'search-text:current']
  .map((p) => `:not(#_#_#_)::${p} { background-color: transparent !important; color: currentcolor !important; }`)
  .concat('kona-live-text { opacity: 0 !important; }').join('\n');
// In every open shadow tree too, where a component may have rules of its own; ends when the page has painted without the tint
const HIDE = `(() => {
  const s = window[Symbol.for('kona.plain')] = new CSSStyleSheet(), roots = [document];
  s.replaceSync(${JSON.stringify(PLAIN)});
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

async function capture(wc, x, y) {
  const left = x - (x % CELL), top = y - (y % CELL);
  const shot = await wc.capturePage({ x: left, y: top, width: CELL, height: CELL });
  if (shot.isEmpty()) return null;
  const scale = screen.getDisplayMatching(BrowserWindow.fromWebContents(wc.hostWebContents).getBounds()).scaleFactor;
  const { width, height } = shot.getSize(); // in screen pixels; smaller at the edges of the page
  // Chromium rounds the point of a right click up from its screen pixel: down again gives that one (at 125% or 150% it can be the next)
  const at = (v, size) => Math.min(Math.floor(v * scale), size - 1);
  const i = (at(y - top, height) * width + at(x - left, width)) * 4;
  // see-through where the page paints nothing: on screen that's the white behind every page (the colors come already multiplied by the alpha)
  const [b, g, r, a] = shot.toBitmap().subarray(i, i + 4);
  return [r, g, b].map((v) => Math.min(255, v + 255 - a));
}

async function read(wc, { frame, selected }, x, y) {
  let timer, css, frames = [];
  try {
    if (selected && frame?.parent?.origin === PDF_VIEWER) return null; // it paints the selection itself: the tint can't be taken out
    frames = framesOf(wc, frame);
    // an iframe with its scripts off refuses: no matter, unless there is a tint to take out
    const hide = (f) => f.executeJavaScript(HIDE).catch((e) => { if (selected) throw e; });
    css = wc.insertCSS(PLAIN); // reaches the closed shadow trees, by inheritance
    const plain = Promise.all([css, hideMarks(wc, true), ...frames.map(hide)]);
    return await Promise.race([
      plain.then(() => capture(wc, x, y)),
      new Promise((done) => { timer = setTimeout(done, WAIT, null); }),
    ]);
  } catch { return null; } finally {
    clearTimeout(timer);
    // not waited for: a busy page does it when it can
    css?.then((key) => wc.removeInsertedCSS(key)).catch(() => {});
    hideMarks(wc, false).catch(() => {});
    for (const f of frames) try { f.executeJavaScript(SHOW).catch(() => {}); } catch { /* the frame is gone */ }
  }
}

const reading = new WeakMap(); // page → its last reading: the next waits, or the first to end would bring the tint back too soon
/** The [r, g, b] a point of the page (in the view's pixels, zoom included) shows on the screen, or null. clicked: { frame, selected } of the right click there. */
function colorAt(wc, clicked, x, y) {
  const next = Promise.resolve(reading.get(wc)).then(() => read(wc, clicked, x, y));
  reading.set(wc, next);
  return next;
}

module.exports = { colorAt };
