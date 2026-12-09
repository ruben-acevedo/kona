'use strict';
// Screen sharing (like Chrome): picker with entire screen, windows and Kona tabs, "Also share
// system audio", and the "Sharing… · Stop sharing" bar while it lasts. The capture itself lives in screen-share.js.
// Switching options is animated: the indicator slides, the grid leaves to one side and the new one comes in from the other.

const share = { req: null, kind: 'screen', pick: null, active: new Map() };
const shareHost = (o) => { try { return new URL(o).host; } catch { return o || tl('This site'); } };
const SHARE_KINDS = ['screen', 'window', 'tab'];
const SHARE_EASE = 'cubic-bezier(.32,.72,0,1)';

/** The picker's indicator slides to the chosen option (like the macOS/iOS segmented control). */
function moveShareIndicator(instant) {
  const ind = $('#share-tabs .share-ind');
  if (instant) ind.style.transition = 'none';
  ind.style.transform = `translateX(${SHARE_KINDS.indexOf(share.kind) * 100}%)`;
  if (instant) { void ind.offsetWidth; ind.style.transition = ''; }
  $$('#share-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.kind === share.kind));
}

/** Items come in one after another, gently. */
function revealShareItems() {
  $$('#share-grid .share-item').forEach((el, i) => el.animate(
    [{ opacity: 0, transform: 'translateY(6px) scale(.97)' }, { opacity: 1, transform: 'none' }],
    { duration: 320, delay: 40 + i * 32, easing: SHARE_EASE, fill: 'backwards' },
  ));
}

/**
 * Switching options (hover or click): the grid leaves to one side, the new one comes in from the other and the height
 * follows. Quick consecutive switches don't pile up: the latest wins and interrupts the previous one.
 */
let switchToken = 0;
async function switchShareKind(kind, { sound = true } = {}) {
  if (kind === share.kind || !share.req) return;
  const token = ++switchToken;
  const dir = Math.sign(SHARE_KINDS.indexOf(kind) - SHARE_KINDS.indexOf(share.kind)) || 1;
  share.kind = kind;
  share.pick = null;
  moveShareIndicator();
  if (sound) sfx.play('select');
  const grid = $('#share-grid');
  const stage = $('#share-stage');
  const h0 = stage.offsetHeight;
  grid.getAnimations().forEach((a) => a.cancel());
  await grid.animate([{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: `translateX(${-dir * 18}px)`, filter: 'blur(2px)' }],
    { duration: 110, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.catch(() => {});
  if (token !== switchToken) return; // another switch already started
  await renderShareGrid();
  if (token !== switchToken) return;
  grid.getAnimations().forEach((a) => a.cancel());
  stage.getAnimations().forEach((a) => a.cancel());
  const h1 = Math.min(stage.scrollHeight, stage.offsetHeight || stage.scrollHeight);
  stage.animate([{ height: `${h0}px` }, { height: `${h1}px` }], { duration: 340, easing: SHARE_EASE });
  grid.animate([{ opacity: 0, transform: `translateX(${dir * 18}px)`, filter: 'blur(2px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
    { duration: 300, easing: SHARE_EASE });
  revealShareItems();
}

async function renderShareGrid() {
  const r = share.req;
  if (!r) return;
  let items = [];
  if (share.kind === 'tab') {
    // Kona tabs with a page (thumbnails captured once per request: going back and forth doesn't recapture)
    r.tabItems ||= await Promise.all(tabs.filter((t) => t.wv && /^https?:/.test(t.url)).map(async (t) => {
      // a parked tab never answers capturePage: it shows the thumbnail taken while it was active (captureThumb)
      let thumb = t.thumb || null;
      if (!t.wv.classList.contains('parked')) {
        try {
          const img = await Promise.race([t.wv.capturePage(), new Promise((r) => setTimeout(r, 1000))]);
          if (img && !img.isEmpty()) thumb = img.resize({ width: 320 }).toDataURL();
        } catch { /* keeps the stored thumbnail */ }
      }
      return { id: `tab:${t.wv.getWebContentsId()}`, name: t.title || hostOf(t.url), thumb, icon: t.favicon };
    }));
    if (share.req !== r || share.kind !== 'tab') return;
    items = r.tabItems;
  } else if (!r.sources) { $('#share-grid').innerHTML = `<p class="st-empty share-loading">${tl('Loading…')}</p>`; $('#share-go').disabled = true; return; }
  else items = r.sources.filter((s) => s.type === share.kind);
  $('#share-grid').innerHTML = items.length ? items.map((s, i) => `
    <button class="share-item${share.pick === s.id ? ' on' : ''}" data-src="${escapeHtml(s.id)}" title="${escapeHtml(s.name)}">
      <span class="share-thumb">${s.thumb ? `<img src="${s.thumb}" alt="" draggable="false" />` : ''}</span>
      <span class="share-name">${s.icon ? `<img src="${escapeHtml(s.icon)}" alt="" />` : ''}${escapeHtml(share.kind === 'screen' ? (items.length > 1 ? tl('Screen {n}', { n: i + 1 }) : tl('Entire screen')) : s.name)}</span>
    </button>`).join('')
    : `<p class="st-empty">${share.kind === 'tab' ? tl('Open a page in another tab to share it.') : tl('Nothing to share here.')}</p>`;
  $('#share-go').disabled = !share.pick;
}

api?.on('share:pick', (req) => {
  // one request at a time: the previous one is cancelled
  if (share.req) api.shareChoice(share.req.id, null);
  share.req = req; share.pick = null; share.kind = 'screen';
  $('#share-sub').textContent = `${shareHost(req.origin)} wants to share the contents of your screen.`;
  $('#share-audio').checked = false;
  $('#share-audio-row').hidden = false;
  moveShareIndicator(true);
  renderShareGrid();
  openSheet('#share-sheet');
  sfx.play('open');
});
api?.on('share:sources', async ({ id, sources }) => {
  if (share.req?.id !== id) return;
  share.req.sources = sources;
  if (share.kind === 'tab') return;
  await renderShareGrid();
  revealShareItems();
});
function answerShare(go) {
  const r = share.req;
  if (!r) return;
  share.req = null;
  closeSheet('#share-sheet');
  if (!go || !share.pick) { api.shareChoice(r.id, null); sfx.play('close'); return; }
  const audio = $('#share-audio').checked;
  api.shareChoice(r.id, share.pick.startsWith('tab:') ? { tab: Number(share.pick.slice(4)), audio } : { source: share.pick, audio });
  sfx.play('tabOpen'); // started sharing
}
// Hovering already switches the option (the hover tick comes from sounds.js); a short wait
// avoids switching for nothing when the mouse just crosses the picker. Clicking switches too, right away.
let hoverTimer = null;
$('#share-tabs').addEventListener('pointerover', (e) => {
  const b = e.target.closest('[data-kind]');
  clearTimeout(hoverTimer);
  if (b && b.dataset.kind !== share.kind) hoverTimer = setTimeout(() => switchShareKind(b.dataset.kind, { sound: false }), 90);
});
$('#share-tabs').addEventListener('pointerleave', () => clearTimeout(hoverTimer));
$('#share-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) { clearTimeout(hoverTimer); switchShareKind(b.dataset.kind); } });
// choosing an item only changes the selection (no repaint: the thumbnails stay still)
$('#share-grid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-src]');
  if (!b) return;
  share.pick = b.dataset.src;
  $$('#share-grid .share-item').forEach((el) => el.classList.toggle('on', el === b));
  $('#share-go').disabled = false;
});
$('#share-grid').addEventListener('dblclick', (e) => { if (e.target.closest('[data-src]')) answerShare(true); });
$('#share-go').addEventListener('click', () => answerShare(true));
$('#share-cancel').addEventListener('click', () => answerShare(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && share.req) { e.stopPropagation(); answerShare(false); } }, true);

/* ───────────── "Sharing…" bar ───────────── */
function renderShareBar() {
  const bar = $('#share-bar');
  const list = [...share.active.entries()];
  bar.classList.toggle('show', list.length > 0 && !share.hidden);
  if (!list.length) return;
  const [id, a] = list[list.length - 1];
  const host = escapeHtml(shareHost(a.origin));
  const text = { window: tl('{host} is sharing a window', { host }), tab: tl('{host} is sharing a tab', { host }) }[a.what] || tl('{host} is sharing your screen', { host });
  bar.innerHTML = `<span class="share-dot"></span><span>${text}</span>
    <button class="btn-secondary" data-hide>${tl('Hide')}</button>
    <button class="btn-primary danger" data-stop="${id}">${tl('Stop sharing')}</button>`;
}
api?.on('share:started', (a) => { share.hidden = false; share.active.set(a.id, a); renderShareBar(); });
api?.on('share:ended', ({ id }) => {
  // the site stopped on its own: closing sound (the "Stop sharing" already played its own)
  if (share.active.has(id) && !share.stopping) sfx.play('close');
  share.stopping = false;
  share.active.delete(id);
  renderShareBar();
});
$('#share-bar').addEventListener('click', (e) => {
  if (e.target.closest('[data-hide]')) { share.hidden = true; sfx.play('close'); renderShareBar(); return; }
  const b = e.target.closest('[data-stop]');
  if (!b) return;
  share.stopping = true;
  sfx.play('tabClose');
  api.shareStop(Number(b.dataset.stop));
});
$('#scrim').addEventListener('click', () => { if (share.req) answerShare(false); });
