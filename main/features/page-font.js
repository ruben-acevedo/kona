// The font of a quote card (renderer/quote-card.js): the one that draws the selected text, and the files of a web font. They come from the
// browser's cache, never from the network: nothing tells the site that a card is being made. A file that isn't there is left out.
const { net } = require('electron');
const { askPage, startFonts, drawnBy, unquoted } = require('./font-info');

const MOST = 30e6; // bytes of all the files: a whole Chinese font has about 10 MB

/** Whether a font file is for some letter of a text, by its unicode-range ("U+0-FF, U+4??"). */
const covers = (range, text) => range.split(',').some((part) => {
  const [from, to = from] = part.trim().replace(/^U\+/i, '').split('-');
  const low = parseInt(from.replaceAll('?', '0'), 16), high = parseInt(to.replaceAll('?', 'F'), 16);
  return [...text].some((c) => c.codePointAt(0) >= low && c.codePointAt(0) <= high);
});

/** A file the page has loaded, or null. origin: some servers answer each site apart, and the cache keeps them so. */
async function cached(session, url, origin) {
  if (url.startsWith('data:')) return Buffer.from(await (await fetch(url)).arrayBuffer());
  if (!/^https?:/.test(url)) return null;
  return new Promise((done) => {
    const request = net.request({ url, session, cache: 'only-if-cached', credentials: 'omit' });
    if (/^https?:/.test(origin)) request.setHeader('Origin', origin);
    request.on('error', () => done(null));
    request.on('response', (response) => {
      const parts = [];
      let size = 0;
      response.on('data', (part) => { parts.push(part); if ((size += part.length) > MOST) { request.abort(); done(null); } });
      response.on('error', () => done(null));
      response.on('end', () => done(response.statusCode === 200 ? Buffer.concat(parts) : null));
    });
    request.end();
  });
}

// The longest text of the selection: the clicked one may be a word in bold. Inside a component, whose selection isn't told here, the clicked one.
const LONGEST = String.raw`function () {
  const s = getSelection(), range = s.rangeCount ? s.getRangeAt(0) : null, texts = range && document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  let best = this, most = 0;
  for (let n = texts && (texts.currentNode.nodeType === 3 ? texts.currentNode : texts.nextNode()); n; n = texts.nextNode()) {
    if (!range.intersectsNode(n)) { if (most) break; continue; }
    const part = n.data.slice(n === range.startContainer ? range.startOffset : 0, n === range.endContainer ? range.endOffset : n.length).trim(), el = n.parentElement;
    if (part.length > most && (!el || (el.checkVisibility({ visibilityProperty: true }) && getComputedStyle(el).userSelect !== 'none'))) { best = n; most = part.length; }
  }
  return best;
}`;
const readFont = async (send, objectId) => {
  const { result } = await send('Runtime.callFunctionOn', { objectId, functionDeclaration: LONGEST });
  await startFonts(send);
  return drawnBy(send, result.objectId || objectId);
};

/** { family, weight, italic, stretch (%), files: [{ data, weight, style, stretch, unicodeRange }] } of the drawn font of most of the selected text, in the frame
    clicked at a point of the page (CSS pixels), or null. files: only those with letters of `text`; none for a font of the computer. */
async function pageFont(wc, clicked, x, y, text) {
  const loaded = new Map(), origin = clicked?.origin;
  const hear = (_e, method, params) => { const f = method === 'CSS.fontsUpdated' && params.font; if (f) loaded.set([f.fontFamily, f.src, f.fontWeight, f.fontStyle, f.fontStretch, f.unicodeRange].join('|'), f); };
  wc.debugger.on('message', hear); // Chromium tells every web font of the page as the reading starts
  let got;
  try { got = await askPage(wc, clicked, x, y, readFont); } finally { wc.debugger.off('message', hear); }
  if (!got) return null;
  const nameOf = (f) => unquoted(f.fontFamily).toLowerCase(), all = got.web ? [...loaded.values()] : [];
  const drawing = new Set(all.filter((f) => f.platformFontFamily === got.drawn).map(nameOf)), family = got.style.asked.map((f) => f.toLowerCase()).find((f) => drawing.has(f));
  const files = [];
  let size = 0;
  for (const f of all.filter((one) => nameOf(one) === family && covers(one.unicodeRange, text))) {
    const data = await cached(wc.session, f.src, origin).catch(() => null);
    if (!data?.length) continue;
    if ((size += data.length) > MOST) break;
    files.push({ data, weight: f.fontWeight, style: f.fontStyle, stretch: f.fontStretch, unicodeRange: f.unicodeRange });
  }
  return { family: got.drawn, weight: got.style.weight, italic: got.style.italic, stretch: got.style.stretch, files };
}

module.exports = { pageFont, covers };
