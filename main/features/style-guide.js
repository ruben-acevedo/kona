// The Style guide (renderer/style-guide.js): the colors a page declares, and how many of its elements use each. The page and
// its iframes of the same site are read through the DevTools protocol (font-info.js), by preload/style-guide-page.js.
const fs = require('fs');
const { withPage, WAIT } = require('./font-info');
const { siteKeyOf } = require('../security/session-policy');

const PAGE = fs.readFileSync(require('../paths').preload('style-guide-page.js'), 'utf8');
const SLICE = 8; // ms the page is held at a time
const MOST = 2000; // different colors: a hostile page could make them up without end
const COLOR = /^(rgba?|color|lab|lch|oklab|oklch)\([\w\s.,%/+-]{1,120}\)$/; // they come from the site

/** The site a frame belongs to: one written by the page around it (about:blank, srcdoc, data:) is part of that page. */
const siteOfFrame = (url, around) => (!url || /^(about|data):/.test(url) ? around : siteKeyOf(url.replace(/^blob:/, '')));

/** Reads the page and then its iframes, each found while reading the one around it, into got: { colors: color → elements, read, partial }. */
async function readFrames(command, join, got, live) {
  const { frameTree: { frame } } = await command('Page.getFrameTree');
  const site = siteKeyOf(frame.url), frames = [{ frameId: frame.id }];
  for (const { frameId, session } of frames) {
    const send = (method, params) => command(method, params, session);
    try {
      const { executionContextId: contextId } = await send('Page.createIsolatedWorld', { frameId });
      const { result: { objectId } } = await send('Runtime.evaluate', { expression: `${PAGE}\n;__konaStyleGuide()`, contextId });
      if (!objectId) continue;
      const ask = async (functionDeclaration, value, returnByValue) => (await send('Runtime.callFunctionOn', { objectId, functionDeclaration, arguments: [{ value }], returnByValue })).result;
      for (let done = false; !done;) {
        if (!live()) return;
        const { value } = await ask('function (ms) { return this.step(ms); }', SLICE, true);
        got.read = true;
        done = value.done;
        if (value.missed) got.cut = true;
        for (const [color, n] of value.colors) {
          if (!COLOR.test(color)) continue;
          if (got.colors.has(color) || got.colors.size < MOST) got.colors.set(color, (got.colors.get(color) || 0) + n); else got.cut = true;
        }
      }
      for (let i = 0, found; live() && (found = (await ask('function (i) { return this.frames[i]; }', i, false)).objectId); i++) {
        const { node } = await send('DOM.describeNode', { objectId: found });
        const { targetInfos } = await command('Target.getTargets'), own = targetInfos.find((t) => t.targetId === node.frameId); // one in a process of its own
        if (siteOfFrame(own ? own.url : node.contentDocument?.documentURL, site) === site) frames.push({ frameId: node.frameId, session: own ? await join(node.frameId) : session });
      }
    } catch (e) { if (frameId === frame.id) throw e; } // an iframe may leave meanwhile
  }
  got.partial = !live() || !!got.cut;
}

const latest = new WeakMap(); // page → its last reading: a new one ends the one before
/** { colors: [[CSS color, elements that use it]…], partial } of a page, or null when it can't be read. */
async function styleGuideOf(wc) {
  const got = { colors: new Map(), read: false, partial: true };
  latest.set(wc, got);
  await withPage(wc, (command, join) => {
    const until = Date.now() + WAIT;
    return readFrames(command, join, got, () => latest.get(wc) === got && Date.now() < until);
  });
  return got.read ? { colors: [...got.colors], partial: got.partial } : null;
}

module.exports = { styleGuideOf };
