// The Style guide (renderer/style-guide.js): the colors a page declares and the fonts that draw its texts, and how many of its
// elements use each. The page and its iframes of the same site are read through the DevTools protocol (font-info.js), by preload/style-guide-page.js.
const fs = require('fs');
const { withPage, startFonts, drawnFont, WAIT } = require('./font-info');
const { siteKeyOf } = require('../security/session-policy');

const PAGE = fs.readFileSync(require('../paths').preload('style-guide-page.js'), 'utf8');
const SLICE = 8; // ms the page is held at a time
const FONTS = 500; // ms kept for the fonts, at the end of the time there is
const MOST = 2000; // different colors: a hostile page could make them up without end
const MOST_FONTS = 100;
const PICTURE = /^data:image\/png;base64,[A-Za-z0-9+/=]{1,300000}$/;
const COLOR = /^(rgba?|color|lab|lch|oklab|oklch)\([\w\s.,%/+-]{1,120}\)$/; // they come from the site

/** The site a frame belongs to: one written by the page around it (about:blank, srcdoc, data:) is part of that page. */
const siteOfFrame = (url, around) => (!url || /^(about|data):/.test(url) ? around : siteKeyOf(url.replace(/^blob:/, '')));

/** Adds the fonts that draw the texts of a frame to got.fonts: name → { n: elements, weights, sizes, picture: its name written in it }. */
async function readFonts(send, ask, got) {
  const faces = (await ask('function () { return this.faces(); }', 0, true)).value;
  try {
    if (!faces.length) return;
    await startFonts(send);
    const first = new Map(); // font → the most used of its faces, among the normal ones: for a condensed one, a canvas would draw the normal one of its family
    const fontIn = async (fn, value) => { const { objectId } = await ask(fn, value, false); return objectId ? (await drawnFont(send, objectId))?.name : null; };
    const names = await Promise.all(faces.map((_, i) => fontIn('function (i) { return this.sample(i); }', i)));
    names.forEach((name, i) => {
      if (!name) return;
      if (!got.fonts.has(name) && got.fonts.size >= MOST_FONTS) { got.cut = true; return; }
      if (!got.fonts.has(name)) got.fonts.set(name, { n: 0, weights: new Set(), sizes: new Set(), picture: null });
      const font = got.fonts.get(name);
      font.n += faces[i].n; font.weights.add(faces[i].weight); for (const s of faces[i].sizes) font.sizes.add(s);
      if (!font.picture && faces[i].normal && !first.has(name)) first.set(name, i);
    });
    // an element with texts in several styles or alphabets counts once for the font that draws them
    for (const [places, n] of (await ask('function () { return this.mixed(); }', 0, true)).value) {
      const drawn = places.map((i) => names[i]).filter((name) => got.fonts.has(name));
      for (const name of drawn.filter((name, i) => drawn.indexOf(name) !== i)) got.fonts.get(name).n -= n;
    }
    // a font without the letters of its own name (icons, another alphabet) doesn't draw it: no picture then
    await Promise.all([...first].map(async ([name, i]) => {
      if (await fontIn('function (a) { return this.rename(a); }', [i, name]) !== name) return;
      const { value } = await ask('function (i) { return this.draw(i); }', i, true);
      if (PICTURE.test(value)) got.fonts.get(name).picture = value;
    }));
  } finally { await ask('function () { this.tidy(); }', 0, true); }
}

/** Reads the page and then its iframes, each found while reading the one around it, into got: { colors: color → elements, fonts, read, partial }. live: there is time for more. over: another reading took its place. */
async function readFrames(command, join, got, live, over) {
  const { frameTree: { frame } } = await command('Page.getFrameTree');
  const site = siteKeyOf(frame.url), frames = [{ frameId: frame.id }];
  for (const { frameId, session } of frames) {
    const send = (method, params) => command(method, params, session);
    try {
      const { executionContextId: contextId } = await send('Page.createIsolatedWorld', { frameId });
      const { result: { objectId } } = await send('Runtime.evaluate', { expression: `${PAGE}\n;__konaStyleGuide()`, contextId });
      if (!objectId) continue;
      const ask = async (functionDeclaration, value, returnByValue) => (await send('Runtime.callFunctionOn', { objectId, functionDeclaration, arguments: [{ value }], returnByValue })).result;
      let late = false;
      for (let done = false; !done;) {
        if (!live()) { if (over()) return; got.cut = late = true; break; }
        const { value } = await ask('function (ms) { return this.step(ms); }', SLICE, true);
        got.read = true;
        done = value.done;
        if (value.missed) got.cut = true;
        for (const [color, n] of value.colors) {
          if (!COLOR.test(color)) continue;
          if (got.colors.has(color) || got.colors.size < MOST) got.colors.set(color, (got.colors.get(color) || 0) + n); else got.cut = true;
        }
      }
      await readFonts(send, ask, got).catch(() => { got.cut = true; });
      if (late) return;
      for (let i = 0, found; (found = (await ask('function (i) { return this.frames[i]; }', i, false)).objectId); i++) {
        if (!live()) { got.cut = true; return; }
        const { node } = await send('DOM.describeNode', { objectId: found });
        const { targetInfos } = await command('Target.getTargets'), own = targetInfos.find((t) => t.targetId === node.frameId); // one in a process of its own
        if (siteOfFrame(own ? own.url : node.contentDocument?.documentURL, site) === site) frames.push({ frameId: node.frameId, session: own ? await join(node.frameId) : session });
      }
    } catch (e) { if (frameId === frame.id) throw e; } // an iframe may leave meanwhile
  }
  got.partial = !!got.cut;
}

const latest = new WeakMap(); // page → its last reading: a new one ends the one before
const ascending = (set) => [...set].sort((a, b) => a - b);
/** { colors: [[CSS color, elements that use it]…], fonts: [{ name, weights, sizes, picture }…], the most used first, partial } of a page, or null when it can't be read. */
async function styleGuideOf(wc) {
  const got = { colors: new Map(), fonts: new Map(), read: false, partial: true };
  latest.set(wc, got);
  await withPage(wc, (command, join) => {
    const until = Date.now() + WAIT - FONTS, over = () => latest.get(wc) !== got;
    return readFrames(command, join, got, () => !over() && Date.now() < until, over);
  });
  if (!got.read) return null;
  const fonts = [...got.fonts].sort((a, b) => b[1].n - a[1].n).map(([name, f]) => ({ name, weights: ascending(f.weights), sizes: ascending(f.sizes), picture: f.picture }));
  return { colors: [...got.colors], fonts, partial: !!got.partial };
}

module.exports = { styleGuideOf };
