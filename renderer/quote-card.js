'use strict';
// "Create quote card" (right click on selected text): the passage in a 1080 × 1080 image, with the title and the address of its page,
// to copy or save. Chromium breaks the lines, in any alphabet, in a hidden box (#quote-lay); a canvas draws them, and what it shows
// is the image itself. The text only ever becomes text, and nothing leaves the computer. Copied and saved by main/features/screenshot.js.

const QUOTE = { side: 1080, max: 400, cut: 20000, gap: 52, sizes: [16, 124], face: '"Inter Variable", system-ui, sans-serif',
  tones: { light: ['#ffffff', '#1d1d1f'], dark: ['#161618', '#ffffff'] } }; // cut: where main/features/context-menu.js cuts the text; tones: background and letters
const quoteCanvas = $('#quote-canvas'), quoteSheet = $('#quote-sheet');
const quote = { turn: 0, card: null, url: '', busy: false }; // turn: changes when the window closes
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

/** Where each line of a card goes: { size, lines: [{ text, drawn, x, y, width, rtl, font, spacing, lang, quote }] }, or null when it has too many lines. */
function layQuote({ text, title, host }) {
  const box = document.createElement('div');
  box.id = 'quote-lay'; box.setAttribute('aria-hidden', 'true'); box.style.fontFamily = QUOTE.face;
  box.innerHTML = '<p class="ql-text"></p><div><p class="ql-title"></p><p class="ql-host"></p></div>';
  const q = box.firstChild, src = box.lastChild, [name, site] = src.children;
  q.lang = quoteLang(text); name.lang = quoteLang(title);
  q.textContent = text; name.textContent = title; site.textContent = host;
  document.body.append(box);
  try {
    const rows = (el) => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
    for (let all = graphemes(title.slice(0, 1000)).map((g) => g.segment); rows(name) > 2; all.pop()) name.textContent = `${all.join('').trimEnd()}…`;
    for (let all = graphemes(host).map((g) => g.segment); rows(site) > 1; all.shift()) site.textContent = `…${all.join('')}`; // its end tells whose it is
    const room = box.clientHeight - 2 * parseFloat(getComputedStyle(box).paddingTop) - QUOTE.gap - src.offsetHeight;
    const fits = (size) => { q.style.fontSize = `${size}px`; return q.offsetHeight <= room && q.scrollWidth <= q.clientWidth; };
    const largest = () => { let [lo, hi] = QUOTE.sizes; if (!fits(lo)) return 0; while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (fits(mid)) lo = mid; else hi = mid - 1; } fits(lo); return lo; };
    let size = largest();
    if (!size) { q.classList.add('cut'); size = largest(); } // a word longer than a line, as an address
    if (!size) return null;
    const cx = document.createElement('canvas').getContext('2d');
    const part = (el) => {
      const { fontWeight, fontSize, fontFamily, letterSpacing } = getComputedStyle(el), font = `${fontWeight} ${fontSize} ${fontFamily}`;
      cx.font = font;
      const { fontBoundingBoxAscent: ascent } = cx.measureText('x');
      return linesOf(el).map(({ top, ...line }) => ({ ...line, y: top + ascent, font, spacing: letterSpacing === 'normal' ? '0px' : letterSpacing, lang: el.lang, quote: el === q }));
    };
    return { size, lines: [q, name, site].flatMap(part) };
  } finally { box.remove(); }
}

function drawQuote(tone) {
  const [back, ink] = QUOTE.tones[tone], cx = quoteCanvas.getContext('2d');
  cx.fillStyle = back; cx.fillRect(0, 0, QUOTE.side, QUOTE.side);
  cx.fillStyle = ink; cx.textAlign = 'left';
  for (const { drawn, x, y, rtl, font, spacing, lang } of quote.card.lines) {
    Object.assign(cx, { font, letterSpacing: spacing, direction: rtl ? 'rtl' : 'ltr', lang });
    cx.fillText(drawn, x, y);
  }
  for (const b of $('#quote-tone').children) b.setAttribute('aria-pressed', String(b.classList.toggle('on', b.dataset.tone === tone)));
}

/** page: { title, url, cut: the passage didn't come whole }. */
async function openQuote(text, page) {
  const turn = ++quote.turn, title = quoteTitle(page), host = hostOf(page.url);
  await Promise.allSettled([400, 500, 650].map((weight) => document.fonts.load(`${weight} 30px ${QUOTE.face}`, text + title + host + '…'))); // only the alphabets in it
  if (turn !== quote.turn) return;
  const long = page.cut || graphemes(text).length > QUOTE.max, card = long ? null : layQuote({ text, title, host });
  Object.assign(quote, { card, url: page.url, busy: false });
  quoteCanvas.hidden = $('#quote-foot').hidden = !card;
  $('#quote-long').hidden = !!card;
  $('#quote-long').textContent = long ? tl('This passage is too long for a card. Select a shorter one, with up to 400 characters.') : tl('This passage has too many lines for a card. Select a shorter one.');
  if (card) {
    quoteCanvas.width = quoteCanvas.height = QUOTE.side;
    quoteCanvas.setAttribute('aria-label', tl('Quote card: {text}', { text }));
    quoteSheet.removeAttribute('aria-describedby');
    drawQuote(isDark ? 'dark' : 'light');
  } else quoteSheet.setAttribute('aria-describedby', 'quote-long');
  openSheet('#quote-sheet');
}
/** Nothing of the page stays behind. */
function closeQuote() {
  if (!quoteSheet.classList.contains('show')) return;
  quote.turn++;
  Object.assign(quote, { card: null, url: '' });
  closeSheet('#quote-sheet');
  quoteCanvas.width = 0; quoteCanvas.removeAttribute('aria-label');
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
$('#quote-tone').addEventListener('click', (e) => { const b = e.target.closest('[data-tone]'); if (b && quote.card) drawQuote(b.dataset.tone); });
$('#quote-close').addEventListener('click', async () => { await shot.released; closeQuote(); });
const onTop = () => quoteSheet.classList.contains('show') && sheets().length === 1; // else the keys are for the window over it
$('#scrim').addEventListener('click', () => { if (onTop()) closeQuote(); });
document.addEventListener('keydown', (e) => {
  if (!onTop()) return;
  if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeQuote(); }
  else if (e.key === 'Enter') { if (e.repeat) e.preventDefault(); else watchRelease(); } // held down since the menu, it would press "Copy"
}, true);
hydrateIcons(quoteSheet);
