'use strict';
// Sidebar: tabs of the current set, private window, tab groups and library
// (favorites, reading list, history) in subviews.

const sb = {
  view: null,            // open subview: 'bookmarks' | 'reading' | 'notes' | 'downloads' | 'history' | 'guide' | null
  editing: null,         // { kind: 'group'|'bookmark'|'newgroup'|'newfolder'|'note', id }
  openFolders: new Set(), // open favorite folders (closed by default)
  drag: null,            // id of the favorite/folder being dragged
  readingFilter: 'unread',
  historyQuery: '',
  pending: false,
};
const sidebarOpen = () => document.body.classList.contains('sidebar-open');

/* ───────────── Drawing (batched into a frame, only with the menu open) ───────────── */
function renderSidebar() {
  if (sb.pending) return;
  sb.pending = true;
  requestAnimationFrame(() => {
    sb.pending = false;
    if (!sidebarOpen()) return; // draws when opening
    renderMain();
    if (sb.view) renderSub();
  });
}

function tabRows() {
  const rows = tabs.map((t) => `
    <div class="sb-tab${t.id === activeId ? ' active' : ''}${t.suspended ? ' suspended' : ''}" data-tab="${t.id}" title="${escapeHtml(tabTitle(t) + (t.suspended ? `\n${suspendedNote(t)}` : ''))}">
      <span class="sb-fav">${favHtml(t).html}</span>
      <span class="sb-tab-title">${escapeHtml(tabTitle(t))}</span>
      <button class="sb-act" data-act="close-tab" title="${tl('Close tab')}">${icon('x')}</button>
    </div>`).join('');
  return `<div class="sb-tabs">${rows}<button class="sb-tab new" data-act="new-tab">${icon('plus')}<span class="sb-tab-title">${tl('New tab')}</span></button></div>`;
}

function setRow({ key, ic, label, count, actions = '' }) {
  const current = library.currentKey() === key;
  const editing = sb.editing?.kind === 'group' && sb.editing.id === key;
  const name = editing
    ? `<input class="sb-edit" data-edit="group" value="${escapeHtml(label)}" maxlength="40" spellcheck="false" />`
    : `<span class="sb-label">${escapeHtml(label)}</span>`;
  return `<div class="sb-item set${current ? ' active' : ''}" data-set="${key}" role="button">
      <span data-icon="${ic}">${icon(ic)}</span>${name}
      ${count != null && !editing ? `<span class="sb-badge">${count}</span>` : ''}${editing ? '' : actions}
    </div>${current ? tabRows() : ''}`;
}

// Repainting the menu (a tab loaded, its title changed…) recreates the inline edit field: the typed
// text, focus and caret move to the new field, and leaving the old field doesn't count as "done".
function keepEditor(render) {
  const old = $('#sidebar .sb-edit');
  const kept = old && { kind: old.dataset.edit, value: old.value, focused: document.activeElement === old, a: old.selectionStart, b: old.selectionEnd };
  const was = sb.rendering; // a repaint may trigger another
  sb.rendering = true;
  try { render(); } finally { sb.rendering = was; }
  const input = $('#sidebar .sb-edit');
  if (!kept || !input || input.dataset.edit !== kept.kind) return;
  input.value = kept.value;
  if (kept.focused) { input.focus(); input.setSelectionRange(kept.a, kept.b); }
}

function renderMain() { keepEditor(renderMainNow); }
function renderMainNow() {
  const d = tabSets.data;
  const nDefault = library.currentKey() === 'default' ? tabs.length : d.default.tabs.length || 1;
  $('#sb-sets').innerHTML =
    (library.isPrivate() ? '' : setRow({ key: 'default', ic: 'tabs', label: tln(nDefault, '{n} Tab', '{n} Tabs') })) +
    setRow({ key: 'private', ic: 'hand', label: tl('Private'), count: library.isPrivate() ? tabs.length : null });

  const groupActions = `<span class="sb-acts">
      <button class="sb-act" data-act="rename-group" title="${tl('Rename')}">${icon('pencil')}</button>
      <button class="sb-act" data-act="delete-group" title="${tl('Delete group')}">${icon('x')}</button></span>`;
  $('#sb-groups').innerHTML = d.groups.map((g) => setRow({
    key: g.id, ic: 'folder', label: g.name,
    count: library.currentKey() === g.id ? tabs.length : g.tabs.length, actions: groupActions,
  })).join('') + (sb.editing?.kind === 'newgroup'
    ? `<div class="sb-item"><span data-icon="folder">${icon('folder')}</span><input class="sb-edit" data-edit="newgroup" placeholder="${tl('Group name')}" maxlength="40" spellcheck="false" /></div>`
    : `<button class="sb-item muted" data-act="new-group"><span data-icon="plus">${icon('plus')}</span><span class="sb-label">${tl('New Tab Group')}</span></button>`);

  $('#sb-bm-count').textContent = bookmarks.count() || '';
  $('#sb-rl-count').textContent = readingList.unread() || '';
  $('#sb-note-count').textContent = notes.items.length || '';
  $('#sb-price-count').textContent = watchList().length || '';
  $('#sb-dl-count').textContent = downloadsList.active().length || '';
  focusEditor();
}

function focusEditor() {
  const input = $('#sidebar .sb-edit');
  if (input && document.activeElement !== input) { input.focus(); input.select(); }
}

/* ───────────── Subviews ───────────── */
const SUBVIEWS = {
  bookmarks: { title: /*i18n*/'Favorites', action: /*i18n*/'Add this page to Favorites' },
  reading: { title: /*i18n*/'Reading List', action: /*i18n*/'Save this page to Reading List' },
  notes: { title: /*i18n*/'Highlights', action: /*i18n*/'Highlight the selected text' },
  prices: { title: /*i18n*/'Tracked prices', action: null },
  downloads: { title: /*i18n*/'Downloads', action: null },
  history: { title: /*i18n*/'History', action: null },
  guide: { title: /*i18n*/'Style guide', action: null }, // no row in the main view: opened from a page's menu or ">"
};

function openSidebarView(view) {
  if (!sidebarOpen()) toggleSidebar(true);
  sb.view = view;
  sb.editing = null;
  leaveGuide();
  const v = SUBVIEWS[view];
  $('#sb-subtitle').textContent = tl(v.title);
  $('#sb-subaction').hidden = !v.action;
  $('#sb-subaction').title = v.action ? tl(v.action) : '';
  $('#sb-tools').innerHTML = view === 'bookmarks'
    ? `<div class="sb-bm-tools"><button class="btn-link" data-act="new-folder">${icon('plus')}${tl('New folder')}</button></div>`
    : view === 'reading'
    ? `<div class="seg mini" id="rl-filter"><button data-f="unread">${tl('Unread')}</button><button data-f="all">${tl('All')}</button></div>`
    : view === 'notes'
    ? `<input class="sb-search" id="note-q" placeholder="${tl('Search highlights')}" spellcheck="false" value="${escapeHtml(noteUi.query)}" />`
    : view === 'history'
      ? `<input class="sb-search" id="hist-q" placeholder="${tl('Search history')}" spellcheck="false" value="${escapeHtml(sb.historyQuery)}" />`
    : view === 'guide'
      ? `<div class="sb-bm-tools"><button class="btn-link" data-act="guide-refresh">${icon('reload')}${tl('Refresh')}</button></div>`
      : '';
  $('#sb-subfoot').innerHTML = view === 'history' ? `<button class="btn-secondary wide" data-act="clear-history">${tl('Clear history…')}</button>`
    : view === 'downloads' ? `<button class="btn-secondary wide" data-act="clear-downloads">${tl('Clear list')}</button>`
    : view === 'guide' ? `<button class="btn-secondary wide" data-act="guide-css" hidden>${tl('Copy all as CSS')}</button>` : '';
  $('#sidebar').classList.add('sub-open');
  renderSub();
  if (view === 'history') requestAnimationFrame(() => $('#hist-q')?.focus());
}
function closeSidebarView() {
  sb.view = null;
  sb.editing = null;
  leaveGuide();
  $('#sidebar').classList.remove('sub-open');
  renderMain();
}
/** Esc in the menu: closes the editor/subview before closing the menu. Returns true if handled. */
function sidebarEscape() {
  if (sb.editing) { sb.editing = null; renderSidebar(); return true; }
  if (sb.view) { closeSidebarView(); return true; }
  return false;
}

// the site icon, as on the new tab (bundled icon, the site's large icon, favicon and, with none, the initial)
const siteRowIcon = (url) => `<span class="sb-fav">${siteIcon(url)}</span>`;

function renderSub() { keepEditor(renderSubNow); }
function renderSubNow() {
  const list = $('#sb-list');
  if (sb.view === 'bookmarks') {
    const newFolder = sb.editing?.kind === 'newfolder'
      ? `<div class="sb-row bm-folder" style="--depth:0"><span class="sb-chev"></span><span class="sb-fav">${icon('folder')}</span>
          <div class="sb-row-text"><input class="sb-edit" data-edit="newfolder" placeholder="${tl('Folder name')}" maxlength="60" spellcheck="false" /></div></div>`
      : '';
    list.innerHTML = bookmarks.list.length || newFolder
      ? bmRows(bookmarks.list, 0) + newFolder + '<div class="bm-end" data-bm-end="1"></div>'
      : empty('star', tl('No favorites yet'), tl('Use the star in the address bar, or press Ctrl+D on a page.'));
  } else if (sb.view === 'reading') {
    $$('#rl-filter button').forEach((b) => b.classList.toggle('on', b.dataset.f === sb.readingFilter));
    const items = sb.readingFilter === 'unread' ? readingList.items.filter((x) => !x.read) : readingList.items;
    list.innerHTML = items.length ? items.map((x) => `
      <div class="sb-row${x.read ? ' read' : ''}" data-rl="${x.id}" data-url="${escapeHtml(x.url)}" title="${escapeHtml(x.url)}">
        <span class="unread-dot"></span>
        <div class="sb-row-text"><b>${escapeHtml(x.title)}</b><span>${escapeHtml(hostOf(x.url))}</span></div>
        <span class="sb-acts">
          <button class="sb-act" data-act="toggle-read" title="${x.read ? tl('Mark as unread') : tl('Mark as read')}">${icon(x.read ? 'glasses' : 'check')}</button>
          <button class="sb-act" data-act="remove-rl" title="${tl('Remove from list')}">${icon('x')}</button>
        </span>
      </div>`).join('')
      : empty('glasses', sb.readingFilter === 'unread' ? tl('All caught up') : tl('Your list is empty'), tl('Save pages to read later with Ctrl+Shift+D.'));
  } else if (sb.view === 'notes') {
    renderNotes(list);
  } else if (sb.view === 'prices') {
    const items = [...watchList()].reverse(); // newest first
    list.innerHTML = items.length ? items.map((w) => `
      <div class="sb-row" data-price="${escapeHtml(w.url)}" data-url="${escapeHtml(w.url)}" title="${escapeHtml(w.url)}">
        ${siteRowIcon(w.url)}
        <div class="sb-row-text"><b>${escapeHtml(w.title)}</b><span>${escapeHtml(fmtPrice(w.price, w.currency))}${w.price < w.start ? ` · ↓ ${escapeHtml(fmtPrice(w.start, w.currency))}` : ''} · ${escapeHtml(hostOf(w.url))}</span>${w.failed ? `<span class="sb-price-warn">${escapeHtml(priceWarning(w))}</span>` : ''}</div>
        <span class="sb-acts"><button class="sb-act" data-act="remove-price" title="${tl('Stop tracking')}">${icon('x')}</button></span>
      </div>`).join('')
      : empty('tag', tl('No tracked prices'), tl('On a product page, right-click and choose Track price, or click the tag in the address bar, to be notified when the price drops.'));
  } else if (sb.view === 'history') {
    renderHistory(list);
  } else if (sb.view === 'downloads') {
    renderDownloads(list);
  } else if (sb.view === 'guide') {
    drawGuide();
  }
}

/** Rows of the favorites tree: folders open and close; everything can be dragged. */
function bmRows(items, depth) {
  return items.map((b) => {
    const editing = sb.editing?.kind === 'bookmark' && sb.editing.id === b.id;
    const name = editing
      ? `<input class="sb-edit" data-edit="bookmark" value="${escapeHtml(b.title)}" maxlength="80" spellcheck="false" />`
      : null;
    if (b.folder) {
      const open = sb.openFolders.has(b.id);
      const n = bookmarks.count(b.children);
      const head = `<div class="sb-row bm-folder${open ? ' open' : ''}" data-bm="${b.id}" data-folder="1" draggable="${!editing}" style="--depth:${depth}" title="${escapeHtml(b.title)}">
        <span class="sb-chev">${icon('forward')}</span><span class="sb-fav">${icon('folder')}</span>
        <div class="sb-row-text">${name || `<b>${escapeHtml(b.title)}</b>`}</div>
        ${editing ? '' : `${n ? `<span class="sb-badge">${n}</span>` : ''}<span class="sb-acts">
          <button class="sb-act" data-act="rename-bm" title="${tl('Rename')}">${icon('pencil')}</button>
          <button class="sb-act" data-act="remove-folder" title="${tl('Delete folder')}">${icon('x')}</button></span>`}
      </div>`;
      if (!open) return head;
      const inner = b.children.length
        ? bmRows(b.children, depth + 1)
        : `<div class="sb-row bm-empty" data-bm-empty="${b.id}" style="--depth:${depth + 1}">${tl('Empty folder')}</div>`;
      return head + inner;
    }
    return `<div class="sb-row" data-bm="${b.id}" data-url="${escapeHtml(b.url)}" draggable="${!editing}" style="--depth:${depth}" title="${escapeHtml(b.url)}">
        <span class="sb-chev"></span>${siteRowIcon(b.url)}
        <div class="sb-row-text">${name || `<b>${escapeHtml(b.title)}</b><span>${escapeHtml(hostOf(b.url))}</span>`}</div>
        ${editing ? '' : `<span class="sb-acts">
          <button class="sb-act" data-act="rename-bm" title="${tl('Rename')}">${icon('pencil')}</button>
          <button class="sb-act" data-act="remove-bm" title="${tl('Remove from Favorites')}">${icon('x')}</button></span>`}
      </div>`;
  }).join('');
}

const empty = (ic, title, text) => `<div class="sb-empty"><span data-icon="${ic}">${icon(ic)}</span><b>${title}</b><p>${text}</p></div>`;

// dates in the UI language (redone if the language changes)
let dayFmt, timeFmt;
const makeDateFormats = () => {
  dayFmt = new Intl.DateTimeFormat(i18n.locale, { weekday: 'long', month: 'long', day: 'numeric' });
  timeFmt = new Intl.DateTimeFormat(i18n.locale, { hour: 'numeric', minute: '2-digit' });
};
makeDateFormats();
function dayLabel(t) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - d) / 864e5);
  if (diff === 0) return tl('Today');
  if (diff === 1) return tl('Yesterday');
  const s = dayFmt.format(new Date(t));
  return s[0].toUpperCase() + s.slice(1);
}

function renderHistory(list) {
  const q = sb.historyQuery.trim().toLowerCase();
  let items = [...browseHistory.data.visits].sort((a, b) => b.t - a.t);
  if (q) items = items.filter((v) => v.url.toLowerCase().includes(q) || (v.title || '').toLowerCase().includes(q));
  const MAX = 400;
  if (!items.length) {
    list.innerHTML = q ? empty('search', tl('No results'), tl('Nothing in your history matches “{q}”.', { q: escapeHtml(sb.historyQuery) }))
      : empty('clock', tl('No history'), tl('Pages you visit will show up here.'));
    return;
  }
  let html = ''; let lastDay = '';
  for (const v of items.slice(0, MAX)) {
    const day = dayLabel(v.t);
    if (day !== lastDay) { html += `<div class="sb-day">${day}</div>`; lastDay = day; }
    html += `<div class="sb-row" data-hist="${escapeHtml(v.url)}" data-url="${escapeHtml(v.url)}" title="${escapeHtml(v.url)}">
      <span class="sb-time">${timeFmt.format(new Date(v.t))}</span>
      <div class="sb-row-text"><b>${escapeHtml(v.title || hostOf(v.url))}</b><span>${escapeHtml(hostOf(v.url))}</span></div>
      <span class="sb-acts"><button class="sb-act" data-act="remove-hist" title="${tl('Remove from history')}">${icon('x')}</button></span>
    </div>`;
  }
  if (items.length > MAX) html += `<p class="sb-more">${tl('Showing the {n} most recent. Search to find the rest.', { n: MAX })}</p>`;
  list.innerHTML = html;
}

/* ───────────── Interactions ───────────── */
$('#sidebar').addEventListener('click', async (e) => {
  const actBtn = e.target.closest('[data-act]');
  const act = actBtn?.dataset.act;
  const setEl = e.target.closest('[data-set]');
  const tabEl2 = e.target.closest('[data-tab]');
  const row = e.target.closest('.sb-row');
  if (e.target.closest('.sb-edit')) return;

  if (act === 'close-tab') { closeTab(+tabEl2.dataset.tab, { force: true }); return; }
  if (act === 'new-tab') { newTab(); return; }
  if (act === 'new-group') { sb.editing = { kind: 'newgroup' }; renderMain(); return; }
  if (act === 'rename-group') { sb.editing = { kind: 'group', id: setEl.dataset.set }; renderMain(); return; }
  if (act === 'delete-group') { deleteGroup(setEl.dataset.set); return; }
  if (act === 'rename-bm') { sb.editing = { kind: 'bookmark', id: row.dataset.bm }; renderSub(); focusEditor(); return; }
  if (act === 'remove-bm') { bookmarks.remove(row.dataset.bm); toast(tl('Removed from Favorites')); return; }
  if (act === 'remove-folder') { deleteFolder(row.dataset.bm); return; }
  if (act === 'new-folder') { sb.editing = { kind: 'newfolder' }; renderSub(); focusEditor(); return; }
  if (row?.dataset.folder) {
    const id = row.dataset.bm;
    if (sb.openFolders.has(id)) sb.openFolders.delete(id); else sb.openFolders.add(id);
    sfx.play('tick');
    renderSub();
    return;
  }
  if (notesClick(e, act, row) || guideClick(act, actBtn)) return;
  if (act === 'toggle-read') { const x = readingList.items.find((i) => i.id === row.dataset.rl); readingList.setRead(x.id, !x.read); return; }
  if (act === 'remove-rl') { readingList.remove(row.dataset.rl); return; }
  if (act === 'remove-price') { unwatchPrice(row.dataset.price); return; }
  if (act === 'remove-hist') { browseHistory.remove('visit', row.dataset.hist); renderSub(); return; }
  if (act === 'clear-history') { openClearSheet({ historyOnly: true }); return; }

  if (tabEl2) { activate(+tabEl2.dataset.tab); return; }
  if (setEl?.dataset.set === 'private') { if (!library.isPrivate()) api?.newPrivateWindow(); return; }
  if (setEl) { library.switchTo(setEl.dataset.set); return; }
  if (row?.dataset.url) {
    if (row.dataset.rl) readingList.setRead(row.dataset.rl, true);
    if (e.ctrlKey || e.metaKey) newTab(row.dataset.url, false);
    else navigate(active(), row.dataset.url);
    return;
  }
  const viewBtn = e.target.closest('[data-view]');
  if (viewBtn) openSidebarView(viewBtn.dataset.view);
});
// Middle button: opens the item in a new tab
$('#sidebar').addEventListener('auxclick', (e) => {
  const row = e.target.closest('.sb-row');
  if (e.button === 1 && row?.dataset.url) { e.preventDefault(); newTab(row.dataset.url, false); }
});

$('#sb-back').addEventListener('click', closeSidebarView);
$('#sb-subaction').addEventListener('click', () => {
  if (sb.view === 'bookmarks') {
    const t = active();
    if (!t || !/^https?:/.test(t.url)) { toast(tl('Open a page to add it to Favorites')); return; }
    toast(bookmarks.add(t.url, t.title) ? tl('Added to Favorites') : tl('This page is already in Favorites'));
  } else if (sb.view === 'reading') {
    addToReadingList();
  } else if (sb.view === 'notes') {
    highlightSelection();
  }
});
$('#sb-tools').addEventListener('click', (e) => {
  const f = e.target.closest('[data-f]');
  if (f) { sb.readingFilter = f.dataset.f; renderSub(); }
});
$('#sb-tools').addEventListener('input', (e) => {
  if (e.target.id === 'hist-q') { sb.historyQuery = e.target.value; renderSub(); }
  if (e.target.id === 'note-q') { noteUi.query = e.target.value; renderSub(); }
});
$('#sb-subfoot').addEventListener('click', (e) => {
  if (e.target.closest('[data-act="clear-history"]')) openClearSheet({ historyOnly: true });
  if (e.target.closest('[data-act="clear-downloads"]')) { downloadsList.clear(); sfx.play('close'); }
});

// Inline editing (new group, rename group/favorite): Enter saves, Esc cancels, leaving the field saves
function commitEdit(input) {
  const ed = sb.editing;
  if (!ed) return;
  sb.editing = null;
  const v = input.value.trim();
  if (ed.kind === 'newgroup' && v) {
    const g = tabSets.createGroup(v);
    library.switchTo(g.id);
    toast(tl('Group “{name}” created', { name: g.name }));
  } else if (ed.kind === 'group' && v) {
    tabSets.renameGroup(ed.id, v);
  } else if (ed.kind === 'bookmark' && v) {
    bookmarks.rename(ed.id, v);
  } else if (ed.kind === 'newfolder' && v) {
    bookmarks.addFolder(v);
  } else if (ed.kind === 'note') {
    notes.update(ed.id, { note: v }); // empty: the highlight stays, without a note
    sfx.play('select');
  }
  renderMain();
  if (sb.view) renderSub();
}
$('#sidebar').addEventListener('keydown', (e) => {
  if (!e.target.classList.contains('sb-edit')) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEdit(e.target); } // Shift+Enter: a new line in a note
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); sb.editing = null; renderMain(); if (sb.view) renderSub(); }
});
$('#sidebar').addEventListener('focusout', (e) => {
  if (e.target.classList?.contains('sb-edit') && sb.editing && !sb.rendering) commitEdit(e.target);
});

async function deleteGroup(id) {
  const g = tabSets.group(id);
  if (!g) return;
  const n = library.currentKey() === id ? tabs.length : g.tabs.length;
  const yes = await ask({
    title: tl('Delete the group “{name}”?', { name: g.name }),
    text: n ? tln(n, 'The tab in this group will be closed.', 'All {n} tabs in this group will be closed.') : tl('The group is empty.'),
    ok: tl('Delete group'),
    danger: true,
  });
  if (!yes) return;
  if (library.currentKey() === id) library.switchTo('default');
  tabSets.removeGroup(id);
  renderSidebar();
  toast(tl('Group “{name}” deleted', { name: g.name }));
}

async function deleteFolder(id) {
  const f = bookmarks.get(id);
  if (!f) return;
  const n = bookmarks.count(f.children);
  if (f.children.length) {
    const yes = await ask({
      title: tl('Delete the folder “{name}”?', { name: f.title }),
      text: n ? tln(n, 'The favorite inside it will be deleted too.', 'All {n} favorites inside it will be deleted too.') : tl('The folders inside it will be deleted too.'),
      ok: tl('Delete folder'),
      danger: true,
    });
    if (!yes) return;
  }
  sb.openFolders.delete(id);
  bookmarks.remove(id);
  toast(tl('Folder “{name}” deleted', { name: f.title }));
}

/* ───────────── Dragging favorites (reorder and move between folders) ───────────── */
function dropTarget(e) {
  const end = e.target.closest('[data-bm-end]');
  if (end) return { id: null, where: 'end', el: end };
  const emptyRow = e.target.closest('[data-bm-empty]');
  if (emptyRow) return { id: emptyRow.dataset.bmEmpty, where: 'inside', el: emptyRow };
  const row = e.target.closest('.sb-row[data-bm]');
  if (!row) return null;
  const r = row.getBoundingClientRect();
  const y = (e.clientY - r.top) / r.height;
  const where = row.dataset.folder
    ? (y < 0.28 ? 'before' : y > 0.72 && !row.classList.contains('open') ? 'after' : 'inside')
    : (y < 0.5 ? 'before' : 'after');
  return { id: row.dataset.bm, where, el: row };
}
function clearDropMarks() {
  $$('#sb-list .drop-before, #sb-list .drop-after, #sb-list .drop-inside, #sb-list .drop-end')
    .forEach((el) => el.classList.remove('drop-before', 'drop-after', 'drop-inside', 'drop-end'));
}
let hoverOpenTimer = null;
const sbList = $('#sb-list');
sbList.addEventListener('dragstart', (e) => {
  const row = e.target.closest?.('.sb-row[data-bm]');
  if (sb.view !== 'bookmarks' || !row) return;
  sb.drag = row.dataset.bm;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', row.dataset.url || row.dataset.bm);
  requestAnimationFrame(() => row.classList.add('dragging'));
});
sbList.addEventListener('dragover', (e) => {
  if (!sb.drag) return;
  const t = dropTarget(e);
  clearDropMarks();
  if (!t || (t.id && (t.id === sb.drag || bookmarks.contains(sb.drag, t.id)))) { clearTimeout(hoverOpenTimer); hoverOpenTimer = null; return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  t.el.classList.add(t.where === 'end' ? 'drop-end' : `drop-${t.where}`);
  // holding over a closed folder opens it
  if (t.where === 'inside' && t.el.dataset.folder && !sb.openFolders.has(t.id)) {
    if (hoverOpenTimer?.id !== t.id) {
      clearTimeout(hoverOpenTimer);
      const timer = setTimeout(() => { sb.openFolders.add(t.id); renderSub(); }, 650);
      hoverOpenTimer = timer; hoverOpenTimer.id = t.id;
    }
  } else { clearTimeout(hoverOpenTimer); hoverOpenTimer = null; }
});
sbList.addEventListener('dragleave', (e) => { if (!sbList.contains(e.relatedTarget)) clearDropMarks(); });
sbList.addEventListener('drop', (e) => {
  if (!sb.drag) return;
  e.preventDefault();
  const t = dropTarget(e);
  const id = sb.drag;
  sb.drag = null;
  clearDropMarks();
  clearTimeout(hoverOpenTimer); hoverOpenTimer = null;
  if (!t) return;
  if (t.where === 'inside') sb.openFolders.add(t.id);
  if (bookmarks.move(id, t.id, t.where === 'end' ? null : t.where)) sfx.play('select');
});
sbList.addEventListener('dragend', () => {
  sb.drag = null;
  clearDropMarks();
  clearTimeout(hoverOpenTimer); hoverOpenTimer = null;
  $$('#sb-list .dragging').forEach((el) => el.classList.remove('dragging'));
});

/* ───────────── Clear history / data ───────────── */
function openClearSheet({ historyOnly = false } = {}) {
  $('#clear-title').textContent = historyOnly ? tl('Clear history') : tl('Clear browsing data');
  $('#clear-data').hidden = historyOnly;
  $$('#clear-data input').forEach((c) => { c.checked = c.value === 'history'; });
  openSheet('#clear-sheet');
}
function periodStart(p) {
  const now = Date.now();
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  return { hour: now - 36e5, today: +midnight, '2days': +midnight - 864e5, all: 0 }[p] ?? +midnight;
}
$('#clear-no').addEventListener('click', () => closeSheet('#clear-sheet'));
$('#clear-yes').addEventListener('click', async () => {
  const period = $('#clear-period input:checked')?.value || 'today';
  const historyOnly = $('#clear-data').hidden;
  const what = historyOnly ? ['history'] : $$('#clear-data input:checked').map((c) => c.value);
  closeSheet('#clear-sheet');
  if (what.includes('history')) browseHistory.clearSince(periodStart(period));
  if (what.includes('cookies') || what.includes('cache')) {
    await api?.clearBrowsingData?.(PROFILES.currentProfile().partition, { cookies: what.includes('cookies'), cache: what.includes('cache') });
  }
  renderSidebar();
  toast(historyOnly ? tl('History cleared') : tl('Browsing data cleared'));
});

/* ───────────── Bindings ───────────── */
library.onChange((what) => {
  if (what === 'bookmarks' || what === 'reading') {
    if ($('#start').classList.contains('show')) renderStartContent();
    render(); // the active tab's star
  }
  renderSidebar();
});
new MutationObserver(() => { if (sidebarOpen()) renderSidebar(); else { sb.editing = null; if (typeof leaveGuide !== 'undefined') leaveGuide(); } })
  .observe(document.body, { attributes: true, attributeFilter: ['class'] });

hydrateIcons($('#sidebar'));
renderStartContent();
