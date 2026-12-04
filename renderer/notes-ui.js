'use strict';
// Highlights and notes on pages: a passage of any site marked with a color, with something written about it
// or not. They're kept in the profile (never in private browsing), painted again when the page opens
// (main/features/notes.js) and listed in the sidebar's Highlights view (Alt+N). On the page itself: a small bar
// floats over the text just selected (a color highlights it), and a click on a highlight opens its card.

const NOTE_COLORS = [['yellow', /*i18n*/'Yellow'], ['green', /*i18n*/'Green'], ['blue', /*i18n*/'Blue'], ['pink', /*i18n*/'Pink'], ['purple', /*i18n*/'Purple']];
const noteUi = { query: '', missing: new Set(), color: 'yellow' };
const noteTabId = (t) => { try { return /^https?:/.test(t?.url || '') ? t.wv?.getWebContentsId() ?? null : null; } catch { return null; } };

/** Paints the tab's page with its saved passages; the ones not found get marked as such in the list. */
async function paintNotes(t, retry = true) {
  const id = noteTabId(t);
  if (id == null || !api?.notes) return;
  const list = library.isPrivate() ? [] : notes.forUrl(t.url);
  const missing = await api.notes.paint(id, list) || [];
  list.forEach((n) => noteUi.missing.delete(n.id));
  missing.forEach((m) => noteUi.missing.add(m));
  // shortcut: one more try after 2 s, for pages that fill in their text late; watch the page's changes if sites need more
  if (missing.length && retry) setTimeout(() => paintNotes(t, false), 2000);
  if (t.noteShow && (!missing.includes(t.noteShow) || !retry)) { api.notes.show(id, t.noteShow); t.noteShow = null; }
  if (sb.view === 'notes') renderSidebar();
}

/** Highlights the text selected on the page; with write, the note's field opens right away. */
async function highlightSelection(t = active(), write = false) {
  if (library.isPrivate()) { sfx.play('close'); toast(tl('Highlights aren’t saved in private browsing')); return; }
  const id = noteTabId(t);
  const got = id != null && await api?.notes?.capture(id);
  if (!got) { sfx.play('close'); toast(tl('Select some text on the page first')); return; }
  const n = notes.add({ url: t.url, title: t.title || hostOf(t.url), ...got, color: noteUi.color });
  sfx.play('select');
  closeNoteBar();
  if (!write) return;
  await paintNotes(t, false); // painted first: the card opens next to it
  openNoteCard(t, n.id);
}

function editNote(id) {
  noteUi.query = '';
  openSidebarView('notes');
  sb.editing = { kind: 'note', id };
  renderSub();
  focusEditor();
  $(`#sb-list [data-note="${id}"]`)?.scrollIntoView({ block: 'nearest' });
}

/* ───────────── On the page: the bar over a selection and the card of a highlight ───────────── */
const noteBar = $('#note-bar'), noteCard = $('#note-card');
const colorDots = (on) => NOTE_COLORS.map(([c, name]) => `<button class="note-dot c-${c}${c === on ? ' on' : ''}" data-color="${c}" title="${tl(name)}" aria-label="${tl(name)}"></button>`).join('');
/** Puts a floating panel by a piece of the page (r: in the page's own coordinates), inside the window. */
function placeByPage(el, t, r, above) {
  const wv = t.wv.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  const x = wv.left + r.x + (above ? r.w / 2 - w / 2 : 0);
  let y = above ? wv.top + r.y - h - 10 : wv.top + r.y + r.h + 10;
  if (above && y < wv.top + 6) y = wv.top + r.y + r.h + 10; // no room over the text: under it
  if (!above && y + h > innerHeight - 8) y = wv.top + r.y - h - 10;
  el.style.left = `${Math.round(Math.max(wv.left + 8, Math.min(x, innerWidth - w - 8)))}px`;
  el.style.top = `${Math.round(Math.max(wv.top + 6, Math.min(y, innerHeight - h - 8)))}px`;
}
function closeNoteBar() { noteBar.classList.remove('show'); }
function showNoteBar(t, r) {
  noteBar.innerHTML = `${colorDots(null)}<span class="note-bar-sep"></span><button class="tb small" data-write="1" title="${tl('Add comment…')}">${icon('note')}</button>`;
  noteBar.classList.add('show');
  placeByPage(noteBar, t, r, true);
}
noteBar.addEventListener('mousedown', (e) => e.preventDefault()); // the page keeps its selection
noteBar.addEventListener('click', (e) => {
  const dot = e.target.closest('[data-color]');
  if (dot) { noteUi.color = dot.dataset.color; highlightSelection(active()); }
  else if (e.target.closest('[data-write]')) highlightSelection(active(), true);
});

/** The highlight's card, next to it on the page. Off screen or on another page: the sidebar's editor instead. */
async function openNoteCard(t, id) {
  const n = notes.items.find((x) => x.id === id);
  const r = n && noteTabId(t) != null && t === active() ? await api.notes.rect(noteTabId(t), id) : null;
  if (!r) { if (n) editNote(id); return; }
  closeNoteBar();
  noteCard.dataset.note = id;
  noteCard.innerHTML = `<textarea rows="3" maxlength="2000" spellcheck="false" placeholder="${tl('Write a comment…')}" aria-label="${tl('Write a comment')}">${escapeHtml(n.note || '')}</textarea>
    <div class="note-card-foot"><div class="note-colors">${colorDots(n.color)}</div>
      <button class="tb small" data-remove="1" title="${tl('Remove highlight')}">${icon('trash')}</button></div>`;
  noteCard.classList.add('show');
  placeByPage(noteCard, t, r, false);
  sfx.play('open');
  const area = $('textarea', noteCard);
  area.focus(); area.setSelectionRange(area.value.length, area.value.length);
}
/** Closes the card; what was written is kept unless told otherwise (Esc). */
function closeNoteCard(save = true) {
  if (!noteCard.classList.contains('show')) return;
  noteCard.classList.remove('show');
  const id = noteCard.dataset.note, n = notes.items.find((x) => x.id === id), v = $('textarea', noteCard)?.value.trim() ?? '';
  if (save && n && v !== (n.note || '')) notes.update(id, { note: v });
  sfx.play(save ? 'select' : 'close');
  active()?.wv?.focus();
}
noteCard.addEventListener('click', (e) => {
  const id = noteCard.dataset.note;
  const dot = e.target.closest('[data-color]');
  if (dot) {
    noteUi.color = dot.dataset.color;
    notes.update(id, { color: noteUi.color });
    $$('.note-dot', noteCard).forEach((d) => d.classList.toggle('on', d === dot));
    sfx.play('tick');
  } else if (e.target.closest('[data-remove]')) {
    noteCard.classList.remove('show');
    notes.remove(id); noteUi.missing.delete(id);
    sfx.play('close'); toast(tl('Highlight removed'));
    active()?.wv?.focus();
  }
});
noteCard.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeNoteCard(false); }
  else if (e.key === 'Enter' && !e.shiftKey && e.target.matches('textarea')) { e.preventDefault(); closeNoteCard(); }
});
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#note-card')) closeNoteCard(); if (!e.target.closest('#note-bar')) closeNoteBar(); }, true);
addEventListener('resize', () => { closeNoteCard(); closeNoteBar(); });
api?.on('page:mousedown', () => { closeNoteCard(); closeNoteBar(); });
api?.on('notes:page', ({ id, sel, hit }) => {
  const t = active();
  if (!t || noteTabId(t) !== id || library.isPrivate()) return;
  if (sel) showNoteBar(t, sel); else closeNoteBar();
  if (hit) openNoteCard(t, hit); else if (!sel) closeNoteCard();
});

/** Goes to the passage: on the open page it scrolls there; otherwise the page opens first. */
function openNote(n, newTabToo = false) {
  const t = active();
  if (!newTabToo && t && noteTabId(t) != null && notes.samePage(t.url, n.url)) { api.notes.show(noteTabId(t), n.id); return; }
  const target = newTabToo ? newTab(n.url, false) || active() : t;
  if (target) target.noteShow = n.id;
  if (!newTabToo) navigate(t, n.url);
}

/** Alt+N: the sidebar on the Highlights view; again, it closes. */
function toggleNotes() {
  if (sidebarOpen() && sb.view === 'notes') { toggleSidebar(false); return; }
  openSidebarView('notes');
  requestAnimationFrame(() => ($('#sb-list .sb-row') || $('#note-q'))?.focus());
}

function renderNotes(list) {
  const q = noteUi.query.trim().toLowerCase();
  const items = notes.items.filter((n) => !q || [n.text, n.note, n.title, n.url].some((s) => (s || '').toLowerCase().includes(q)));
  if (!items.length) {
    list.innerHTML = q ? empty('search', tl('No results'), tl('No highlight or comment matches “{q}”.', { q: escapeHtml(noteUi.query) }))
      : empty('note', tl('No highlights yet'), tl('Select text on a page, right-click it and choose Highlight or Add comment.'));
    return;
  }
  const here = active()?.url || '';
  let html = ''; let last = null;
  for (const n of items) {
    const key = notes.pageOf(n.url);
    if (key !== last) { html += `<div class="sb-day note-site" title="${escapeHtml(n.url)}">${siteRowIcon(n.url)}<span>${escapeHtml(n.title || hostOf(n.url))}</span></div>`; last = key; }
    const editing = sb.editing?.kind === 'note' && sb.editing.id === n.id;
    const lost = noteUi.missing.has(n.id) && notes.samePage(here, n.url);
    html += `<div class="sb-row note c-${n.color}${lost ? ' lost' : ''}" data-note="${n.id}" tabindex="-1" role="button">
      <div class="sb-row-text"><q><span>${escapeHtml(n.text)}</span></q>
        ${editing ? `<textarea class="sb-edit" data-edit="note" rows="3" maxlength="2000" spellcheck="false" placeholder="${tl('Write a comment…')}">${escapeHtml(n.note || '')}</textarea>
          <div class="note-colors">${colorDots(n.color)}</div>`
        : n.note ? `<p>${escapeHtml(n.note)}</p>` : ''}
        <small>${lost ? tl('Not found on this page') : dayLabel(n.t)}</small></div>
      ${editing ? '' : `<span class="sb-acts">
        <button class="sb-act" data-act="edit-note" title="${n.note ? tl('Edit comment') : tl('Write a comment')}">${icon('pencil')}</button>
        <button class="sb-act" data-act="remove-note" title="${tl('Remove highlight')}">${icon('x')}</button></span>`}
    </div>`;
  }
  list.innerHTML = html;
}

/** Clicks inside the Highlights view. Returns true if it was one of them. */
function notesClick(e, act, row) {
  if (sb.view !== 'notes') return false;
  const dot = e.target.closest('[data-color]');
  const id = row?.dataset.note;
  if (dot && id) { noteUi.color = dot.dataset.color; notes.update(id, { color: noteUi.color }); sfx.play('tick'); return true; }
  if (!id) return false;
  if (act === 'edit-note') { sb.editing = { kind: 'note', id }; renderSub(); focusEditor(); return true; }
  if (act === 'remove-note') { notes.remove(id); noteUi.missing.delete(id); sfx.play('close'); toast(tl('Highlight removed')); return true; }
  const n = notes.items.find((x) => x.id === id);
  if (n) openNote(n, e.ctrlKey || e.metaKey);
  return true;
}
// a click on a color keeps the caret in the note being written
$('#sb-list').addEventListener('mousedown', (e) => { if (e.target.closest('[data-color]')) e.preventDefault(); });

library.onChange((what) => {
  if (what !== 'notes' && what !== 'profile') return;
  tabs.forEach((t) => { if (t.wv) paintNotes(t, false); });
});
