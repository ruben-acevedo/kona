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
async function moveTab(t, to) { return moveTabs([t], to); }
/** Takes several tabs together (a selection, D9): the first one leads, the others follow in order. */
async function moveTabs(list, to) {
  if (library.isPrivate()) { toast(tl('Private tabs stay in their window')); return false; }
  list = list.filter((t) => tabs.includes(t));
  if (!list.length) return false;
  if (list.some((t) => t.pinned)) { toast(tl('Pinned tabs are in every window')); return false; }
  const desc = (t) => {
    let wcId = null;
    try { wcId = t.wv ? t.wv.getWebContentsId() : null; } catch { /* not ready yet */ }
    return { wcId, url: t.url, title: t.title };
  };
  const [first, ...rest] = list;
  const ok = await api?.tabMove({ ...desc(first), to, more: rest.map(desc) });
  if (!ok) return false;
  clearPicked();
  const leaving = list.filter((t) => tabs.includes(t));
  if (leaving.length >= tabs.length) { api?.close(); return true; } // they were all: the window goes too
  for (const t of leaving) closeTab(t.id, { moved: true });
  return true;
}

/* ───────────── Several tabs selected (D9) ─────────────
   Ctrl+click adds or removes a tab, Shift+click takes the range from the active tab. The active
   tab always belongs to the selection. Dragging, moving and closing act on all of them; a plain
   click (or Esc) ends it. Pinned tabs stay out (they don't move between windows). */
const picked = new Set();
const isPicked = (t) => picked.size > 0 && (picked.has(t.id) || t.id === activeId);
/** The selection that t belongs to, in strip order ([t] when t isn't selected). */
function pickedTabs(t) {
  if (!picked.size || !isPicked(t)) return [t];
  return tabs.filter((x) => isPicked(x) && !x.pinned);
}
function clearPicked() { if (!picked.size) return false; picked.clear(); render(); return true; }
function pickTab(t, range) {
  if (t.pinned || APP_MODE) return;
  if (range) {
    const a = tabs.findIndex((x) => x.id === activeId), b = tabs.indexOf(t);
    picked.clear();
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (!tabs[i].pinned && tabs[i].id !== activeId) picked.add(tabs[i].id);
  } else if (t.id !== activeId) {
    if (picked.has(t.id)) picked.delete(t.id); else picked.add(t.id);
  }
  sfx.play('tick');
  render();
}
let pendingClear = false;
/** Plain press on a tab: outside the selection it ends it; inside, the tab becomes the active one of the group. */
function pressPicked(t, onClose) {
  if (!picked.size) return false;
  if (!isPicked(t) || onClose) { clearPicked(); return false; }
  if (t.id !== activeId) { picked.add(activeId); picked.delete(t.id); sfx.play('select'); activate(t.id); }
  pendingClear = true;
  return true;
}
function releasePicked() { if (!pendingClear) return false; pendingClear = false; clearPicked(); return true; }
/** Close several tabs (the menu and Ctrl+W on a selection). */
function closePicked(list) {
  clearPicked();
  if (list.length >= tabs.filter((x) => !x.pinned).length && !tabs.some((x) => x.pinned)) { api?.close(); return; }
  for (const t of list) closeTab(t.id, { force: true });
}
/** Menu of a tab inside a selection: what acts on all of them. */
async function pickedMenu(list, x, y) {
  const others = (await api?.otherWindows?.()) || [];
  const n = list.length;
  showMenu([
    { label: tl('{n} tabs selected', { n }), disabled: true },
    '-',
    { label: tl('Move {n} tabs to new window', { n }), run: () => moveTabs(list, { newWindow: true }), disabled: n >= tabs.length || library.isPrivate() },
    ...(library.isPrivate() ? [] : others.map((w) => ({ label: tl('Move {n} tabs to window: {title}', { n, title: short(w.title || tl('New Tab'), 40) }), run: () => moveTabs(list, { window: w.id }) }))),
    { label: tl('Add {n} tabs to Favorites', { n }), run: () => { for (const t of list) if (/^https?:/.test(t.url) && !bookmarks.find(t.url)) bookmarks.add(t.url, t.title || hostOf(t.url)); toast(tl('Added to Favorites')); }, disabled: !list.some((t) => /^https?:/.test(t.url)) },
    '-',
    { label: tl('Close {n} tabs', { n }), key: 'Ctrl+W', run: () => closePicked(list) },
    { label: tl('Deselect tabs'), key: 'Esc', run: () => clearPicked() },
  ], x, y);
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && picked.size && !tabDrag.on && clearPicked()) sfx.play('tick'); });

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
  if (!el || e.target.closest('button, .x')) return;
  const t = tabs.find((x) => String(x.id) === el.dataset.id);
  if (!t) return;
  const r = el.getBoundingClientRect();
  // on the address being edited a press selects text: it turns into a tab drag only when the selected
  // address itself is dragged (dragstart below) or the pointer leaves the bar (AD4)
  const text = el.classList.contains('editing') && !!e.target.closest('input');
  Object.assign(tabDrag, { t, el, startX: e.clientX, startY: e.clientY, grabX: e.clientX - r.left, on: false, out: false, pointer: e.pointerId, text, grab: false, watching: false });
  // from the press on, pages ignore the mouse: a <webview> under the pointer would take the moves and
  // the release (pointer capture doesn't reach across it), and the drop would never happen
  document.body.classList.add('tab-pressed');
});
// a press on a tab never becomes a native drag (it would cancel the tab drag): dragging the selected address
// drags the tab, not its text. The lock still drags the link out (a press on it doesn't start a tab drag).
$('#tabs').addEventListener('dragstart', (e) => { if (!tabDrag.t) return; e.preventDefault(); if (tabDrag.text) tabDrag.grab = true; });
// the dragged tab keeps the pointer: without the capture the moves stop at the window's edge and the release is never seen
addEventListener('lostpointercapture', (e) => {
  const d = tabDrag;
  if (d.t && d.on && e.pointerId === d.pointer && e.target === d.el) { try { d.el.setPointerCapture(e.pointerId); } catch { /* released for good */ } }
}, true);

/** Runs a change of the tabs' order and lets the tabs that moved slide to their new place (skip: the dragged one). */
function slideTabs(change, skip) {
  const els = $$('#tabs .tab:not(.leaving)').filter((el) => el !== skip);
  const before = new Map(els.map((el) => [el, el.getBoundingClientRect().left]));
  const moved = change();
  if (!moved || matchMedia('(prefers-reduced-motion: reduce)').matches) return moved;
  for (const el of els) {
    el.style.transition = 'none'; el.style.transform = 'none';
    const dx = before.get(el) - el.getBoundingClientRect().left;
    el.style.transform = dx ? `translateX(${dx}px)` : '';
  }
  $('#tabs').getBoundingClientRect(); // the starting point is applied before the slide begins
  for (const el of els) { el.style.transition = ''; el.style.transform = ''; }
  return moved;
}

addEventListener('pointermove', (e) => {
  const d = tabDrag;
  if (!d.t || e.pointerId !== d.pointer) return;
  if (d.on && e.buttons === 0) { endTabDrag(e, true); return; } // released where the window couldn't see it: the tab goes back
  if (!d.on) {
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_START) return;
    if (d.text && !d.grab) { const s = $('#tabs').getBoundingClientRect(); if (e.clientY >= s.top - DETACH && e.clientY <= s.bottom + DETACH) return; } // still selecting text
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
  if (out !== d.out) {
    d.out = out; d.el.classList.toggle('detaching', out); showGhost(out ? d.t : null);
    // outside: main follows the cursor so another window can show where the tab would go in, and carries the label
    // between windows. It keeps watching until the drag ends (coming back in and out doesn't start over).
    if (out && !d.watching) api?.tabDragWatch?.(d.watching = { title: d.t.title || hostOf(d.t.url), url: d.t.url, count: pickedTabs(d.t).length, icon: d.t.favicon || '', dark: document.documentElement.dataset.theme === 'dark' });
  }
  if (out) moveGhost(e.clientX, e.clientY);
  if (!out) {
    // reorder: the tab goes to the pointer's position
    // pinned only among pinned; the others only after them
    if (slideTabs(() => placeTab(d.t, tabDropIndex(e.clientX, d.el)) && (render(), true), d.el)) {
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
  const n = pickedTabs(t).length;
  ghostEl.innerHTML = `<span class="tfav">${favHtml(t).html}</span><span class="title">${escapeHtml(t.title || hostOf(t.url))}</span>${n > 1 ? `<span class="ghost-n">${n}</span>` : ''}`;
  document.body.appendChild(ghostEl);
}
function moveGhost(x, y) { if (ghostEl) ghostEl.style.transform = `translate(${x - 24}px, ${y - 18}px)`; }

/** After dragging one tab of a selection: the others come next to it, in their order. */
function gatherAround(t, group) {
  const before = group.slice(0, group.indexOf(t)), after = group.slice(group.indexOf(t) + 1);
  for (const x of [...before, ...after]) tabs.splice(tabs.indexOf(x), 1);
  const i = tabs.indexOf(t);
  tabs.splice(i, 1, ...before, t, ...after);
  render();
}

function endTabDrag(e, cancel = false) {
  const d = tabDrag;
  if (!d.t || (e && e.pointerId !== d.pointer)) return;
  if (d.watching) { d.watching = false; api?.tabDragWatch?.(null); } // whatever happens next, the label and the other window's gap go away
  document.body.classList.remove('tab-pressed');
  const { t, el, on, out } = d;
  tabDrag.t = null;
  tabDrag.on = false;
  if (!on) return;
  showGhost(null);
  tabDrag.justDragged = true; // the "click" that comes next doesn't start editing the address
  pendingClear = false; // a dragged selection stays selected
  setTimeout(() => { tabDrag.justDragged = false; }, 0);
  el.classList.remove('dragging', 'detaching');
  document.body.classList.remove('tab-dragging');
  el.style.transform = '';
  const group = pickedTabs(t);
  if (cancel || !out) {
    if (!cancel && group.length > 1) gatherAround(t, group);
    if (t.pinned) library.savePinned();
    library.onTabsChanged();
    return;
  }
  // dropped where the cursor is (main reads it): another window's bar, or a new window there
  moveTabs(group, { cursor: true, allowNew: group.length < tabs.length });
}
addEventListener('pointerup', (e) => endTabDrag(e));
addEventListener('pointercancel', (e) => endTabDrag(e, true));
addEventListener('click', (e) => { if (tabDrag.justDragged && e.target.closest?.('#tabs')) { e.stopPropagation(); e.preventDefault(); } }, true);
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !tabDrag.on || !tabDrag.t) return;
  e.stopPropagation();
  document.body.classList.remove('tab-pressed');
  if (tabDrag.watching) { tabDrag.watching = false; api?.tabDragWatch?.(null); }
  const { el } = tabDrag;
  tabDrag.t = null;
  tabDrag.on = false;
  showGhost(null);
  library.onTabsChanged();
  el.classList.remove('dragging', 'detaching');
  document.body.classList.remove('tab-dragging');
  el.style.transform = '';
}, true);

/* ───────────── A tab from another window (D13) ─────────────
   While it's dragged over this window's bar, the tabs open a gap where it would go in and a label
   follows the cursor; when it arrives, it drops into the gap with a small bounce. */
let hintEl = null, hintGap = null;
function clearDropHint() {
  hintGap?.classList.remove('drop-gap', 'drop-gap-end');
  hintGap = null;
  if (hintEl) { const el = hintEl; hintEl = null; el.classList.remove('show'); setTimeout(() => el.remove(), 160); }
}
function showDropHint(info) {
  if (!info || !Number.isFinite(info.x) || !Number.isFinite(info.y) || library.isPrivate()) { clearDropHint(); return; }
  const els = $$('#tabs .tab:not(.leaving)');
  const i = tabDropIndex(info.x);
  const gapEl = i < els.length ? els[i] : els[els.length - 1];
  const cls = i < els.length ? 'drop-gap' : 'drop-gap-end';
  if (gapEl !== hintGap || !gapEl?.classList.contains(cls)) {
    hintGap?.classList.remove('drop-gap', 'drop-gap-end');
    gapEl?.classList.add(cls);
    hintGap = gapEl;
  }
  if (!hintEl) {
    hintEl = document.createElement('div');
    hintEl.id = 'tab-ghost-in';
    hintEl.className = 'glass';
    const n = info.count > 1 ? `<span class="ghost-n">${info.count}</span>` : '';
    hintEl.innerHTML = `<span class="tfav">${/^https?:/.test(info.url) ? siteIcon(info.url) : icon('globe')}</span><span class="title">${escapeHtml(info.title || hostOf(info.url))}</span>${n}`;
    document.body.appendChild(hintEl);
    requestAnimationFrame(() => hintEl?.classList.add('show'));
    sfx.play('tick');
  }
  hintEl.style.transform = `translate(${info.x - 24}px, ${info.y - 18}px)`;
}
api?.on('tab:drag-over', showDropHint);
// Alt+Tab mid-drag took the mouse from this window (main sees it, tab:drag-watch): the tab goes back
api?.on('tab:drag-cancel', () => { if (tabDrag.t && tabDrag.on) endTabDrag(null, true); });
/** The arriving tab drops in (called by tab:adopt in app.js). */
function tabArrived(t) {
  clearDropHint();
  requestAnimationFrame(() => {
    const el = $(`#tabs .tab[data-id="${t.id}"]`);
    if (!el) return;
    el.classList.add('arriving');
    el.addEventListener('animationend', () => el.classList.remove('arriving'), { once: true });
  });
}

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
const ownLink = (dt) => [...(dt?.types || [])].includes('application/x-kona-tab'); // dragged from a Kona tab's lock
const acceptsDrop = (dt) => !tabDrag.on && [...(dt?.types || [])].some((x) => x === 'text/uri-list' || x === 'text/plain');
function markDrop(el, mode) {
  if (linkDrop.el === el && linkDrop.mode === mode) return;
  linkDrop.el?.classList.remove('drop-into', 'drop-before', 'drop-after');
  Object.assign(linkDrop, { el, mode });
  el?.classList.add(`drop-${mode}`);
}
/** Where the link lands: { t, into } (open in the tab) or { index } (new tab there). */
function linkDropTarget(x, own = false) {
  const els = $$('#tabs .tab:not(.leaving)');
  if (els.length && x < els[0].getBoundingClientRect().left) return { el: els[0], mode: 'before', index: 0 };
  for (const [i, el] of els.entries()) {
    const r = el.getBoundingClientRect();
    if (x < r.left || x > r.right) continue;
    const t = tabs.find((o) => String(o.id) === el.dataset.id);
    const edge = own ? r.width / 2 : Math.min(14, r.width * 0.2); // a Kona tab's link always becomes a new tab
    if (x < r.left + edge) return { el, mode: 'before', index: i };
    if (x >= r.right - edge) return { el, mode: 'after', index: i + 1 };
    return { el, mode: 'into', t };
  }
  const last = els[els.length - 1];
  return { el: last, mode: 'after', index: els.length };
}
// the whole top bar takes the drop, not only the tab strip
$('#toolbar').addEventListener('dragover', (e) => {
  if (!acceptsDrop(e.dataTransfer)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'link';
  const d = linkDropTarget(e.clientX, ownLink(e.dataTransfer));
  markDrop(d.el, d.mode);
});
$('#toolbar').addEventListener('dragleave', (e) => { if (!e.currentTarget.contains(e.relatedTarget)) markDrop(null, null); });
$('#toolbar').addEventListener('drop', (e) => {
  if (!acceptsDrop(e.dataTransfer)) return;
  e.preventDefault();
  markDrop(null, null);
  const url = droppedUrl(e.dataTransfer);
  if (!url) return;
  const d = linkDropTarget(e.clientX, ownLink(e.dataTransfer));
  if (d.t) { activate(d.t.id); navigate(d.t, url); return; }
  const t = makeTab(url, { index: d.index });
  sfx.play('tabOpen');
  activate(t.id);
});
