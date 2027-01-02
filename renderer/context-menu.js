'use strict';
// Context menu (right click) in Kona's style, with Chrome's items. Serves the pages
// ("ctx:page" notice from the main process, with what's under the mouse) and the UI itself:
// address bar, tabs, new tab favorites and text fields. Keyboard: ↑/↓, Enter, Esc.

const ctx = { items: [], sel: -1, open: false, restore: null, select: null };
const menuEl = $('#ctx-menu');

/* ───────────── Info card ─────────────
   Opens next to the menu of a page, which never moves for it, and closes together with it.
   Its definition page (like Kindle's dictionary) comes on its own, on a right click on 1 to 3 selected words (never on
   a plain selection): their meaning (Wiktionary) or, for a name, the Wikipedia summary. Nothing shows when nothing is
   found; off with the address bar's answers (and in private windows).
   The others come when asked for: the font ("Identify font"), the image ("Image info") and the color ("Identify color"). With more than one there
   are tabs, and ←/→ switch. Tab goes from the menu into the card and around. A color chosen with the loupe
   (loupe.js) shows in the card alone, next to its point: the menu was about another one. */
const PAGES = { def: 'Definition', font: 'Font', image: 'Image', color: 'Color' };
const dictEl = document.createElement('div');
dictEl.id = 'ctx-dict';
dictEl.innerHTML = `<div class="cd-view">${Object.keys(PAGES).map((p) => `<div class="cd-page" id="cd-${p}" role="tabpanel" aria-labelledby="cd-tab-${p}"></div>`).join('')}</div>
  <div class="cd-tabs" role="tablist">${Object.keys(PAGES).map((p) => `<button class="cd-tab" id="cd-tab-${p}" role="tab" aria-controls="cd-${p}" tabindex="-1"></button>`).join('')}</div>`;
// what screen readers hear of the card: they say nothing of a region that was hidden until it had its text, as the card is
const dictSay = document.createElement('div');
dictSay.className = 'sr-only'; dictSay.setAttribute('aria-live', 'polite');
document.body.append(dictEl, dictSay);
const byPage = (prefix) => Object.fromEntries(Object.keys(PAGES).map((p) => [p, $(prefix + p)]));
const pageEls = byPage('#cd-'), tabEls = byPage('#cd-tab-'), viewEl = $('.cd-view', dictEl), tabsEl = $('.cd-tabs', dictEl);
// turn: changes when the menu closes, so late answers are dropped. page: the one chosen. side: where the card is.
// pages: those that apply to the click, in the tabs' order. read(what): asks for the font, the image, the color or the loupe's still picture, or saves the image it read; aiming: the turn that waits for that picture; asked: the
// questions already made, once per menu. view: where the page is in the window; click: the point clicked, or chosen with the loupe
const dict = { cache: new Map(), turn: 0, page: 'def', pages: [], side: '', read: null, aiming: null, asked: {}, view: null, click: null };
const lookable = (q) => q.length >= 2 && q.length <= 40 && q.split(' ').length <= 3 && /^\p{L}[\p{L}\p{M}'’\- ]*$/u.test(q);
/** The meaning; a name ("Mauna Kea": capitalised or a phrase) shows its Wikipedia summary when there is one. */
function dictLookup(q, pageLang) {
  const k = `${pageLang}|${q.toLowerCase()}`;
  if (!dict.cache.has(k)) {
    const nameLike = /^\p{Lu}/u.test(q) || q.includes(' ');
    const find = (async () => {
      const [d, w] = await Promise.all([api?.smartDefine?.(q, wikiLang(), pageLang).catch(() => null), nameLike ? api?.smartWiki?.(q, wikiLang(), pageLang).catch(() => null) : null]);
      // a proper noun reads better as its encyclopedia entry, with its picture
      if (w && (!d || /proper noun|nome próprio|nombre propio/i.test(d.pos || ''))) return { kind: 'wiki', ...w };
      return d ? { kind: 'define', ...d } : null;
    })();
    find.then((c) => { if (!c) dict.cache.delete(k); }); // nothing (or offline): asked again next time
    dict.cache.set(k, find);
  }
  return dict.cache.get(k);
}
function dictHtml(c) {
  if (c.kind === 'define') {
    return `<div class="cd-head"><span class="cd-word">${escapeHtml(c.word)}</span>${c.pos ? `<span class="cd-pos">${escapeHtml(c.pos)}</span>` : ''}</div>
      <ol class="cd-defs">${c.defs.slice(0, 2).map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ol>
      <div class="cd-foot"><span>${/^https:\/\/pt\.wiktionary/.test(c.url) ? 'Wikcionário' : /^https:\/\/es\.wiktionary/.test(c.url) ? 'Wikcionario' : 'Wiktionary'}</span><button class="cd-more" data-url="${escapeHtml(c.url)}">${escapeHtml(tl('More definitions'))}</button></div>`;
  }
  return `<div class="cd-wiki">${c.thumb ? `<img class="cd-pic" src="${escapeHtml(c.thumb)}" alt="" />` : ''}
      <div><div class="cd-word">${escapeHtml(c.title)}</div>${c.description ? `<div class="cd-pos">${escapeHtml(c.description)}</div>` : ''}</div></div>
    <p class="cd-extract">${escapeHtml(c.extract || '')}</p>
    <div class="cd-foot"><span>Wikipedia</span><button class="cd-more" data-url="${escapeHtml(c.url)}">${escapeHtml(tl('Open article'))}</button></div>`;
}
/** An empty card, for the menu that just opened or a point chosen with the loupe. */
function newCard(pages, read, view, click) {
  hideDict();
  Object.assign(dict, { page: 'def', pages, side: '', read, asked: {}, view, click });
  for (const p in PAGES) { pageEls[p].innerHTML = ''; tabEls[p].textContent = tl(PAGES[p]); }
}
async function showDict(q, pageLang = '') {
  const turn = dict.turn;
  const c = await dictLookup(q, pageLang);
  if (turn !== dict.turn || !c) return;
  pageEls.def.innerHTML = dictHtml(c);
  dict.pages = ['def', ...dict.pages];
  drawCard();
}
/** Draws the chosen page, with the tabs when it isn't the only one. stay: the card keeps its side even if the page is too tall for it. */
function drawCard(stay = false) {
  for (const p in tabEls) { tabEls[p].setAttribute('aria-selected', String(p === dict.page)); tabEls[p].tabIndex = p === dict.page ? 0 : -1; }
  const el = pageEls[dict.page];
  if (!el.firstChild) return; // still being read: until then the card stays as it is
  const open = dictEl.classList.contains('show');
  const turned = !open || !el.classList.contains('on'), at = dict.pages.indexOf(dict.page);
  tabsEl.hidden = dict.pages.length < 2;
  for (const p in pageEls) {
    const i = dict.pages.indexOf(p);
    tabEls[p].hidden = i < 0;
    pageEls[p].classList.toggle('on', p === dict.page);
    pageEls[p].classList.toggle('before', i < at);
  }
  if (viewEl.contains(document.activeElement) && !el.contains(document.activeElement)) tabEls[dict.page].focus({ focusVisible: true }); // its button leaves with the page
  if (!placeCard(stay)) return;
  if (!open) { void dictEl.offsetHeight; dictEl.classList.add('show'); } // laid out first: it opens at its size, with nothing sliding
  if (turned) dictSay.textContent = [tabsEl.hidden ? '' : `${tl('{tab} tab', { tab: tabEls[dict.page].textContent })}.`, el.innerText].join(' ').trim();
}
/** Above the clicked line (never over the word) and the menu, else below the menu. Where it fits in neither, it stays
    away (false), or opens beside the menu when the person asked for it. There's room for the tallest page read so far, so switching moves nothing. */
function placeCard(stay) {
  const alone = !menuEl.classList.contains('show'), { x, y } = dict.click;
  const [top, bottom, start, end] = alone ? [y, y + 12, x, x + 6]
    : [menuEl.offsetTop, menuEl.offsetTop + menuEl.offsetHeight, menuEl.offsetLeft, menuEl.offsetLeft + menuEl.offsetWidth]; // not the rectangle: the menu may still be growing
  const w = Math.max(end - start, 300);
  const height = (el) => el.getBoundingClientRect().height;
  let rest, tall; // the card's height without the page, and with the tallest one
  const measure = (width) => { dictEl.style.width = `${width}px`; rest = height(dictEl) - height(viewEl); tall = rest + Math.max(...Object.values(pageEls).map(height)); };
  dictEl.style.removeProperty('--room');
  measure(w);
  const up = Math.min(top, y - 18) - 6, down = bottom + 6;
  const room = { above: up - 8, below: innerHeight - 8 - down, beside: innerHeight - 16 };
  if (!stay || !dict.side) dict.side = [dict.side, 'above', 'below'].find((s) => s && room[s] >= tall) || (dict.page === 'def' ? '' : 'beside');
  if (!dict.side) return false;
  let left = Math.max(8, Math.min(start, innerWidth - w - 8)), from = down, upward = dict.side === 'above';
  if (dict.side === 'beside') {
    // the roomier side, narrower if it must: over the menu it would hide the items
    const right = innerWidth - end - 14, space = Math.max(right, start - 14), bw = Math.min(w, Math.max(space, 190));
    measure(bw);
    left = Math.max(8, Math.min(right >= Math.min(w, space) ? end + 6 : start - bw - 6, innerWidth - bw - 8));
    upward = top + tall > innerHeight - 8; from = top;
  }
  const max = Math.max(0, room[dict.side] - rest);
  dictEl.style.setProperty('--room', `${max}px`);
  viewEl.style.height = `${Math.min(height(pageEls[dict.page]), max)}px`;
  // held by the edge next to the menu: the height changes on the other one
  Object.assign(dictEl.style, { left: `${left}px`, top: upward ? 'auto' : `${from}px`, bottom: upward ? `${dict.side === 'above' ? innerHeight - up : 8}px` : 'auto' });
  return true;
}
/* The font page: the font drawn at the click, read only when "Identify font" is chosen (main/features/font-info.js).
   The weight names are the fonts' own, in English in every language. The name is copied with a click, and all of it as
   CSS. "Google Fonts" is there only for a font in the list Kona comes with: nothing is asked of Google before the click. */
const WEIGHTS = { 100: 'Thin', 200: 'Extra Light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra Bold', 900: 'Black' };
const weightName = (w) => `${WEIGHTS[w] || ''} ${w}`.trim();
const whyUrl = (section) => `${REPO_URL}/blob/main/docs/FONTS.md#${section}`;
const failHtml = (text, section) => `<div class="cf-none"><span class="cf-fail">${escapeHtml(text)}</span><button class="cd-more" data-url="${whyUrl(section)}">${escapeHtml(tl('See why'))}</button></div>`;
function fontHtml(f) {
  if (!f) return failHtml(tl('Couldn’t identify this font'), 'why-it-can-fail');
  const size = +f.size.toFixed(1), copyName = escapeHtml(tl('Copy {value}', { value: f.name }));
  const css = `font-family: ${cssString(f.name)};\nfont-weight: ${f.weight};\nfont-size: ${size}px;`;
  const cols = [[tl('Font'), `<button class="cf-name" data-copy="${escapeHtml(f.name)}" aria-label="${copyName}">${escapeHtml(f.name)}</button>`],
    [tl('Weight'), escapeHtml(weightName(f.weight))], [tl('Size'), `${size} px`]];
  return `<dl class="cf-cols">${cols.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="cd-foot"><button class="cd-more" data-copy="${escapeHtml(css)}">${escapeHtml(tl('Copy as CSS'))}</button>${f.google ? `<button class="cd-more" data-url="https://fonts.google.com/specimen/${encodeURIComponent(f.google).replace(/%20/g, '+')}">Google Fonts</button>` : ''}</div>`;
}
/* The image page (main/features/image-info.js): what the file is and how big it is on the page. What isn't known isn't there.
   It can be saved in the formats every program opens, once its file is whole; not in the one it already has. */
const SAVE_AS = { png: 'Save as PNG', jpg: 'Save as JPG' };
function imageHtml(m) {
  if (!m) return failHtml(tl('Couldn’t read this image'), 'why-the-image-can-fail');
  const size = (s) => s && `${s[0]} × ${s[1]} px`;
  const rows = [[tl('Real size'), size(m.real)], [tl('Size on page'), size(m.shown)], [tl('File size'), m.bytes && fmtBytes(m.bytes)], [tl('Format'), m.format]];
  return `<dl class="cf-cols ci-cols">${rows.filter(([, v]) => v).map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${m.bytes ? `<div class="cd-foot">${Object.entries(SAVE_AS).filter(([as]) => as.toUpperCase() !== m.format).map(([as, label]) => `<button class="cd-more" data-save="${as}">${escapeHtml(tl(label))}</button>`).join('')}</div>` : ''}`;
}
async function saveImage(as) {
  const saving = dict.read('saveImage', { as });
  closeMenu(true);
  sfx.play('select');
  tellSaved(await saving.catch(() => false));
}
/** saved: true, false (it failed) or null (given up). */
function tellSaved(saved) {
  if (saved === null) return;
  sfx.play(saved ? 'select' : 'close');
  toast(tl(saved ? 'Image saved' : 'Couldn’t save this image'));
}
/* The color page (main/features/color-info.js): what the clicked point shows on the screen, or the color of the selected
   text and its background, with their contrast. Each format is copied with a click. */
const copyHtml = (value, name = '') => `<button class="cc-copy" data-copy="${value}" aria-label="${escapeHtml(tl('Copy {value}', { value }))}">${name && `<span class="cc-name">${name}</span>`}<span class="cc-value">${value}</span></button>`;
const swatchHtml = (hex) => `<span class="cc-swatch" style="background:${hex}"></span>`;
/** A CSS color drawn over an opaque one, both ways of being see-through included: [r, g, b] (a canvas does the parsing). */
const colorOver = (() => {
  const cx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  return (color, opacity, back) => {
    for (const [fill, alpha] of [[`rgb(${back.join(' ')})`, 1], [color, opacity]]) { cx.globalAlpha = alpha; cx.fillStyle = fill; cx.fillRect(0, 0, 1, 1); }
    return [...cx.getImageData(0, 0, 1, 1).data.subarray(0, 3)];
  };
})();
function colorHtml(answer) {
  const rgb = Array.isArray(answer) ? answer : answer?.point;
  const aimHtml = `<button class="cc-aim" aria-label="${escapeHtml(tl('Choose another point'))}" title="${escapeHtml(tl('Choose another point'))}">${icon('loupe')}</button>`;
  const formats = ({ HEX, ...others }, before = '', after = '') => `<div class="cc-head">${before}${copyHtml(HEX)}${after}</div>${Object.entries(others).map(([name, value]) => copyHtml(value, name)).join('')}`;
  if (answer?.pixels) {
    const c = textContrast((back) => colorOver(answer.color, answer.opacity, back), answer.pixels, answer.large);
    const sides = [['text', tl('Text'), colorFormats(c.text)], ['back', tl('Background'), colorFormats(c.back)]];
    const better = c.try && answer.opacity === 1 && colorFormats(c.try).HEX; // a new color on faded text would be faded too
    return `<div class="cc-pair">${sides.map(([side, name, { HEX }], i) => `<button class="cc-side" data-side="${side}" aria-pressed="${!i}">${swatchHtml(HEX)}<span>${escapeHtml(name)}</span></button>`).join('')}${aimHtml}</div>
      ${sides.map(([side, , f], i) => `<div class="cc-formats" data-side="${side}"${i ? ' hidden' : ''}>${formats(f)}</div>`).join('')}
      <div class="cc-contrast"><span class="cc-name">${escapeHtml(tl('Contrast'))}</span> <b>${c.ratio}</b> <b>${escapeHtml(tl(c.level))}</b> ${c.varies ? `<span class="cc-note">${escapeHtml(tl('Background varies'))}</span>` : ''}</div>
      ${better ? `<div class="cc-try"><span class="cc-name">${escapeHtml(tl('Try'))}</span>${swatchHtml(better)}${copyHtml(better)}</div>` : ''}`;
  }
  if (!rgb) return failHtml(tl('Couldn’t read this page'), 'why-the-color-can-fail');
  const f = colorFormats(rgb);
  return `${formats(f, swatchHtml(f.HEX), aimHtml)}${answer.point ? `<div class="cc-contrast"><span class="cc-note">${escapeHtml(tl('Couldn’t measure the contrast of this text'))}</span></div>` : ''}`;
}
/** One of the two colors of a text: the formats shown are its own. */
function chooseSide(side) {
  sfx.play('select');
  for (const el of $$('[data-side]', pageEls.color)) {
    const on = el.dataset.side === side;
    if (el.matches('button')) el.setAttribute('aria-pressed', String(on)); else { el.hidden = !on; if (on) dictSay.textContent = el.innerText; }
  }
}
/** The loupe's picture, or the element a screenshot would take, is of a page that is no longer there: another tab, or another address in the same one, that gets the keyboard back. */
function leavePage(sameTab = false) { closeShot(sameTab); if (!loupeEl.hidden || dict.aiming === dict.turn) closeMenu(!sameTab); }
/** The loupe, over the page as it is now. The menu and the card wait out of sight; after a choice only the card comes back, at that point. */
async function aim() {
  if (dict.aiming === dict.turn) return;
  const { turn, read, view, click } = dict, from = document.activeElement;
  dict.aiming = turn;
  const still = await read('still').catch(() => null);
  if (turn !== dict.turn) return;
  dict.aiming = null;
  if (dict.page !== 'color') return; // another tab, chosen meanwhile
  if (!still) {
    sfx.play('close');
    toast(tl('Couldn’t read this page'), { label: tl('See why'), run: () => { closeMenu(true); sfx.play('select'); openInBackground(whyUrl('why-the-color-can-fail')); } });
    return;
  }
  sfx.play('open');
  menuEl.classList.add('away'); dictEl.classList.add('away');
  openLoupe(still, view, click, (rgb, point, byKey) => {
    if (!rgb) { menuEl.classList.remove('away'); dictEl.classList.remove('away'); from.focus({ focusVisible: true }); sfx.play('close'); return; }
    menuEl.classList.remove('show');
    newCard(['color'], read, view, point);
    pageEls.color.innerHTML = colorHtml(rgb);
    dict.page = 'color';
    drawCard();
    $('.cc-copy', pageEls.color).focus({ focusVisible: byKey });
    sfx.play('select');
  });
}
/** A page that is read only when chosen, in the menu or by its tab. */
const READ_HTML = { font: fontHtml, image: imageHtml, color: colorHtml };
function showRead(page) {
  dict.page = page;
  const turn = dict.turn;
  dict.asked[page] ??= dict.read(page).catch(() => null).then((answer) => {
    if (turn !== dict.turn) return;
    pageEls[page].innerHTML = READ_HTML[page](answer);
    drawCard(true);
  });
  drawCard(true);
}
/** A tab, by click or arrow. */
function chooseTab(page) {
  if (!page || page === dict.page) return;
  sfx.play('select');
  if (READ_HTML[page]) showRead(page);
  else { dict.page = page; drawCard(true); }
  if (dictEl.contains(document.activeElement)) tabEls[page].focus({ focusVisible: true });
}
/** Tab and Shift+Tab: around the menu and the card's buttons. */
function moveFocus(dir) {
  const stops = [...(menuEl.classList.contains('show') ? [menuEl] : []), ...$$('button', dictEl).filter((b) => b.tabIndex === 0 && b.checkVisibility({ checkVisibilityCSS: true }))];
  sfx.play('tick');
  stops[(stops.indexOf(document.activeElement) + dir + stops.length) % stops.length].focus({ focusVisible: true });
}
/** The keys that do the same in the menu and in the card. */
function cardKey(e) {
  const shown = dictEl.classList.contains('show'), plain = !e.altKey && !e.ctrlKey && !e.metaKey;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && plain && shown && !tabsEl.hidden) chooseTab(dict.pages[dict.pages.indexOf(dict.page) + (e.key === 'ArrowRight' ? 1 : -1)]);
  else if (e.key === 'Tab' && plain && shown) moveFocus(e.shiftKey ? -1 : 1);
  else if (e.key === 'Tab' && plain && dict.asked[dict.page]) return true; // the card is on its way
  else if (e.key === 'Escape' || e.key === 'Tab') closeMenu();
  else return false;
  return true;
}
function hideDict() {
  dict.turn++;
  dict.asked = {};
  closeLoupe();
  menuEl.classList.remove('away'); dictEl.classList.remove('show', 'away');
  dictSay.textContent = '';
}
dictEl.addEventListener('mouseover', (e) => { const b = e.target.closest('button'); if (b && !b.contains(e.relatedTarget)) sfx.play('tick'); });
dictEl.addEventListener('click', (e) => {
  for (const p in tabEls) if (e.target === tabEls[p]) { chooseTab(p); return; }
  const c = e.target.closest('[data-copy]');
  if (c) { sfx.play('select'); copyText(c.dataset.copy); return; }
  const s = e.target.closest('.cc-side');
  if (s) { chooseSide(s.dataset.side); return; }
  if (e.target.closest('.cc-aim')) { aim(); return; }
  const save = e.target.closest('[data-save]');
  if (save) { saveImage(save.dataset.save); return; }
  const b = e.target.closest('.cd-more');
  if (!b) return;
  closeMenu(true);
  sfx.play('select');
  openInBackground(b.dataset.url);
});
dictEl.addEventListener('contextmenu', (e) => e.preventDefault());
dictEl.addEventListener('keydown', (e) => { if ((e.key === 'Enter' && e.repeat) || cardKey(e)) { e.preventDefault(); e.stopPropagation(); } });
dictEl.addEventListener('mousedown', (e) => e.preventDefault()); // the menu keeps the keyboard

/* ───────────── The menu ───────────── */
/**
 * items: [{ label, run, key?, disabled?, checked?, bold?, keep? (the menu stays open) } | '-' (separador)].
 * restore: function called when closing without choosing (gives focus back to the page).
 */
/** Where the menu starts on one axis: at the click, else on the other side of it, else sliding just enough to fit. */
const fitMenu = (at, size, room) => (at + size + 8 <= room ? at : at - size >= 8 ? at - size : Math.max(8, room - size - 8));

function showMenu(items, x, y, restore = null, minWidth = 0) {
  // separators only between groups (no doubles, none at the ends)
  const list = items.filter((it, i, a) => it !== '-' || (i > 0 && a[i - 1] !== '-' && i < a.length - 1));
  if (!list.length) return;
  ctx.items = list;
  ctx.select = null;
  menuEl.style.minWidth = minWidth ? `${minWidth}px` : '';
  ctx.sel = -1;
  ctx.restore = restore;
  menuEl.innerHTML = list.map((it, i) => (it === '-'
    ? '<div class="ctx-sep" role="separator"></div>'
    : `<div class="ctx-item${it.disabled ? ' disabled' : ''}${it.bold ? ' bold' : ''}" ${it.checked === undefined ? 'role="menuitem"' : `role="${it.role || 'menuitemcheckbox'}" aria-checked="${!!it.checked}"`} id="ctx-i${i}" data-i="${i}"${it.disabled ? ' aria-disabled="true"' : ''}>
        <span class="ctx-check">${it.checked ? icon('check') : ''}</span>
        <span class="ctx-label">${escapeHtml(it.label)}</span>
        ${it.key ? `<span class="ctx-key">${escapeHtml(it.key)}</span>` : ''}
      </div>`)).join('');
  menuEl.classList.toggle('checks', list.some((it) => it.checked !== undefined));
  menuEl.style.left = '0px'; menuEl.style.top = '0px';
  menuEl.scrollTop = 0; // the element is reused: a tall menu doesn't open scrolled from last time
  menuEl.classList.add('show');
  ctx.open = true;
  // stays at the click; if it doesn't fit it opens to the other side, and if it fits on neither it slides just enough
  const w = menuEl.offsetWidth, h = menuEl.offsetHeight;
  const left = fitMenu(x, w, innerWidth), top = fitMenu(y, h, innerHeight);
  menuEl.style.left = `${left}px`; menuEl.style.top = `${top}px`;
  menuEl.style.transformOrigin = `${x - left}px ${y - top}px`;
  menuEl.focus({ preventScroll: true });
  sfx.play('open');
}

function closeMenu(chosen = false) {
  if (!ctx.open) return false;
  ctx.open = false;
  menuEl.classList.remove('show');
  hideDict();
  hideLoupeShield();
  const restore = ctx.restore;
  ctx.restore = null;
  if (!chosen) restore?.();
  return true;
}

function runItem(i) {
  const it = ctx.items[i];
  if (!it || it === '-' || it.disabled) return;
  if (!it.keep) closeMenu(true);
  sfx.play('select');
  Promise.resolve().then(() => it.run());
}

function moveSel(dir) {
  const n = ctx.items.length;
  for (let k = 1; k <= n; k++) {
    const i = (ctx.sel + dir * k + n * 2) % n;
    const it = ctx.items[i];
    if (it !== '-' && !it.disabled) { if (i !== ctx.sel) sfx.play('tick'); setSel(i); return; }
  }
}
function setSel(i) {
  ctx.sel = i;
  $$('.ctx-item', menuEl).forEach((el) => el.classList.toggle('sel', +el.dataset.i === i));
  // screen reader: the item chosen with the arrows is announced (focus stays on the menu)
  if (i >= 0) menuEl.setAttribute('aria-activedescendant', `ctx-i${i}`); else menuEl.removeAttribute('aria-activedescendant');
  menuEl.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }); // a menu taller than the window scrolls with the arrows
}

menuEl.addEventListener('mousemove', (e) => {
  const el = e.target.closest('.ctx-item');
  if (el && +el.dataset.i !== ctx.sel) { setSel(el.classList.contains('disabled') ? -1 : +el.dataset.i); if (!el.classList.contains('disabled')) sfx.play('tick'); }
});
menuEl.addEventListener('mouseleave', () => setSel(-1));
menuEl.addEventListener('click', (e) => { const el = e.target.closest('.ctx-item'); if (el) runItem(+el.dataset.i); });
menuEl.addEventListener('contextmenu', (e) => e.preventDefault());
menuEl.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') moveSel(1);
  else if (e.key === 'ArrowUp') moveSel(-1);
  else if (e.key === 'Home') { ctx.sel = -1; moveSel(1); }
  else if (e.key === 'End') { ctx.sel = 0; moveSel(-1); }
  else if (e.key === 'Enter' || e.key === ' ') { if (ctx.sel >= 0) runItem(ctx.sel); }
  else if (!cardKey(e)) return;
  e.preventDefault();
  e.stopPropagation();
});
/* <select>: its list opens as this glass menu, not the system's opaque one */
function openSelect(sel) {
  const r = sel.getBoundingClientRect();
  showMenu([...sel.options].map((o) => ({ label: o.text, checked: o.selected, role: 'menuitemradio', disabled: o.disabled, run: () => {
    sel.focus();
    if (o.selected) return;
    sel.value = o.value;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  } })), r.left, r.bottom + 4, () => sel.focus(), r.width);
  ctx.select = sel;
}
// registered before the close-on-click-outside below: a second press on the same select closes its list
document.addEventListener('mousedown', (e) => {
  const sel = e.button === 0 && e.target.closest('select');
  if (!sel || sel.disabled) return;
  e.preventDefault();
  if (ctx.open && ctx.select === sel) closeMenu(); else { closeMenu(); openSelect(sel); }
}, true);
document.addEventListener('keydown', (e) => {
  const sel = e.target.closest?.('select');
  if (!sel || !(e.key === 'Enter' || e.key === ' ' || e.key === 'F4' || (e.altKey && /^Arrow(Up|Down)$/.test(e.key)))) return;
  e.preventDefault();
  openSelect(sel);
}, true);
// Closes on a click outside (in the UI or a page), on scroll, resize or when the window loses focus
document.addEventListener('mousedown', (e) => { if (ctx.open && !e.target.closest('#ctx-menu, #ctx-dict, #loupe, #loupe-shield') && !(ctx.select && e.target.closest('select') === ctx.select)) closeMenu(); }, true);
document.addEventListener('wheel', (e) => { if (ctx.open && !e.target.closest('#ctx-menu, #ctx-dict, #loupe, #loupe-shield')) closeMenu(); }, { capture: true, passive: true });
addEventListener('resize', () => closeMenu());
api?.on('page:mousedown', () => closeMenu());
api?.on('ctx:scroll', () => closeMenu());
api?.on('win:state', ({ focused }) => { if (!focused) closeMenu(); });

/* ───────────── Helpers ───────────── */
const short = (s, n = 26) => { s = s.replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const copyText = (text) => { api?.clipboardWrite(text); toast(tl('Copied')); };
/** Live Text (main/features/live-text.js): copies the text inside the image, or lays it over the image to select. */
async function liveText(id, p, mode) {
  const t = tabOfWebContents(id);
  const r = await api?.liveText(id, p.x, p.y, mode, t?.tr?.lang || '');
  if (r?.ok) { sfx.play(mode === 'copy' ? 'select' : 'open'); if (mode === 'copy') toast(tl('Copied text from image')); return; }
  sfx.play('close');
  toast(r?.error === 'none' ? tl('No text found in this image')
    : r?.error === 'unavailable' ? tl('This computer can’t read text from images')
    : tl('Couldn’t read this image'));
}

/** Opens an address in a new tab, without leaving the current tab (as in Chrome). */
function openInBackground(url) {
  if (APP_MODE) { api?.apps.toBrowser(url); return active(); } // app window: goes to the browser
  const t = makeTab(url, { index: tabs.indexOf(active()) + 1 });
  ensureWebview(t);
  sfx.play('tabOpen');
  render();
  return t;
}
const tabOfWebContents = (id) => tabs.find((t) => { try { return t.wv?.getWebContentsId() === id; } catch { return false; } });

/* ───────────── Pages ───────────── */
api?.on('ctx:page', async ({ id, params: p }) => {
  const t = tabOfWebContents(id);
  if (!t?.wv) return;
  // a click on a highlighted passage (only asked of pages that have any)
  const web = /^https?:/i.test(t.url || ''), canNote = !library.isPrivate() && web;
  const noteId = canNote && notes.forUrl(t.url).length ? await api.notes.at(id, p.x, p.y) : null;
  const r = t.wv.getBoundingClientRect();
  const doPage = (act, data = {}) => () => api.ctxDo(id, act, { x: p.x, y: p.y, ...data });
  const sections = [], identifyColor = { label: tl('Identify color'), keep: true, run: () => showRead('color') };
  const selected = !p.isEditable && !!p.selectionText.trim();
  const ef = p.editFlags || {};

  // spell checker (Windows languages)
  if (p.isEditable && p.misspelledWord) {
    sections.push([
      ...(p.dictionarySuggestions.length
        ? p.dictionarySuggestions.map((w) => ({ label: w, bold: true, run: doPage('replace', { word: w }) }))
        : [{ label: tl('No spelling suggestions'), disabled: true }]),
      { label: tl('Add to dictionary'), run: doPage('learn', { word: p.misspelledWord }) },
    ]);
  }
  if (p.linkURL && /^(https?|mailto|ftp):/i.test(p.linkURL)) {
    const web = /^https?:/i.test(p.linkURL);
    sections.push([
      ...(web ? [
        { label: tl('Open link in new tab'), run: () => openInBackground(p.linkURL) },
        ...(library.isPrivate() ? [] : [{ label: tl('Open link in new window'), run: () => api?.newWindow(p.linkURL) }]),
      ] : []),
      { label: tl('Copy link address'), run: () => copyText(p.linkURL) },
      ...(web ? [
        { label: tl('Save link as…'), run: doPage('save', { url: p.linkURL }) },
        { label: tl('Add link to Favorites'), run: () => toast(bookmarks.add(p.linkURL, short(p.linkText || '', 80) || hostOf(p.linkURL)) ? tl('Added to Favorites') : tl('That link is already in your Favorites')) },
      ] : []),
    ]);
  }
  const image = p.mediaType === 'image', imageInfo = { label: tl('Image info'), keep: true, run: () => showRead('image') };
  if (image && p.srcURL) {
    const web = /^https?:/i.test(p.srcURL);
    sections.push([
      ...(web ? [{ label: tl('Open image in new tab'), run: () => openInBackground(p.srcURL) }] : []),
      { label: tl('Save image as…'), run: doPage('save', { url: p.srcURL }) },
      { label: tl('Copy image'), run: doPage('copyImage'), disabled: !p.hasImageContents },
      { label: tl('Copy image address'), run: () => copyText(p.srcURL) },
      ...(api?.platform === 'win32' ? [
        { label: tl('Copy text from image'), run: () => liveText(id, p, 'copy') },
        { label: tl('Select text in image'), run: () => liveText(id, p, 'select') },
      ] : []),
      ...(web ? [{ label: tl('Search image with Google'), run: () => openInBackground(`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(p.srcURL)}`) }] : []),
      imageInfo,
    ]);
  } else if (image) sections.push([imageInfo]); // an address too long for Chromium to tell
  if (p.resultSite) sections.push([{ label: tl('Hide {site} from results', { site: p.resultSite }), run: () => hideSite(p.resultSite) }]);
  if ((p.mediaType === 'video' || p.mediaType === 'audio') && p.srcURL !== undefined) {
    const f = p.mediaFlags || {};
    const kind = p.mediaType === 'video' ? 'video' : 'audio';
    const web = /^https?:/i.test(p.srcURL || '');
    sections.push([
      { label: f.isPaused ? tl('Play') : tl('Pause'), run: doPage('media', { what: 'play' }) },
      { label: f.isMuted ? tl('Unmute') : tl('Mute'), run: doPage('media', { what: 'mute' }), disabled: f.hasAudio === false },
      { label: tl('Loop'), checked: !!f.isLooping, run: doPage('media', { what: 'loop' }) },
      { label: tl('Show controls'), checked: !!f.isControlsVisible, run: doPage('media', { what: 'controls' }), disabled: f.canToggleControls === false },
      ...(kind === 'video' ? [{ label: tl('Picture in picture'), run: doPage('media', { what: 'pip' }), disabled: f.canShowPictureInPicture === false }] : []),
    ]);
    if (web) {
      sections.push([
        { label: (kind === 'video' ? tl('Open video in new tab') : tl('Open audio in new tab')), run: () => openInBackground(p.srcURL) },
        { label: (kind === 'video' ? tl('Save video as…') : tl('Save audio as…')), run: doPage('save', { url: p.srcURL }), disabled: f.canSave === false },
        { label: (kind === 'video' ? tl('Copy video address') : tl('Copy audio address')), run: () => copyText(p.srcURL) },
      ]);
    }
  }
  if (p.isEditable) {
    sections.push([
      { label: tl('Undo'), key: 'Ctrl+Z', run: doPage('undo'), disabled: !ef.canUndo },
      { label: tl('Redo'), key: 'Ctrl+Y', run: doPage('redo'), disabled: !ef.canRedo },
    ], [
      { label: tl('Cut'), key: 'Ctrl+X', run: doPage('cut'), disabled: !ef.canCut },
      { label: tl('Copy'), key: 'Ctrl+C', run: doPage('copy'), disabled: !ef.canCopy },
      { label: tl('Paste'), key: 'Ctrl+V', run: doPage('paste'), disabled: !ef.canPaste },
      { label: tl('Paste as plain text'), key: 'Ctrl+Shift+V', run: doPage('pastePlain'), disabled: !ef.canPaste },
      { label: tl('Select all'), key: 'Ctrl+A', run: doPage('selectAll'), disabled: !ef.canSelectAll },
    ]);
  } else if (selected) {
    const q = p.selectionText.trim();
    sections.push([
      { label: tl('Copy'), key: 'Ctrl+C', run: doPage('copy') },
      { label: tl('Search {engine} for “{q}”', { engine: engine().name, q: short(q) }), run: () => openInBackground(searchUrl(q.slice(0, 500))) },
      { label: tl('Identify font'), keep: true, run: () => showRead('font') },
      identifyColor,
    ]);
    const passage = web && quoteText(p.selectionText), page = { title: t.title, url: t.url, cut: p.selectionText.length >= QUOTE.cut, color: t.bar?.color, font: () => doPage('pageFont', { text: passage })() };
    sections.push([
      ...(canNote ? [
        { label: tl('Highlight'), key: 'Ctrl+Shift+H', run: () => highlightSelection(t) },
        { label: tl('Add comment…'), run: () => highlightSelection(t, true) },
      ] : []),
      ...(passage ? [{ label: tl('Create quote card'), run: () => openQuote(passage, page) }] : []),
    ]);
  }
  // the page itself: when the click wasn't on a link, image, video, text or field
  if (!sections.length || (sections.length === 1 && p.misspelledWord && !p.isEditable)) {
    sections.push([
      { label: tl('Back'), key: 'Alt+←', run: () => goBack(), disabled: !(t.canBack || t.fromStart) },
      { label: tl('Forward'), key: 'Alt+→', run: () => t.wv?.goForward(), disabled: !t.canFwd },
      { label: tl('Reload'), key: 'Ctrl+R', run: () => t.wv?.reload() },
    ], [
      { label: tl('Save page as…'), key: 'Ctrl+S', run: doPage('savePage') },
      { label: tl('Print…'), key: 'Ctrl+P', run: () => openPrint(t) },
      { label: tl('Take screenshot'), key: 'Ctrl+Shift+S', run: () => takeScreenshot() },
      ...(t.reader?.available || t.reader?.active ? [{ label: tl(t.reader.active ? 'Hide Reader' : 'Show Reader'), key: 'Ctrl+Shift+R', run: () => toggleReader(t) }] : []),
      ...(typeof hideMenuItems === 'function' ? hideMenuItems(t) : []),
      ...translateMenuItems(t),
      ...appMenuItems(t),
    ], [
      { label: tl('View page source'), key: 'Ctrl+U', run: () => openInBackground(`view-source:${p.pageURL}`), disabled: !/^https?:/i.test(p.pageURL) },
      ...(APP_MODE ? [] : [{ label: tl('Style guide'), run: () => openSidebarView('guide') }]), // an app window has no sidebar
    ]);
  }
  if (!p.isEditable) sections.push(priceMenuItems(t));
  if (noteId) sections.unshift([
    { label: tl('Edit comment…'), run: () => openNoteCard(t, noteId) },
    { label: tl('Remove highlight'), run: () => removeNote(noteId) },
  ]);
  // extension items (chrome.contextMenus): one level, with the group name above the subitems
  if (p.extItems?.length) {
    const flat = [];
    for (const it of p.extItems) {
      if (it.sep) { flat.push('-'); continue; }
      if (it.submenu?.length) {
        flat.push({ label: it.label, disabled: true });
        for (const s of it.submenu) flat.push(s.sep ? '-' : { label: `   ${s.label}`, checked: s.checked, disabled: !s.enabled, run: () => api.extMenuClick(s.id) });
      } else flat.push({ label: it.label, checked: it.checked, disabled: !it.enabled, run: () => api.extMenuClick(it.id) });
    }
    sections.push(flat);
  }
  sections.push([...(p.isEditable || selected ? [] : [identifyColor]), { label: tl('Inspect'), key: 'Ctrl+Shift+I', run: doPage('inspect') }]);
  const items = sections.flatMap((s) => ['-', ...s]);
  showMenu(items, r.left + p.x, r.top + p.y, () => t.wv?.focus());
  closeNoteBar(); // it may have shown between the click and the menu
  newCard([...(selected ? ['font'] : []), ...(image ? ['image'] : []), ...(p.isEditable ? [] : ['color'])], (page, data) => doPage(page, data)(), r, { x: r.left + p.x, y: r.top + p.y });
  const sel = (p.selectionText || '').replace(/\s+/g, ' ').trim().replace(/^[^\p{L}]+|(?<=\p{L})[^\p{L}]+$/gu, '');
  if (!p.isEditable && !p.linkURL && omnibox.smartOn() && lookable(sel)) showDict(sel, t.tr?.lang || '');
});

/* ───────────── Tabs and address bar ───────────── */
function tabItems(t) {
  const web = /^https?:/i.test(t.url);
  const fav = web && !!bookmarks.find(t.url);
  return [
    { label: tl('New tab'), key: 'Ctrl+T', run: () => newTab() },
    { label: tl('New window'), key: 'Ctrl+N', run: () => api?.newWindow() },
    '-',
    { label: tl('Reload'), key: 'Ctrl+R', run: () => t.wv?.reload(), disabled: !t.wv },
    { label: tl('Duplicate'), run: () => (web ? openInBackground(t.url) : newTab(t.url, false)) },
    { label: fav ? tl('Remove from Favorites') : tl('Add to Favorites'), key: 'Ctrl+D', run: () => toggleBookmark(t), disabled: !web },
    { label: t.muted ? tl('Unmute tab') : tl('Mute tab'), run: () => toggleMute(t), disabled: !t.wv },
    ...(library.isPrivate() || APP_MODE ? [] : [{ label: t.pinned ? tl('Unpin tab') : tl('Pin tab'), run: () => { if (t.pinned) library.unpin(t); else library.pin(t); render(); library.onTabsChanged(); } }]),
    '-',
    { label: tl('Close tab'), key: t.pinned ? '' : 'Ctrl+W', run: () => closeTab(t.id, { force: true }) },
    { label: tl('Reopen closed tab'), key: 'Ctrl+Shift+T', run: () => reopenClosedTab(), disabled: !closedTabs.length },
    { label: tl('Close other tabs'), run: () => { for (const o of [...tabs]) if (o.id !== t.id && !o.pinned) closeTab(o.id); }, disabled: !tabs.some((o) => o.id !== t.id && !o.pinned) },
  ];
}
async function pasteAndGo(t) {
  const text = ((await api?.clipboardRead()) || '').trim();
  if (!text) { toast(tl('The clipboard is empty')); return; }
  $(`#tabs .tab[data-id="${t.id}"] input`)?.blur();
  go(t, { text });
}
async function tabMenu(t, x, y, onInput) {
  const input = $(`#tabs .tab[data-id="${t.id}"] input`);
  const editing = onInput && document.activeElement === input;
  if (editing) {
    // editing the address: edit menu + paste and go
    const hasSel = input.selectionStart !== input.selectionEnd;
    showMenu([
      { label: tl('Undo'), key: 'Ctrl+Z', run: () => api.ctxUi('undo') },
      '-',
      { label: tl('Cut'), key: 'Ctrl+X', run: () => api.ctxUi('cut'), disabled: !hasSel },
      { label: tl('Copy'), key: 'Ctrl+C', run: () => api.ctxUi('copy'), disabled: !hasSel },
      { label: tl('Paste'), key: 'Ctrl+V', run: () => api.ctxUi('paste') },
      { label: tl('Paste and go'), run: () => pasteAndGo(t) },
      '-',
      { label: tl('Select all'), key: 'Ctrl+A', run: () => api.ctxUi('selectAll') },
    ], x, y, () => input.focus());
    return;
  }
  const web = /^https?:/i.test(t.url);
  const move = typeof moveItems === 'function' ? await moveItems(t) : [];
  if (!tabs.includes(t)) return;
  showMenu([
    ...(t.id === activeId ? [
      { label: tl('Copy address'), run: () => copyText(t.url), disabled: !web },
      { label: tl('Paste and go'), run: () => pasteAndGo(t) },
      '-',
      ...(typeof hideMenuItems === 'function' && hideMenuItems(t).length ? [...hideMenuItems(t), '-'] : []),
    ] : []),
    ...tabItems(t),
    ...(move.length ? ['-', ...move] : []),
  ], x, y);
}

/* ───────────── New tab favorites (and the folder panel's) ───────────── */
function renameFavorite(id) {
  closeFolderPop();
  openSidebarView('bookmarks');
  // opens the folders down to the favorite, so the editing shows
  let parentFolders = [];
  bookmarks.walk((b, _list, depth) => { parentFolders.length = depth; if (b.folder) parentFolders[depth] = b.id; if (b.id === id) return false; return true; });
  parentFolders.filter(Boolean).forEach((f) => { if (f !== id) sb.openFolders.add(f); });
  sb.editing = { kind: 'bookmark', id };
  renderSub();
  focusEditor();
}
document.addEventListener('contextmenu', (e) => {
  if (e.defaultPrevented) return;
  const tile = e.target.closest('#fav-grid .fav-item, #folder-pop .fav-item');
  if (tile && !tile.id) {
    e.preventDefault();
    if (tile.dataset.folder) {
      const id = tile.dataset.folder;
      const urls = bookmarks.all(bookmarks.get(id)?.children || []).map((b) => b.url);
      showMenu([
        { label: tl('Open'), run: () => openFolderPop(id, tile.closest('#folder-pop') ? null : tile) },
        { label: tl('Open all ({n}) in new tabs', { n: urls.length }), run: () => urls.forEach((u) => openInBackground(u)), disabled: !urls.length },
        '-',
        { label: tl('Rename…'), run: () => renameFavorite(id) },
        { label: tl('Delete folder'), run: () => { closeFolderPop(); deleteFolder(id); } },
      ], e.clientX, e.clientY);
      return;
    }
    const url = tile.dataset.url;
    showMenu([
      { label: tl('Open'), run: () => { closeFolderPop(); navigate(active(), url); } },
      { label: tl('Open in new tab'), run: () => openInBackground(url) },
      '-',
      { label: tl('Copy address'), run: () => copyText(url) },
      { label: tl('Rename…'), run: () => renameFavorite(tile.dataset.bm) },
      { label: tl('Remove from Favorites'), run: () => { bookmarks.remove(tile.dataset.bm); toast(tl('Removed from Favorites')); } },
    ], e.clientX, e.clientY);
    return;
  }
  // UI text fields (searches, settings, names)
  const field = e.target.closest('input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=file]), textarea');
  if (field) {
    e.preventDefault();
    const hasSel = field.selectionStart !== field.selectionEnd;
    field.focus();
    showMenu([
      { label: tl('Undo'), key: 'Ctrl+Z', run: () => api.ctxUi('undo') },
      '-',
      { label: tl('Cut'), key: 'Ctrl+X', run: () => api.ctxUi('cut'), disabled: !hasSel || field.readOnly },
      { label: tl('Copy'), key: 'Ctrl+C', run: () => api.ctxUi('copy'), disabled: !hasSel },
      { label: tl('Paste'), key: 'Ctrl+V', run: () => api.ctxUi('paste'), disabled: field.readOnly },
      '-',
      { label: tl('Select all'), key: 'Ctrl+A', run: () => api.ctxUi('selectAll') },
    ], e.clientX, e.clientY, () => field.focus());
    return;
  }
  e.preventDefault(); // everywhere else in the UI: nothing (as before)
});
