'use strict';
// "Create quote card" (right click on selected text): the passage in an image, square or vertical, with the title and the address of its page,
// to copy or save. On the site's color, on the new tab's background or plain, in the font of the page (main/features/page-font.js). Chromium breaks the lines, in any alphabet, in a hidden box (#quote-lay); a canvas draws them, and what it shows
// is the image itself. The text only ever becomes text, and nothing leaves the computer. Copied and saved by main/features/screenshot.js.

const QUOTE = { width: 1080, heights: { square: 1080, tall: 1920 }, max: 400, cut: 20000, wait: 1500, sizes: { plain: [16, 124], wall: [13, 108] }, face: '"Inter Variable", system-ui, sans-serif',
  tones: { light: ['#ffffff', '#1d1d1f'], dark: ['#161618', '#ffffff'] } }; // cut: where main/features/context-menu.js cuts the text; wait: ms for the page's font, and for a photo; sizes: of the letters, the least on the sheet of a photo holding as many lines as the others; tones: background and letters
const quoteCanvas = $('#quote-canvas'), quoteSheet = $('#quote-sheet');
const quote = { turn: 0, card: null, words: null, url: '', color: '', look: null, wall: null, faces: [], busy: false }; // turn: changes when the window closes; look: { style, format, tone }; wall: the promise of the background, once it's chosen; faces: the page's web font
const graphemes = (text) => [...new Intl.Segmenter().segment(text)];

/** Invisible marks that would reorder the letters go away, runs of spaces become one, and paragraphs stay apart by one empty line. */
const quoteText = (raw) => raw.replace(/\r\n?/g, '\n').replace(/[[\u00ad\u202a-\u202e\u2066-\u2069\p{Cc}]--\s]/gv, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^[\s\u200b]+|(?<![\s\u200b])[\s\u200b]+$/g, ''); // (?<!): a page's thousands of invisible letters would hold Kona otherwise

/** The title of a page; '' when it has none and Chromium gives its address instead. */
function quoteTitle({ title, url }) {
  const bare = (s) => { try { s = decodeURI(s); } catch { /* a stray % */ } return s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, ''); };
  return [bare(url), hostOf(url)].includes(bare(title)) ? '' : quoteText(title).replace(/\n+/g, ' ');
}

const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u;
/** An invisible letter of the same direction as another. */
const markOf = (letter) => (!letter ? '' : !RIGHT_TO_LEFT.test(letter) ? '\u200e' : /\p{Script=Hebrew}/u.test(letter) ? '\u200f' : '\u061c');

/** The lines Chromium made of an element's text: [{ text, drawn, x, top, width, rtl }]. drawn: with marks for the letters before and after it
    in its paragraph, that the punctuation at its ends takes its side from. */
function linesOf(el) {
  const node = el.firstChild, lines = [], range = document.createRange();
  if (!node) return lines;
  for (const { segment, index } of graphemes(node.data)) {
    range.setStart(node, index); range.setEnd(node, index + segment.length);
    const box = range.getClientRects()[0];
    if (!box || segment === '\n') continue;
    let line = lines.at(-1);
    if (!line || Math.abs(line.top - box.top) > 2) lines.push(line = { text: '', x: Infinity, right: 0, top: box.top, start: index });
    line.text += segment;
    if (segment.trim()) { line.x = Math.min(line.x, box.left); line.right = Math.max(line.right, box.right); }
  }
  const way = Object.assign(document.createElement('p'), { dir: 'auto' });
  return lines.filter((l) => l.text.trim()).map(({ text, x, right, top, start }) => {
    const { data } = node, from = data.lastIndexOf('\n', start - 1) + 1, end = start + text.length, to = data.indexOf('\n', start), paragraph = data.slice(from, to < 0 ? undefined : to);
    way.textContent = paragraph; // a line goes the way of its paragraph
    const [before, after] = RIGHT_TO_LEFT.test(paragraph) ? [data.slice(from, start).match(/\p{L}/gu)?.at(-1), paragraph.slice(end - from).match(/\p{L}/u)?.[0]] : [];
    text = text.trim();
    return { text, drawn: markOf(before) + text + markOf(after), x, top, width: right - x, rtl: way.matches(':dir(rtl)') };
  });
}

/** Japanese and Chinese share letters that each draws its own way: without this, one text would mix two fonts. */
const quoteLang = (text) => (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? 'ja' : '');

/** Where each line of a card goes: { size, lines: [{ text, drawn, x, y, width, rtl, font, stretch, spacing, lang, quote }], sheet: the box around them }, or null when it has too many lines.
    font: { family (as in CSS), weight, italic, stretch (a keyword) } of the passage. */
function layQuote({ text, title, host, font, style = 'neutral', format = 'square' }) {
  const box = document.createElement('div');
  box.id = 'quote-lay'; box.className = `${style} ${format}`; box.setAttribute('aria-hidden', 'true'); box.style.fontFamily = QUOTE.face;
  box.innerHTML = '<p class="ql-text"></p><div><p class="ql-title"></p><p class="ql-host"></p></div>';
  const q = box.firstChild, src = box.lastChild, [name, site] = src.children;
  if (font) Object.assign(q.style, { fontFamily: `${font.family}, ${QUOTE.face}`, fontWeight: font.weight, fontStyle: font.italic ? 'italic' : 'normal', fontStretch: font.stretch });
  q.lang = quoteLang(text); name.lang = quoteLang(title);
  q.textContent = text; name.textContent = title; site.textContent = host;
  document.body.append(box);
  try {
    const rows = (el) => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
    for (let all = graphemes(title.slice(0, 1000)).map((g) => g.segment); rows(name) > 2; all.pop()) name.textContent = `${all.join('').trimEnd()}…`;
    for (let all = graphemes(host).map((g) => g.segment); rows(site) > 1; all.shift()) site.textContent = `…${all.join('')}`; // its end tells whose it is
    const { maxHeight, paddingTop, paddingBottom, rowGap } = getComputedStyle(box), room = parseFloat(maxHeight) - parseFloat(paddingTop) - parseFloat(paddingBottom) - parseFloat(rowGap) - src.offsetHeight;
    const fits = (size) => { q.style.fontSize = `${size}px`; return q.offsetHeight <= room && q.scrollWidth <= q.clientWidth; };
    const largest = () => { let [lo, hi] = QUOTE.sizes[style === 'wall' ? 'wall' : 'plain']; if (!fits(lo)) return 0; while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (fits(mid)) lo = mid; else hi = mid - 1; } fits(lo); return lo; };
    let size = largest();
    if (!size) { q.classList.add('cut'); size = largest(); } // a word longer than a line, as an address
    if (!size) return null;
    box.style.top = `${Math.round((QUOTE.heights[format] - box.offsetHeight) / 2)}px`;
    const cx = document.createElement('canvas').getContext('2d');
    const part = (el) => {
      const { fontStyle, fontWeight, fontSize, fontFamily, letterSpacing } = getComputedStyle(el), face = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
      cx.font = face;
      const { fontBoundingBoxAscent: ascent } = cx.measureText('x');
      return linesOf(el).map(({ top, ...line }) => ({ ...line, y: top + ascent, font: face, spacing: letterSpacing === 'normal' ? '0px' : letterSpacing, lang: el.lang, stretch: (el === q && font?.stretch) || 'normal', quote: el === q }));
    };
    const { x, y, width, height } = box.getBoundingClientRect();
    return { size, lines: [q, name, site].flatMap(part), sheet: { x, y, width, height } };
  } finally { box.remove(); }
}

/** Letters that read well on a color: soft black or white when it's enough, pure black on a mid tone. */
function inkOn(back) {
  const { light: [white, soft] } = QUOTE.tones;
  const on = (ink) => ratioOf(luminance(ink), luminance(back)), best = (dark) => (on(dark) > on(white) ? dark : white);
  return on(best(soft)) >= 4.6 ? best(soft) : best('#000000');
}

/** The current background of the new tab: { image, color, tone }. Away from the network, a photo gives its place to the Aurora, as there. */
async function quoteWall() {
  const { src, color, tone } = wallpaperStyle();
  const load = (address) => new Promise((done, fail) => { const image = new Image(); Object.assign(image, { crossOrigin: 'anonymous', onload: () => done(image), onerror: fail, src: address }); }); // not decode(): it waits for a window that is being drawn
  if (color) return { color, tone };
  const image = await inTime(QUOTE.wait, load(src)).catch(() => null);
  if (image) return { image, tone };
  return { image: await load(wallpaperFile(WALLPAPERS[0])).catch(() => null), color: WALLPAPERS[0].base[isDark ? 0 : 1], tone: isDark ? 'dark' : 'light' };
}
const inTime = (ms, task) => Promise.race([task, new Promise((_, late) => { setTimeout(late, ms, new Error('late')); })]);

// The widths of letters a canvas takes: by name, never in %
// shortcut: a width between two names is drawn as the nearest, until canvas takes a %
const WIDTHS = { 'ultra-condensed': 50, 'extra-condensed': 62.5, condensed: 75, 'semi-condensed': 87.5, normal: 100, 'semi-expanded': 112.5, expanded: 125, 'extra-expanded': 150, 'ultra-expanded': 200 };
const widthName = (stretch = 100) => Object.keys(WIDTHS).reduce((best, name) => (Math.abs(WIDTHS[name] - stretch) < Math.abs(WIDTHS[best] - stretch) ? name : best), 'normal');

/** The font of the passage in its page, ready to draw with, or null: the letters are Kona's then. */
async function quoteFont(read) {
  const got = await read();
  if (!got?.family) return null;
  const loaded = await Promise.allSettled((got.files || []).map(({ data, ...descriptors }) => new FontFace('Kona quote', data, descriptors).load()));
  const faces = loaded.filter((l) => l.value).map((l) => l.value);
  return { faces, family: faces.length ? '"Kona quote"' : `"${got.family.replace(/["\\]/g, '\\$&')}"`, weight: got.weight, italic: got.italic, stretch: widthName(got.stretch) };
}

/** The photo fills the card; the letters go on a sheet of blurred photo under a veil. 62% of it keeps them above 4.8:1 on any photo, even a white one under the dark veil.
    Answers the color of the letters. */
function drawWall(cx, { image, color, tone }, sheet) {
  const { width: W, height: H } = quoteCanvas, { x, y, width, height } = sheet, veil = tone === 'dark' ? '#1c1c1e' : '#ffffff';
  const photo = () => {
    if (!image) { cx.fillStyle = color; cx.fillRect(0, 0, W, H); return; }
    const scale = Math.max(W / image.naturalWidth, H / image.naturalHeight), w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    cx.drawImage(image, (W - w) / 2, (H - h) / 2, w, h);
  };
  photo();
  cx.beginPath(); cx.roundRect(x, y, width, height, 44);
  cx.save();
  Object.assign(cx, { fillStyle: veil, shadowColor: '#0003', shadowBlur: 80, shadowOffsetY: 30 }); cx.fill();
  cx.restore();
  cx.save();
  cx.clip();
  cx.filter = 'blur(36px) saturate(1.5)'; photo(); cx.filter = 'none';
  cx.globalAlpha = 0.62; cx.fillStyle = veil; cx.fillRect(x, y, width, height);
  cx.restore();
  return QUOTE.tones[tone][1];
}

/** Draws the card in the style and the format chosen; until it's ready, the one before stays, with its buttons. */
async function drawQuote() {
  const { look, turn } = quote, { style, format } = look, wall = style === 'wall' ? await (quote.wall ??= quoteWall()) : null;
  if (look !== quote.look || turn !== quote.turn) return;
  const card = quote.card = layQuote({ ...quote.words, style, format }), cx = quoteCanvas.getContext('2d');
  quoteCanvas.width = QUOTE.width; quoteCanvas.height = QUOTE.heights[format];
  let ink;
  if (wall) ink = drawWall(cx, wall, card.sheet);
  else {
    const [back, own] = style === 'site' ? [quote.color, inkOn(quote.color)] : QUOTE.tones[look.tone];
    cx.fillStyle = back; cx.fillRect(0, 0, quoteCanvas.width, quoteCanvas.height);
    ink = own;
  }
  cx.fillStyle = ink; cx.textAlign = 'left';
  for (const { drawn, x, y, rtl, font, stretch, spacing, lang } of card.lines) {
    Object.assign(cx, { lang, font, fontStretch: stretch, letterSpacing: spacing, direction: rtl ? 'rtl' : 'ltr' }); // in this order: a new lang or font puts the width back to normal
    cx.fillText(drawn, x, y);
  }
  for (const key of ['style', 'format', 'tone']) for (const b of $(`#quote-${key}`).children) b.setAttribute('aria-pressed', String(b.classList.toggle('on', b.dataset[key] === look[key])));
  $('#quote-tone').hidden = style !== 'neutral';
}

/** page: { title, url, cut: the passage didn't come whole, color: the one the bar takes from the site, font: reads the font of the passage }. */
async function openQuote(text, page) {
  const turn = ++quote.turn, tab = active(), title = quoteTitle(page), host = hostOf(page.url), long = page.cut || graphemes(text).length > QUOTE.max;
  const [font] = await Promise.all([
    long || !page.font ? null : inTime(QUOTE.wait, quoteFont(page.font)).catch(() => null),
    ...[400, 500, 650].map((weight) => document.fonts.load(`${weight} 30px ${QUOTE.face}`, text + title + host + '…').catch(() => {})), // only the alphabets in it
  ]);
  if (turn !== quote.turn || tab !== active()) return; // the person went to another tab
  dropFaces();
  for (const face of font?.faces || []) { document.fonts.add(face); quote.faces.push(face); }
  const words = { text, title, host, font }, fits = !long && ['neutral', 'wall'].every((style) => layQuote({ ...words, style })); // in the square ones it fits in all
  Object.assign(quote, { card: null, words, url: page.url, busy: false, color: page.color || QUOTE.tones.light[0], look: { ...settings.quoteCard, tone: isDark ? 'dark' : 'light' }, wall: null });
  for (const e of [quoteCanvas, $('#quote-style'), $('#quote-foot')]) e.hidden = !fits;
  $('#quote-long').hidden = fits;
  $('#quote-long').textContent = long ? tl('This passage is too long for a card. Select a shorter one, with up to 400 characters.') : tl('This passage has too many lines for a card. Select a shorter one.');
  if (fits) {
    quoteCanvas.setAttribute('aria-label', tl('Quote card: {text}', { text }));
    quoteSheet.removeAttribute('aria-describedby');
    await drawQuote();
    if (turn !== quote.turn) return;
    if (tab !== active()) { forgetQuote(); return; }
  } else quoteSheet.setAttribute('aria-describedby', 'quote-long');
  openSheet('#quote-sheet');
}
/** Another style, format or tone. The first two are there the next time; a private window leaves no trace of them. */
function changeQuote(part) {
  if (!quote.card) return;
  quote.look = { ...quote.look, ...part };
  const { style, format } = quote.look;
  if (!part.tone && !library.isPrivate()) { settings.quoteCard = { style, format }; saveSettings(); }
  drawQuote();
}
function dropFaces() { for (const face of quote.faces.splice(0)) document.fonts.delete(face); }
/** Nothing of the page stays behind. */
function forgetQuote() {
  quote.turn++;
  Object.assign(quote, { card: null, words: null, url: '', wall: null });
  dropFaces();
  quoteCanvas.width = 0; quoteCanvas.removeAttribute('aria-label');
}
function closeQuote() {
  if (!quoteSheet.classList.contains('show')) return;
  forgetQuote();
  closeSheet('#quote-sheet');
  active()?.wv?.focus();
}
/** send: hands the PNG over; true when it's done, that closes the window. */
async function takeQuote(send, tell) {
  if (quote.busy || !quote.card) return;
  const { turn } = quote;
  quote.busy = true;
  const done = await new Promise((ok) => { quoteCanvas.toBlob(ok, 'image/png'); }).then((blob) => blob.arrayBuffer()).then((png) => send(new Uint8Array(png))).catch(() => false);
  await shot.released; // Enter held down would go on in the page
  if (turn === quote.turn) {
    quote.busy = false;
    if (done) closeQuote();
  }
  tell(done);
}

$('#quote-copy').addEventListener('click', () => takeQuote((png) => api.quoteCopy(png), (done) => {
  sfx.play(done ? 'select' : 'close');
  toast(tl(done ? 'Image copied' : 'Couldn’t copy this image'));
}));
$('#quote-save').addEventListener('click', () => { const { url } = quote; takeQuote((png) => api.quoteSave(png, url), tellSaved); });
for (const id of ['style', 'format', 'tone']) $(`#quote-${id}`).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) changeQuote({ ...b.dataset }); });
$('#quote-close').addEventListener('click', async () => { await shot.released; closeQuote(); });
const onTop = () => quoteSheet.classList.contains('show') && sheets().length === 1; // else the keys are for the window over it
$('#scrim').addEventListener('click', () => { if (onTop()) closeQuote(); });
document.addEventListener('keydown', (e) => {
  if (!onTop()) return;
  if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeQuote(); }
  else if (e.key === 'Enter') { if (e.repeat) e.preventDefault(); else watchRelease(); } // held down since the menu, it would press "Copy"
}, true);
hydrateIcons(quoteSheet);
