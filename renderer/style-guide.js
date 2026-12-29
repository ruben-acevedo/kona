'use strict';
// The Style guide: the sidebar view with the colors the open page declares and the fonts that draw its texts, from the
// most used to the least, each copied with a click, or all of them as CSS. Read by main/features/style-guide.js when the view opens, when the tab or its address changes, and on
// "Refresh". Unlike the other views it stays open while the page, the tabs and the address bar are used (app.js).

const GUIDE_FIRST = 24, GUIDE_SETTLE = 500, GUIDE_LATEST = 2000; // colors before "Show all"; ms a page that changes its address gets to draw itself, and at most when it doesn't stop
// tab, wv: the page the view is about. turn: changes with every reading, so late answers are dropped.
// colors: null until they arrive, false when the page can't be read; fonts arrive with them. due: still loading, to be read again once it ends
const guide = { tab: null, wv: null, turn: 0, colors: null, fonts: [], partial: false, all: false, busy: false, due: false, html: '', timer: 0, since: 0 };
const guideOpen = () => sidebarOpen() && sb.view === 'guide' && !document.body.classList.contains('warming');
const guideShut = (t) => t.blocked || /^view-source:/.test(t.url); // nothing of a site to read in it
const guideSay = document.createElement('div');
guideSay.className = 'sr-only'; guideSay.setAttribute('aria-live', 'polite');
document.body.append(guideSay);

/** A CSS color a page gave, as [r, g, b, alpha], all 0-255; null when it isn't one. */
function cssChannels(css) {
  if (!CSS.supports('color', css)) return null;
  const see = css.match(/^(rgb)a(\(.*), ([\d.e-]+)\)$/) || css.match(/^(\w+)(\(.*) \/ ([\d.e-]+)\)$/);
  return [...colorOver(see ? `${see[1]}${see[2]})` : css, 1, [0, 0, 0]), see ? Math.round(see[3] * 255) : 255];
}

/** keep: the colors stay until the new ones arrive. quiet: told to a screen reader only if they are others. */
async function readGuide({ keep = false, quiet = false, wait = 0 } = {}) {
  const t = active(), turn = ++guide.turn;
  Object.assign(guide, { tab: t, wv: t.wv, busy: !!t.wv && !guideShut(t) });
  if (!keep) { stillGuide(); Object.assign(guide, { colors: null, fonts: [], partial: false, all: false, due: t.loading }); }
  if (!quiet) guideSay.textContent = '';
  if (wait) await new Promise((r) => setTimeout(r, wait));
  if (turn !== guide.turn || !guide.busy) return;
  let id;
  try { id = t.wv.getWebContentsId(); } catch { return; } // a page just created: read when it loads
  const got = await api?.ctxDo(id, 'styleGuide').catch(() => null);
  if (turn !== guide.turn) return;
  Object.assign(guide, { busy: false, colors: got ? styleColors(got.colors, cssChannels) : false, fonts: got?.fonts || [], partial: !!got?.partial });
  drawGuide();
}
/** Nothing to keep up to date any more: opened again, it reads again. */
function leaveGuide() { stillGuide(); guide.turn++; guide.tab = null; guideSay.textContent = ''; }

const stillGuide = () => { clearTimeout(guide.timer); guide.since = 0; };
/** The page changed its own address: read again once it stops, over the colors there are. A map or a feed does it all
    the time, so not later than GUIDE_LATEST, and never in place of a reading that hasn't ended. */
function stirGuide() {
  clearTimeout(guide.timer);
  guide.since ||= Date.now();
  guide.timer = setTimeout(() => {
    guide.since = 0;
    if (guide.busy) stirGuide(); else { readGuide({ keep: true, quiet: true }); drawGuide(); }
  }, Math.max(0, Math.min(GUIDE_SETTLE, guide.since + GUIDE_LATEST - Date.now())));
}

/** The tab's page went to another one (moved: true, a reload too), changed its own address (within), or got further in loading; ended: all of it. */
function guidePage(t, { moved = false, within = false, ended = false } = {}) {
  if (!guideOpen() || t !== active()) return;
  if (moved) { readGuide({ wait: GUIDE_SETTLE }); drawGuide(); return; }
  if (within) { stirGuide(); return; }
  if (!guide.due) return;
  readGuide({ keep: true });
  if (ended) guide.due = false;
}

/** A font: its name, drawn by itself in the page (main/features/style-guide.js) or, when it can't be, in Kona's font; its weights and its sizes. */
const guideFontHtml = ({ name, weights, sizes, picture }) => `<div class="sg-font"><button data-act="guide-copy" data-key="${escapeHtml(name)}" aria-label="${escapeHtml(tl('Copy {value}', { value: name }))}" title="${escapeHtml(name)}">${picture ? `<span class="sg-drawn" style="-webkit-mask-image:url(${escapeHtml(picture)})"></span>` : escapeHtml(name)}</button>
    <p>${weights.map(weightName).join(' · ')}</p><p>${sizes.join(' · ')} px</p></div>`;

function guideHtml() {
  const t = guide.tab, message = (say, body) => `<div id="sg" data-say="${escapeHtml(say)}">${body}</div>`;
  if (!t.wv) { const title = tl('No page open'); return message(title, empty('palette', escapeHtml(title), escapeHtml(tl('Open a site to see the colors and fonts it uses.')))); }
  if (guideShut(t) || (guide.colors === false && !t.loading && !guide.busy)) {
    const title = tl('Couldn’t read this page');
    return message(title, empty('palette', escapeHtml(title), `<button class="btn-link" data-act="guide-why">${escapeHtml(tl('See why'))}</button>`));
  }
  if (!guide.colors || (!guide.colors.length && !guide.fonts.length && (t.loading || guide.busy))) return message('', `<p class="sb-more">${escapeHtml(tl('Reading…'))}</p>`);
  const n = guide.colors.length, fonts = guide.fonts.length, warn = guide.partial ? tl('Kona couldn’t read the whole page: some colors or fonts may be missing.') : '';
  const note = warn && `<p class="sg-note">${escapeHtml(warn)}</p>`;
  if (!n && !fonts) { const title = tl('No colors or fonts found'); return message(`${title}. ${warn}`, note + empty('palette', escapeHtml(title), escapeHtml(tl('This page shows no text, backgrounds, borders or icons yet.')))); }
  const rows = (guide.all ? guide.colors : guide.colors.slice(0, GUIDE_FIRST)).map((hex) => `<button class="sg-color" data-act="guide-copy" data-key="${hex}" aria-label="${escapeHtml(tl('Copy {value}', { value: hex }))}">${swatchHtml(hex)}<span>${hex}</span></button>`).join('');
  const heading = (title) => `<div class="sb-heading" role="heading" aria-level="3">${escapeHtml(title)}</div>`;
  const told = [n && tln(n, '{n} color', '{n} colors'), fonts && tln(fonts, '{n} font', '{n} fonts')].filter(Boolean).join(', ');
  return message(`${told}. ${warn}`, `${note}<div class="sg-all${guide.busy ? ' busy' : ''}">${n ? `${heading(tl('Colors'))}<div class="sg-colors">${rows}</div>` : ''}
    ${!guide.all && n > GUIDE_FIRST ? `<button class="btn-secondary wide" data-act="guide-all">${escapeHtml(tl('Show all ({n})', { n }))}</button>` : ''}
    ${fonts ? heading(tl('Fonts')) + guide.fonts.map(guideFontHtml).join('') : ''}</div>`);
}
/** Draws the view, and reads first when another page is in front. The sidebar repaints all the time: the same is left alone. */
function drawGuide() {
  const t = active(), same = guide.tab === t && guide.wv === t.wv;
  if (!guideOpen()) return;
  if (!same) readGuide();
  const html = guideHtml(), list = $('#sb-list');
  if (html !== guide.html || !$('#sg', list)) { guide.html = html; list.innerHTML = html; }
  $('#sb-subfoot [data-act=guide-css]').hidden = !guide.colors?.length && !guide.fonts.length;
  const { say } = $('#sg', list).dataset;
  if (!guide.busy && guideSay.textContent !== say) guideSay.textContent = say; // once per reading
}
/** A click in the view; true: it was one of its controls. */
function guideClick(act, button) {
  if (act === 'guide-copy') copyText(button.dataset.key);
  else if (act === 'guide-css') copyText(styleCss(guide.colors, guide.fonts.map((f) => f.name)));
  else if (act === 'guide-all') { guide.all = true; drawGuide(); }
  else if (act === 'guide-refresh') { readGuide({ keep: true }); drawGuide(); }
  else if (act === 'guide-why') openInBackground(whyUrl('why-the-style-guide-can-fail'));
  else return false;
  return true;
}
