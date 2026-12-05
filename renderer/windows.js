'use strict';
// Several windows (N2): dragging tabs (reorder, drop outside to open in a new window, drop
// on another window's tab strip to move it there) and "Move to…" in the tab menu.
// A tab that changes windows is reborn there with its back/forward history (see tab:move in main.js).

/** Position on the tab strip for a point x (window coordinate): before the 1st tab whose middle passes x. */
function tabDropIndex(x, skip = null) {
  const els = $$('#tabs .tab:not(.leaving)').filter((el) => el !== skip);
  const i = els.findIndex((el) => { const r = el.getBoundingClientRect(); return x < r.left + r.width / 2; });
  return i < 0 ? els.length : i;
}

/**
 * Takes the tab to another window. to: { window: id } | { newWindow: true } | { point: {x, y}, allowNew } | { cursor: true, allowNew } (dropped where the mouse is).
 * The tab leaves this window only after the other one accepted it.
 */
async function moveTab(t, to) {
  if (library.isPrivate()) { toast(tl('Private tabs stay in their window')); return false; }
  if (t.pinned) { toast(tl('Pinned tabs are in every window')); return false; }
  let wcId = null;
  try { wcId = t.wv ? t.wv.getWebContentsId() : null; } catch { /* not ready yet */ }
  const ok = await api?.tabMove({ wcId, url: t.url, title: t.title, to });
  if (!ok || !tabs.includes(t)) return false;
  if (tabs.length === 1) api?.close(); // it was the last one: the window goes too
  else closeTab(t.id, { moved: true });
  return true;
}

/** "Move to…" items of the tab menu. */
async function moveItems(t) {
  if (library.isPrivate() || t.pinned) return [];
  const others = (await api?.otherWindows?.()) || [];
  return [
    { label: tl('Move to new window'), run: () => moveTab(t, { newWindow: true }), disabled: tabs.length < 2 },
    ...others.map((w) => ({ label: tl('Move to window: {title}', { title: short(w.title || tl('New Tab'), 40) }), run: () => moveTab(t, { window: w.id }) })),
  ];
}

/* ───────────── Dragging tabs ─────────────
   Holding and dragging horizontally changes the order. Taking it away from the bar (or out of the window)
   and dropping opens the tab in a new window; dropping it on another window's tab strip takes the tab
   there. Starts only after a few pixels: a click is still a click. */
const tabDrag = { t: null, el: null, startX: 0, startY: 0, grabX: 0, on: false, out: false, justDragged: false };
const DRAG_START = 6; // px until it becomes a drag
const DETACH = 46; // px above/below the bar for the tab to "leave"

$('#tabs').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const el = e.target.closest('.tab:not(.leaving)');
  if (!el || e.target.closest('button, .x') || el.classList.contains('editing')) return;
  const t = tabs.find((x) => String(x.id) === el.dataset.id);
  if (!t) return;
  const r = el.getBoundingClientRect();
  Object.assign(tabDrag, { t, el, startX: e.clientX, startY: e.clientY, grabX: e.clientX - r.left, on: false, out: false, pointer: e.pointerId });
  // from the press on, pages ignore the mouse: a <webview> under the pointer would take the moves and
  // the release (pointer capture doesn't reach across it), and the drop would never happen
  document.body.classList.add('tab-pressed');
});

addEventListener('pointermove', (e) => {
  const d = tabDrag;
  if (!d.t || e.pointerId !== d.pointer) return;
  if (!d.on) {
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_START) return;
    if (!tabs.includes(d.t)) { d.t = null; document.body.classList.remove('tab-pressed'); return; }
    d.on = true;
    if (d.el.contains(document.activeElement)) document.activeElement.blur(); // dragging doesn't edit the address
    getSelection()?.removeAllRanges();
    try { d.el.setPointerCapture(e.pointerId); } catch { /* already released */ }
    d.el.classList.add('dragging');
    document.body.classList.add('tab-dragging');
  }
  const strip = $('#tabs').getBoundingClientRect();
  // a pinned tab only moves among the pinned ones (it is in every window: it doesn't leave)
  const out = !d.t.pinned && (e.clientY < strip.top - DETACH || e.clientY > strip.bottom + DETACH || e.clientX < 0 || e.clientX > innerWidth);
  // with a single tab there's nowhere to reorder; leaving the bar still takes the tab to another window
  if (out !== d.out) { d.out = out; d.el.classList.toggle('detaching', out); showGhost(out ? d.t : null); }
  if (out) moveGhost(e.clientX, e.clientY);
  if (!out) {
    // reorder: the tab goes to the pointer's position
    // pinned only among pinned; the others only after them
    if (placeTab(d.t, tabDropIndex(e.clientX, d.el))) {
      render();
      try { d.el.setPointerCapture(e.pointerId); } catch { /* moving the element releases the capture */ }
    }
  }
  // the tab follows the pointer (relative to its place on the strip, which may have changed)
  d.el.style.transform = 'none';
  const home = d.el.getBoundingClientRect();
  d.el.style.transform = out ? '' : `translateX(${e.clientX - d.grabX - home.left}px)`;
});

/** Outside the bar, the tab becomes a "label" that follows the pointer (inside the window). */
let ghostEl = null;
function showGhost(t) {
  if (!t) { ghostEl?.remove(); ghostEl = null; return; }
  ghostEl = document.createElement('div');
  ghostEl.id = 'tab-ghost';
  ghostEl.className = 'glass';
  ghostEl.innerHTML = `<span class="tfav">${favHtml(t).html}</span><span class="title">${escapeHtml(t.title || hostOf(t.url))}</span>`;
  document.body.appendChild(ghostEl);
}
function moveGhost(x, y) { if (ghostEl) ghostEl.style.transform = `translate(${x - 24}px, ${y - 18}px)`; }

function endTabDrag(e, cancel = false) {
  const d = tabDrag;
  if (!d.t || (e && e.pointerId !== d.pointer)) return;
  document.body.classList.remove('tab-pressed');
  const { t, el, on, out } = d;
  tabDrag.t = null;
  tabDrag.on = false;
  if (!on) return;
  showGhost(null);
  tabDrag.justDragged = true; // the "click" that comes next doesn't start editing the address
  setTimeout(() => { tabDrag.justDragged = false; }, 0);
  el.classList.remove('dragging', 'detaching');
  document.body.classList.remove('tab-dragging');
  el.style.transform = '';
  if (cancel || !out) { if (t.pinned) library.savePinned(); library.onTabsChanged(); return; }
  // point on screen: window position + position in the window (the window has no frame)
  moveTab(t, { cursor: true, allowNew: tabs.length > 1 });
}
addEventListener('pointerup', (e) => endTabDrag(e));
addEventListener('pointercancel', (e) => endTabDrag(e, true));
addEventListener('click', (e) => { if (tabDrag.justDragged && e.target.closest?.('#tabs')) { e.stopPropagation(); e.preventDefault(); } }, true);
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !tabDrag.on || !tabDrag.t) return;
  e.stopPropagation();
  document.body.classList.remove('tab-pressed');
  const { el } = tabDrag;
  tabDrag.t = null;
  tabDrag.on = false;
  showGhost(null);
  library.onTabsChanged();
  el.classList.remove('dragging', 'detaching');
  document.body.classList.remove('tab-dragging');
  el.style.transform = '';
}, true);

/* ───────────── Dropping a link or text on the tab strip ─────────────
   As in Chrome: over a tab, opens in it; between tabs (or in the empty space), opens in a new tab
   there. Text that isn't an address becomes a search. */
const linkDrop = { el: null, mode: null };
const droppedUrl = (dt) => {
  const uri = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((l) => l && !l.startsWith('#'));
  const text = (uri || dt.getData('text/plain') || '').trim().slice(0, 2000);
  if (!text) return null;
  const url = toUrl(text);
  return url && /^https?:/i.test(url) ? url : null; // files and other schemes don't come in this way
};
const acceptsDrop = (dt) => !tabDrag.on && [...(dt?.types || [])].some((x) => x === 'text/uri-list' || x === 'text/plain');
function markDrop(el, mode) {
  if (linkDrop.el === el && linkDrop.mode === mode) return;
  linkDrop.el?.classList.remove('drop-into', 'drop-before', 'drop-after');
  Object.assign(linkDrop, { el, mode });
  el?.classList.add(`drop-${mode}`);
}
/** Where the link lands: { t, into } (open in the tab) or { index } (new tab there). */
function linkDropTarget(x) {
  const els = $$('#tabs .tab:not(.leaving)');
  for (const [i, el] of els.entries()) {
    const r = el.getBoundingClientRect();
    if (x < r.left || x > r.right) continue;
    const t = tabs.find((o) => String(o.id) === el.dataset.id);
    const edge = Math.min(14, r.width * 0.2);
    if (x < r.left + edge) return { el, mode: 'before', index: i };
    if (x > r.right - edge) return { el, mode: 'after', index: i + 1 };
    return { el, mode: 'into', t };
  }
  const last = els[els.length - 1];
  return { el: last, mode: 'after', index: els.length };
}
$('#tabs').addEventListener('dragover', (e) => {
  if (!acceptsDrop(e.dataTransfer)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'link';
  const d = linkDropTarget(e.clientX);
  markDrop(d.el, d.mode);
});
$('#tabs').addEventListener('dragleave', (e) => { if (!e.currentTarget.contains(e.relatedTarget)) markDrop(null, null); });
$('#tabs').addEventListener('drop', (e) => {
  if (!acceptsDrop(e.dataTransfer)) return;
  e.preventDefault();
  markDrop(null, null);
  const url = droppedUrl(e.dataTransfer);
  if (!url) return;
  const d = linkDropTarget(e.clientX);
  if (d.t) { activate(d.t.id); navigate(d.t, url); return; }
  const t = makeTab(url, { index: d.index });
  sfx.play('tabOpen');
  activate(t.id);
});
