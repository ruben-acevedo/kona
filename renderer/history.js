'use strict';
// Search and visit history, per profile (localStorage): what the address bar suggests and completes,
// the sidebar's History, import from other browsers and "Clear browsing data".

/* ───────────── History ───────────── */
const browseHistory = {
  data: { searches: [], visits: [] },
  saveTimer: null,

  load() {
    try {
      const d = JSON.parse(localStorage.getItem(profileKey('history')));
      this.data = { searches: d?.searches || [], visits: d?.visits || [] };
    } catch {
      this.data = { searches: [], visits: [] };
    }
  },
  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try { localStorage.setItem(profileKey('history'), JSON.stringify(this.data)); } catch { /* full: ignore */ }
    }, 250);
  },
  addSearch(q) {
    q = (q || '').trim();
    if (!q || library.isPrivate() || !settings.saveHistory) return; // private mode keeps no history
    const list = this.data.searches;
    const i = list.findIndex((x) => x.q.toLowerCase() === q.toLowerCase());
    const e = i >= 0 ? list.splice(i, 1)[0] : { q, n: 0 };
    Object.assign(e, { q, n: e.n + 1, t: Date.now() });
    list.unshift(e);
    list.length = Math.min(list.length, 300);
    this.save();
  },
  addVisit(url, title) {
    if (library.isPrivate() || !settings.saveHistory) return;
    if (!/^https?:/.test(url) || isSearchUrl(url)) return; // the search already goes into "searches"
    const list = this.data.visits;
    const i = list.findIndex((x) => x.url === url);
    const e = i >= 0 ? list.splice(i, 1)[0] : { url, title: '', n: 0 };
    Object.assign(e, { n: e.n + 1, t: Date.now() });
    if (title && title !== hostOf(url)) e.title = title;
    list.unshift(e);
    list.length = Math.min(list.length, 600);
    this.save();
  },
  updateTitle(url, title) {
    const e = this.data.visits.find((x) => x.url === url);
    if (e && title) { e.title = title; this.save(); }
  },
  remove(kind, key) {
    if (kind === 'search') this.data.searches = this.data.searches.filter((x) => x.q !== key);
    else this.data.visits = this.data.visits.filter((x) => x.url !== key);
    this.save();
  },
  clear() { this.data = { searches: [], visits: [] }; this.save(); },
  /** Merges an imported history (from another browser) into the current one, within the same limits. */
  merge({ visits = [], searches = [] }) {
    const join = (mine, theirs, key, max) => {
      const by = new Map(mine.map((e) => [e[key], { ...e }]));
      for (const e of theirs) {
        const k = key === 'q' ? e.q.toLowerCase() : e.url;
        const old = key === 'q' ? [...by.values()].find((x) => x.q.toLowerCase() === k) : by.get(k);
        if (old) { old.n += e.n; old.t = Math.max(old.t, e.t); if (!old.title && e.title) old.title = e.title; }
        else by.set(e[key], { ...e });
      }
      return [...by.values()].sort((a, b) => b.t - a.t).slice(0, max);
    };
    this.data.visits = join(this.data.visits, visits.filter((v) => !isSearchUrl(v.url)), 'url', 600);
    this.data.searches = join(this.data.searches, searches, 'q', 300);
    this.save();
  },
  /** Deletes what was visited/searched from a moment on (0 = everything). */
  clearSince(t) {
    this.data.searches = t ? this.data.searches.filter((x) => x.t < t) : [];
    this.data.visits = t ? this.data.visits.filter((x) => x.t < t) : [];
    this.save();
  },

  /** Score: start of the text > start of a word > contains; frequency and recency break ties. */
  score(text, q, n, t) {
    const s = text.toLowerCase();
    let base;
    if (s.startsWith(q)) base = 3;
    else if (s.includes(' ' + q) || s.includes('.' + q) || s.includes('/' + q)) base = 2;
    else if (s.includes(q)) base = 1;
    else return 0;
    const days = (Date.now() - t) / 864e5;
    return base * 10 + Math.log2(1 + n) * 2 + Math.max(0, 3 - days / 7);
  },
  matchSearches(q, max) {
    q = q.toLowerCase();
    return this.data.searches
      .map((e) => ({ e, s: this.score(e.q, q, e.n, e.t) }))
      .filter((x) => x.s > 0 && x.e.q.toLowerCase() !== q)
      .sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.e);
  },
  matchVisits(q, max) {
    q = q.toLowerCase();
    return this.data.visits
      .map((e) => {
        const bare = e.url.replace(/^https?:\/\/(www\.)?/, '');
        return { e, s: Math.max(this.score(bare, q, e.n, e.t), this.score(e.title || '', q, e.n, e.t) - 5) };
      })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.e);
  },
  recentSearches(max) { return this.data.searches.slice(0, max); },
  /**
   * Inline autocomplete in the bar itself (like Chrome): the site visited more than once whose address
   * starts with what was typed. Without "/", completes the site (meet.google.com); with "/", the full
   * address already visited. Among several, the most visited (and, on a tie, the most recent).
   */
  inlineFor(typed) {
    const q = typed.toLowerCase();
    if (!q || /\s/.test(q)) return null;
    const www = q.startsWith('www.');
    const strip = (s) => (www ? s : s.replace(/^www\./, ''));
    let best = null;
    const offer = (full, url, n, t) => {
      if (n < 2 || full.length <= q.length || !full.toLowerCase().startsWith(q)) return;
      if (!best || n > best.n || (n === best.n && t > best.t)) best = { full, url, n, t };
    };
    if (!q.includes('/')) {
      const hosts = new Map();
      for (const e of this.data.visits) {
        let u; try { u = new URL(e.url); } catch { continue; }
        const key = strip(u.host);
        const h = hosts.get(key) || { n: 0, t: 0, url: `${u.protocol}//${u.host}/` };
        h.n += e.n; h.t = Math.max(h.t, e.t);
        hosts.set(key, h);
      }
      for (const [host, h] of hosts) offer(host, h.url, h.n, h.t);
    } else {
      for (const e of this.data.visits) {
        const bare = strip(e.url.replace(/^https?:\/\//, '')).replace(/\/$/, '');
        offer(bare, e.url, e.n, e.t);
      }
    }
    return best && { full: best.full, url: best.url };
  },
};
browseHistory.load();
