'use strict';
// Library (per profile): favorites, reading list, tab groups/session and private mode.
// Loads before app.js: only data and functions here; nothing runs that depends on app.js.

// The sites that show up most on other browsers' favorites bars (international versions)
const DEFAULT_BOOKMARKS = [
  ['YouTube', 'https://www.youtube.com'],
  ['Gmail', 'https://mail.google.com'],
  ['Amazon', 'https://www.amazon.com'],
  ['Reddit', 'https://www.reddit.com'],
  ['Netflix', 'https://www.netflix.com'],
  ['Instagram', 'https://www.instagram.com'],
  ['WhatsApp', 'https://web.whatsapp.com'],
  ['Wikipedia', 'https://en.wikipedia.org'],
  ['ChatGPT', 'https://chatgpt.com'],
  ['Spotify', 'https://open.spotify.com'],
];
// Old default lists: profiles that never touched them get the new one
const OLD_DEFAULT_URLS = [
  ['https://pt.wikipedia.org', 'https://github.com', 'https://www.youtube.com', 'https://developer.mozilla.org',
    'https://www.figma.com', 'https://news.ycombinator.com', 'https://www.electronjs.org', 'https://www.openstreetmap.org'],
  ['https://www.youtube.com', 'https://mail.google.com', 'https://www.amazon.com.br', 'https://www.mercadolivre.com.br',
    'https://www.netflix.com', 'https://www.instagram.com', 'https://web.whatsapp.com', 'https://pt.wikipedia.org',
    'https://chatgpt.com', 'https://open.spotify.com'],
].map((l) => l.join(' '));

// Old internal addresses (before the translation) that may still be in saved sessions
const LEGACY_URLS = { 'kona://inicio': 'kona://start', 'kona://configuracoes': 'kona://settings' };

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const readJSON = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const writeJSON = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };
const sameUrl = (a, b) => a.replace(/\/$/, '') === b.replace(/\/$/, '');
/* ───────────── Favorites ─────────────
   Tree: each item is a favorite { id, title, url } or a folder { id, title, folder: true, children: [] }.
   The old lists (without folders) are already a valid tree. */
const bookmarks = {
  list: [],
  load() {
    let saved = readJSON(profileKey('bookmarks'));
    if (Array.isArray(saved) && !saved.some((b) => b.folder) && OLD_DEFAULT_URLS.includes(saved.map((b) => b.url).join(' '))) saved = null;
    this.list = Array.isArray(saved) ? saved : this.defaults();
    if (!saved) this.save();
  },
  defaults() { return DEFAULT_BOOKMARKS.map(([title, url]) => ({ id: uid(), title, url })); },
  /** List still untouched (the current default or one of the old ones)? */
  isDefaultList(list = this.list) {
    if (list.some((b) => b.folder)) return false;
    const urls = list.map((b) => b.url).join(' ');
    return OLD_DEFAULT_URLS.includes(urls) || urls === DEFAULT_BOOKMARKS.map(([, u]) => u).join(' ');
  },
  save() { writeJSON(profileKey('bookmarks'), this.list); library.changed('bookmarks'); },

  /** Walks the tree: fn(item, parentList, depth). */
  walk(fn, list = this.list, depth = 0) {
    for (const b of list) {
      if (fn(b, list, depth) === false) return false;
      if (b.folder && this.walk(fn, b.children, depth + 1) === false) return false;
    }
    return true;
  },
  /** { item, parent (list containing it) } by id. */
  locate(id) {
    let hit = null;
    this.walk((b, parent) => { if (b.id === id) { hit = { item: b, parent }; return false; } return true; });
    return hit;
  },
  get(id) { return this.locate(id)?.item || null; },
  /** Every favorite (without the folders), in order. */
  all(list = this.list) { const out = []; this.walk((b) => { if (!b.folder) out.push(b); }, list); return out; },
  count(list = this.list) { return this.all(list).length; },
  find(url) { return this.all().find((b) => sameUrl(b.url, url)); },

  add(url, title) {
    if (this.find(url)) return false;
    this.list.push({ id: uid(), url, title: title || url });
    this.save();
    return true;
  },
  addFolder(title, parentId = null) {
    const f = { id: uid(), title: (title || '').trim().slice(0, 60) || tl('New folder'), folder: true, children: [] };
    const target = parentId ? this.get(parentId)?.children : this.list;
    (target || this.list).push(f);
    this.save();
    return f;
  },
  remove(id) {
    const hit = this.locate(id);
    if (!hit) return;
    hit.parent.splice(hit.parent.indexOf(hit.item), 1);
    this.save();
  },
  rename(id, title) { const b = this.get(id); if (b && title.trim()) { b.title = title.trim(); this.save(); } },
  /** Does folder `ancestorId` contain `id` (or is it the same)? Prevents moving a folder into itself. */
  contains(ancestorId, id) {
    const a = this.get(ancestorId);
    if (!a) return false;
    if (a.id === id) return true;
    let found = false;
    if (a.folder) this.walk((b) => { if (b.id === id) { found = true; return false; } return true; }, a.children);
    return found;
  },
  /**
   * Moves an item: into a folder (where = 'inside', at the end) or before/after another
   * item (where = 'before' | 'after'). targetId null = end of the main list.
   */
  move(id, targetId, where) {
    if (id === targetId) return false;
    const src = this.locate(id);
    if (!src) return false;
    if (targetId && src.item.folder && this.contains(id, targetId)) return false;
    src.parent.splice(src.parent.indexOf(src.item), 1);
    if (!targetId) this.list.push(src.item);
    else {
      const dst = this.locate(targetId);
      if (!dst) { src.parent.push(src.item); return false; }
      if (where === 'inside' && dst.item.folder) dst.item.children.push(src.item);
      else dst.parent.splice(dst.parent.indexOf(dst.item) + (where === 'after' ? 1 : 0), 0, src.item);
    }
    this.save();
    return true;
  },
  /** Replaces the whole list (import). */
  replace(list) { this.list = list; this.save(); },
  /**
   * Imported favorites: replace Kona's default list; in an already customized list, they go
   * at the end, without repeating addresses (folders that would end up empty are skipped). Returns how many went in.
   */
  importTree(tree) {
    if (this.isDefaultList()) { this.replace(tree); return this.count(tree); }
    const have = new Set(this.all().map((b) => b.url.replace(/\/$/, '')));
    const prune = (list) => list.map((b) => {
      if (!b.folder) return have.has(b.url.replace(/\/$/, '')) ? null : (have.add(b.url.replace(/\/$/, '')), b);
      const children = prune(b.children);
      return children.length ? { ...b, children } : null;
    }).filter(Boolean);
    const fresh = prune(tree);
    this.list.push(...fresh);
    this.save();
    return this.count(fresh);
  },
  /** Toggles the favorite for the address. Returns true if it ended up favorited. */
  toggle(url, title) {
    const b = this.find(url);
    if (b) { this.remove(b.id); return false; }
    this.add(url, title);
    return true;
  },
};

/* ───────────── Downloads (list per profile) ─────────────
   Each item: { key, id (from the main process, only in this session), url, name, path, received, total,
   state: 'progressing' | 'completed' | 'cancelled' | 'interrupted', paused, t, priv }.
   Private-mode ones are kept only in memory. Keeps the 100 most recent. */
const downloadsList = {
  items: [],
  MAX: 100,
  load() {
    const d = readJSON(profileKey('downloads'));
    this.items = Array.isArray(d) ? d : [];
  },
  save() {
    // a download in progress doesn't survive closing Kona: saved as interrupted
    const keep = this.items.filter((x) => !x.priv).slice(0, this.MAX)
      .map((x) => (x.state === 'progressing' ? { ...x, state: 'interrupted', paused: false, id: null }
        // a risky file without a decision doesn't survive closing Kona (it's discarded)
        : x.state === 'dangerous' ? { ...x, state: 'cancelled', id: null } : { ...x, id: null }));
    writeJSON(profileKey('downloads'), keep);
    library.changed('downloads');
  },
  byId(id) { return this.items.find((x) => x.id === id); },
  get(key) { return this.items.find((x) => x.key === key); },
  active() { return this.items.filter((x) => x.state === 'progressing'); },
  add(d, priv) {
    // the same key in every window (they all get the same download notice)
    if (this.get(`dl-${d.id}-${d.start}`)) return;
    this.items.unshift({ key: `dl-${d.id}-${d.start}`, ...d, priv: !!priv, t: d.start || Date.now() });
    if (this.items.length > this.MAX) this.items.length = this.MAX;
    this.save();
  },
  update(d) { const x = this.byId(d.id); if (x) Object.assign(x, d); return x; },
  /** Takes items off the list; one that stopped midway also loses its unfinished file. */
  drop(gone) {
    for (const x of this.items) if (gone(x) && x.state === 'interrupted') api?.downloadCancel(x.key);
    this.items = this.items.filter((x) => !gone(x));
    this.save();
  },
  remove(key) { this.drop((x) => x.key === key); },
  /** Clears the list (finished files stay). The ones in progress continue. */
  clear() { this.drop((x) => x.state !== 'progressing'); },
  dropPrivate() { this.items = this.items.filter((x) => !x.priv); library.changed('downloads'); },
  /** The list changed in another window: reread it, keeping the live state of the ones downloading here. */
  reloadShared() {
    const d = readJSON(profileKey('downloads'));
    const live = new Map(this.items.filter((x) => x.id != null && x.state === 'progressing').map((x) => [x.key, x]));
    const fresh = (Array.isArray(d) ? d : []).map((x) => live.get(x.key) || x);
    const priv = this.items.filter((x) => x.priv);
    this.items = [...priv, ...fresh];
    library.changed('downloads');
  },
};

/* ───────────── Reading list ───────────── */
const readingList = {
  items: [],
  load() { const d = readJSON(profileKey('reading')); this.items = Array.isArray(d) ? d : []; },
  save() { writeJSON(profileKey('reading'), this.items); library.changed('reading'); },
  find(url) { return this.items.find((x) => sameUrl(x.url, url)); },
  add(url, title) {
    const old = this.find(url);
    if (old) this.items = this.items.filter((x) => x !== old);
    this.items.unshift({ id: uid(), url, title: title || url, t: Date.now(), read: false });
    this.save();
  },
  remove(id) { this.items = this.items.filter((x) => x.id !== id); this.save(); },
  setRead(id, read) { const x = this.items.find((i) => i.id === id); if (x) { x.read = read; this.save(); } },
  unread() { return this.items.filter((x) => !x.read).length; },
};

/* ───────────── Highlights and notes on pages ─────────────
   One entry per marked passage: the text, a little of what comes before and after it (to find it again when
   the site changes), the color and what the person wrote. Newest first. */
const notes = {
  items: [],
  load() { const d = readJSON(profileKey('notes')); this.items = Array.isArray(d) ? d : []; },
  save() { writeJSON(profileKey('notes'), this.items); library.changed('notes'); },
  pageOf(url) { return String(url || '').split('#')[0].replace(/\/$/, ''); },
  samePage(a, b) { return this.pageOf(a) === this.pageOf(b); },
  forUrl(url) { return this.items.filter((n) => this.samePage(n.url, url)); },
  add({ url, title, text, before, after, color }) {
    const n = { id: uid(), url, title, text, before, after, color, note: '', t: Date.now() };
    // next to the page's other notes, so the list stays grouped by page
    const i = this.items.findIndex((x) => this.samePage(x.url, url));
    this.items.splice(i < 0 ? 0 : i, 0, n);
    this.save();
    return n;
  },
  update(id, patch) { const n = this.items.find((x) => x.id === id); if (n) { Object.assign(n, patch); this.save(); } },
  remove(id) { this.items = this.items.filter((x) => x.id !== id); this.save(); },
};

/* ───────────── Pinned tabs ─────────────
   The same in every window and every group (as in Safari), outside private mode.
   Each one: { id, url, title }. The address follows the tab's navigation. */
const pinnedTabs = {
  list: [],
  load() {
    const d = readJSON(profileKey('pinned'));
    this.list = Array.isArray(d) ? d.filter((p) => p && typeof p.id === 'string' && typeof p.url === 'string').slice(0, 50) : [];
  },
  save() { writeJSON(profileKey('pinned'), this.list); },
  get(id) { return this.list.find((p) => p.id === id); },
};

/* ───────────── Tab groups and session ─────────────
   "default" = the tabs without a group. Each group keeps its own tabs (as in Safari):
   switching groups switches the set of tabs on the bar. */
const tabSets = {
  data: null,
  load() {
    const d = readJSON(profileKey('tabsets'));
    this.data = d?.default ? d : { current: 'default', default: { tabs: [], active: 0 }, groups: [] };
    if (this.data.current !== 'default' && !this.group(this.data.current)) this.data.current = 'default';
  },
  save() { writeJSON(profileKey('tabsets'), this.data); },
  group(id) { return this.data.groups.find((g) => g.id === id); },
  snapshotOf(id) { return id === 'default' ? this.data.default : this.group(id); },
  createGroup(name) {
    const g = { id: uid(), name: name.trim().slice(0, 40) || tl('Untitled group'), tabs: [], active: 0 };
    this.data.groups.push(g);
    this.save();
    return g;
  },
  renameGroup(id, name) { const g = this.group(id); if (g && name.trim()) { g.name = name.trim().slice(0, 40); this.save(); } },
  removeGroup(id) { this.data.groups = this.data.groups.filter((g) => g.id !== id); this.save(); },
};

/* ───────────── App mode (N11) ─────────────
   The window of a site installed as an app: a single tab, in the profile where the app was installed,
   outside the session and the groups. The data arrives in the window address (see createWindow in main.js). */
const APP_MODE = (() => {
  const q = new URLSearchParams(location.search);
  if (!q.get('app')) return null;
  return { id: q.get('app'), partition: q.get('partition'), url: q.get('url'), scope: q.get('scope'), name: q.get('name') || '', theme: q.get('apptheme') || '' };
})();

/* ───────────── Orchestration (uses app.js, called after everything has loaded) ───────────── */
const library = {
  private: null, // partition of the active private session (or null)
  listeners: new Set(),
  // Several windows: only the primary keeps the session and shows the groups. The others have their own
  // tabs (in memory only), until the primary closes and one of them takes over (promote).
  primary: new URLSearchParams(location.search).get('role') !== 'secondary',
  ownTabs: null, // this secondary window's tabs, kept while it is in private mode

  isPrivate() { return !!this.private; },
  /** Session where new tabs open: the private one (if active) or the profile's. */
  partition() { return APP_MODE?.partition || this.private || PROFILES.currentProfile().partition; },
  currentKey() { return this.private ? 'private' : tabSets.data.current; },
  onChange(fn) { this.listeners.add(fn); },
  changed(what) { for (const fn of this.listeners) fn(what); },

  loadProfileData() {
    bookmarks.load();
    readingList.load();
    notes.load();
    downloadsList.load();
    tabSets.load();
    pinnedTabs.load();
  },

  /** The set's tabs (pinned ones are left out: they're kept separately). */
  snapshot() {
    const own = tabs.filter((t) => t.url && !t.pinned);
    return {
      tabs: own.map((t) => ({ url: t.url, title: t.title })),
      active: Math.max(0, own.indexOf(active())),
    };
  },

  /* ── Pinned tabs ── */
  pinnedCount() { let n = 0; while (tabs[n]?.pinned) n++; return n; },
  /**
   * Makes this window's pinned tabs match the saved list: creates the missing ones (without loading),
   * closes the ones that left, in the list's order. In private mode there are no pinned tabs.
   */
  syncPinned(fix = true) {
    const want = this.private || APP_MODE ? [] : pinnedTabs.list;
    const live = tabs.filter((t) => t.pinned);
    const keep = want.map((p) => {
      const t = live.find((x) => x.pinId === p.id);
      if (t) return t;
      const n = makeTab(p.url, { title: p.title, pinned: true });
      n.pinId = p.id;
      return n;
    });
    const gone = live.filter((t) => !keep.includes(t));
    replaceTabs([...keep, ...tabs.filter((t) => !t.pinned)]);
    if (!fix) return;
    if (!tabs.length) makeTab();
    if (gone.some((t) => t.id === activeId) || !active()) activate((tabs[keep.length] || tabs[0]).id);
  },
  pin(t) {
    if (t.pinned || this.private || !t.url) return;
    t.pinned = true;
    t.pinId = uid();
    placeTab(t, Infinity); // the end of the pinned ones
    pinnedTabs.list.push({ id: t.pinId, url: t.url, title: t.title });
    this.savePinned();
    if (t.wv) api?.tabPinned?.(t.wv.getWebContentsId(), true);
  },
  unpin(t) {
    if (!t.pinned) return;
    pinnedTabs.list = pinnedTabs.list.filter((p) => p.id !== t.pinId);
    t.pinned = false;
    t.pinId = null;
    placeTab(t, 0); // the first after the pinned ones
    this.savePinned();
    if (t.wv) api?.tabPinned?.(t.wv.getWebContentsId(), false);
  },
  /** Saves the list in the bar's order (and the current addresses). */
  savePinned() {
    pinnedTabs.list = tabs.filter((t) => t.pinned).map((t) => ({ id: t.pinId, url: t.url, title: t.title }));
    pinnedTabs.save();
  },
  /** The pinned tab navigated: the saved address follows (only its own; other windows don't reload). */
  pinnedNavigated(t) {
    const p = pinnedTabs.get(t.pinId);
    if (!p || isInternal(t.url)) return;
    p.url = t.url;
    p.title = t.title;
    clearTimeout(this.pinTimer);
    this.pinTimer = setTimeout(() => pinnedTabs.save(), 800);
  },
  /** Saves the current set's tabs (never the private-mode ones). */
  saveCurrent() {
    if (this.private || !tabs.length) return;
    if (!this.primary) { this.ownTabs = this.snapshot(); return; }
    const snap = this.snapshot();
    const cur = tabSets.data.current;
    if (cur === 'default') tabSets.data.default = snap;
    else Object.assign(tabSets.group(cur) || {}, snap);
    tabSets.save();
  },
  onTabsChanged() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { this.saveCurrent(); this.reportSession(); }, 400);
    this.changed('tabs');
  },
  /** For recovery after a crash: this window's tabs (nothing from private mode). */
  reportSession() {
    if (APP_MODE) return; // the app window isn't part of session recovery
    const own = this.private ? [] : tabs.filter((t) => !t.pinned && t.url && t.url !== START && !/^(data|about|view-source):/i.test(t.url));
    api?.sessionUpdate?.({ set: this.currentKey(), tabs: own.map((t) => ({ url: t.url, title: t.title })), active: Math.max(0, own.indexOf(active())) });
  },

  /** Closes the set's tabs (pinned ones stay, except in private mode). */
  closeAllLive() {
    const keep = this.private ? [] : tabs.filter((t) => t.pinned);
    replaceTabs(keep);
  },
  openSnapshot(snap) {
    this.closeAllLive();
    this.syncPinned(false);
    const np = this.pinnedCount();
    const list = snap?.tabs?.length ? snap.tabs : [{ url: START }];
    for (const s of list) makeTab(LEGACY_URLS[s.url] || s.url, { title: LEGACY_URLS[s.url] ? '' : s.title });
    activate(tabs[Math.min(np + (snap?.active || 0), tabs.length - 1)].id);
    prewarmTabs();
  },

  /** Switches the set of tabs: 'default', a group id or 'private'. */
  async switchTo(target) {
    if (APP_MODE || target === this.currentKey()) return;
    if (!this.private) this.saveCurrent();
    if (target === 'private') {
      this.private = (await api?.privateOpen()) || `kona-private-${'0'.repeat(12)}`;
      document.body.classList.add('private');
      api?.windowPrivate?.(true);
      this.openSnapshot(null);
    } else if (!this.primary) {
      // secondary window: only its own tabs (the groups live in the primary window)
      if (target !== 'default') return;
      if (this.private) await this.leavePrivate();
      this.openSnapshot(this.ownTabs);
    } else {
      if (this.private) await this.leavePrivate();
      tabSets.data.current = target;
      tabSets.save();
      this.openSnapshot(tabSets.snapshotOf(target));
    }
    this.changed('sets');
  },
  /** Leaves private mode deleting that session's data. */
  async leavePrivate() {
    const p = this.private;
    this.private = null;
    document.body.classList.remove('private');
    api?.windowPrivate?.(false);
    this.closeAllLive();
    downloadsList.dropPrivate();
    await api?.privateClose(p);
  },

  /** App startup: resumes the current group; tabs without a group depend on the “On startup” setting. */
  boot() {
    this.loadProfileData();
    document.body.classList.toggle('secondary', !this.primary);
    if (APP_MODE) { document.body.classList.add('app-mode'); this.openSnapshot({ tabs: [{ url: APP_MODE.url, title: APP_MODE.name }] }); return; }
    this.private = params.get('private'); // window opened as private: its session was created with it
    document.body.classList.toggle('private', this.isPrivate());
    this.openStartup();
    // an empty tab at startup takes the cursor right away, so typing goes to the address bar (as in Chrome).
    // Not before the other scripts: omnibox.js loads after this one, and the focus opens the suggestion list.
    // Not on "load" either: it waits for the background photos to download, and what is typed until then is lost.
    // A single focus, only if nothing else has it (no retries, unlike focusAddress).
    addEventListener('DOMContentLoaded', () => {
      const input = document.querySelector('#tabs .tab.active input');
      if (active()?.url === START && input && document.activeElement === document.body) input.focus();
    });
  },

  openStartup() {
    if (!this.primary) { this.openSnapshot(null); return; } // new window: a new tab (or the tab that arrived)
    const cur = tabSets.data.current;
    if (cur !== 'default') this.openSnapshot(tabSets.group(cur));
    else if (settings.startup === 'restore' && tabSets.data.default.tabs.length) this.openSnapshot(tabSets.data.default);
    else this.openSnapshot(null);
  },

  /**
   * The primary window closed and this one starts keeping the session. If the primary was in a group, the
   * ungrouped tabs it had saved come in here (in the background), so nothing is lost.
   */
  promote() {
    if (this.primary) return;
    this.primary = true;
    document.body.classList.remove('secondary');
    tabSets.load();
    const stashed = tabSets.data.current !== 'default' ? tabSets.data.default.tabs : [];
    tabSets.data.current = 'default';
    if (this.private) {
      tabSets.data.default = { tabs: [...stashed, ...(this.ownTabs?.tabs || [])], active: 0 };
      tabSets.save();
    } else {
      for (const s of stashed) makeTab(LEGACY_URLS[s.url] || s.url, { title: s.title });
      if (stashed.length) { render(); prewarmTabs(); }
      tabSets.save();
      this.saveCurrent();
    }
    this.ownTabs = null;
    this.changed('sets');
  },

  /** When the window closes: save right away whatever was still pending. */
  flush() {
    clearTimeout(this.saveTimer);
    if (this.primary) this.saveCurrent();
    this.reportSession();
  },

  /**
   * Another window changed something saved (favorites, reading list, history, settings, downloads,
   * session): this window rereads it, so they all show the same.
   */
  syncFromStorage(key) {
    if (key === PROFILES.KEY) { PROFILES.load(); this.changed('profiles'); return; }
    if (key === profileKey('bookmarks')) { bookmarks.load(); this.changed('bookmarks'); }
    else if (key === profileKey('reading')) { readingList.load(); this.changed('reading'); }
    else if (key === profileKey('notes')) { notes.load(); this.changed('notes'); }
    else if (key === profileKey('downloads')) downloadsList.reloadShared();
    else if (key === profileKey('tabsets')) { if (!this.primary) tabSets.load(); }
    else if (key === profileKey('history')) browseHistory.load();
    else if (key === profileKey('pinned')) { pinnedTabs.load(); this.syncPinned(); render(); this.changed('tabs'); }
    else if (key === profileKey('settings')) this.changed('settings');
  },

  /** Profile switch: saves the previous profile's tabs and opens the new one's. */
  async beforeProfileSwitch() {
    if (this.private) await this.leavePrivate();
    else this.saveCurrent();
  },
  afterProfileSwitch() {
    this.loadProfileData();
    const snap = tabSets.snapshotOf(tabSets.data.current);
    this.openSnapshot(snap);
    this.changed('profile');
  },
};
