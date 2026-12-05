'use strict';
// Smart address bar: suggestions from the history (history.js), Google and the smart answers (omnibox-smart.js).

/* ───────────── Suggestion list ───────────── */
const omnibox = {
  el: document.getElementById('omnibox'),
  input: null,
  tab: null,
  typed: '',
  items: [],
  sel: -1,
  seq: 0,
  cache: new Map(),
  timer: null,

  open(input, tab) {
    this.input = input;
    this.tab = tab;
    this.typed = '';
    this.sel = -1;
    this.keyword = null;
    // tabs of the other windows, for "Switch to tab" (private mode neither sees nor is seen)
    this.otherTabs = [];
    if (!library.isPrivate()) api?.otherTabs?.().then((l) => { this.otherTabs = Array.isArray(l) ? l : []; }).catch(() => {});
    this.update(true);
    // switching tabs: the tab is still growing (0.4 s) when the focus arrives, so the list follows it until it settles
    const t0 = performance.now(), follow = () => { if (this.input === input && performance.now() - t0 < 500) { this.place(); requestAnimationFrame(follow); } };
    requestAnimationFrame(follow);
  },
  close() {
    this.closeSearchMenu();
    this.hideCard();
    this.el.classList.remove('show');
    this.leaveKeyword(false);
    this.input = null;
    this.items = [];
    this.sel = -1;
    clearTimeout(this.timer);
  },
  isOpen() { return this.el.classList.contains('show'); },

  /** What Enter should open: the selected suggestion (if any). */
  choice() {
    if (!this.isOpen() || this.sel < 0) return null;
    return this.items[this.sel] || null;
  },

  update(focusing = false) {
    if (!this.input) return;
    this.closeSearchMenu();
    // On focus, the field shows the current address (selected): don't filter by it
    const value = focusing && this.tab.url !== START ? '' : this.input.value;
    this.typed = value;
    // exact shortcut + space ("yt ", "@tabs "): enters site-search mode
    if (!this.keyword && !focusing && / $/.test(value) && keywordFor(value)?.exact) { this.enterKeyword(keywordFor(value)); return; }
    // inline autocomplete: the rest of the address shows selected (not when deleting, nor on focus)
    this.inline = null;
    if (!this.keyword && !focusing && !this.deleting && value && this.input.selectionStart === value.length) {
      const c = browseHistory.inlineFor(value);
      if (c) {
        this.inline = { typed: value, ...c };
        this.input.value = value + c.full.slice(value.length);
        this.input.setSelectionRange(value.length, this.input.value.length);
      }
    }
    this.deleting = false;
    const q = value.trim();
    clearTimeout(this.timer);
    if (this.keyword) { const items = this.composeKeyword(q); this.render(items, items.length ? 0 : -1); return; }
    if (!q) {
      // focusing an empty bar shows nothing: suggestions come when typing (as in Chrome)
      if (focusing) { this.render([], -1); return; }
      const recent = browseHistory.recentSearches(6).map((e) => ({ kind: 'search', from: 'history', text: e.q, query: e.q }));
      this.render(recent, -1, tl('Recent searches'));
      return;
    }
    const first = this.compose(q, this.cache.get(q.toLowerCase()) || []);
    this.render(first, this.defaultSel(first));
    this.askWeather(q);
    if (this.cache.has(q.toLowerCase())) return;
    const mySeq = ++this.seq;
    this.timer = setTimeout(async () => {
      if (!settings.suggestions) return; // off: nothing is sent (and nothing goes into the cache)
      const list = await (api?.suggest(q, library.private, settings.searchEngine) ?? Promise.resolve([]));
      this.cache.set(q.toLowerCase(), list);
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value);
      if (mySeq !== this.seq || !this.input || this.input.value.trim() !== q) return; // already typed something else
      if (this.keyword) return; // entered site-search mode while waiting
      const keep = this.items[this.sel];
      const items = this.compose(q, list);
      const idx = keep ? items.findIndex((x) => x.text === keep.text && x.kind === keep.kind) : -1;
      this.render(items, idx >= 0 ? idx : this.defaultSel(items));
    }, 160); // waits for a pause in typing: fewer requests to the search engine (a burst looks like a bot)
  },

  /** The Enter item: the first one that isn't a calculation answer (Enter keeps searching). */
  defaultSel(items) { const i = items.findIndex((x) => x.kind !== 'calc' && x.kind !== 'answer'); return i < 0 ? 0 : i; },

  /* ── Answers (D2): weather on request, a Wikipedia card for the selected search ── */
  weather: new Map(), // place (lowercase) → answer | null
  wiki: new Map(), // text (lowercase) → card | null
  smartOn() { return settings.smartAnswers !== false && !library.isPrivate(); },
  /** Asks for the weather of "weather <place>" after a pause in typing; the list is redone when it arrives. */
  askWeather(q) {
    const place = this.smartOn() && weatherQuery(q);
    if (!place || this.weather.has(place.toLowerCase())) return;
    clearTimeout(this.weatherTimer);
    this.weatherTimer = setTimeout(async () => {
      const key = place.toLowerCase();
      const ans = await (api?.smartWeather?.(place, wikiLang()) ?? Promise.resolve(null)).catch(() => null);
      this.weather.set(key, ans || null);
      if (this.weather.size > 50) this.weather.delete(this.weather.keys().next().value);
      if (!ans || !this.input || this.keyword || this.input.value.trim() !== q) return;
      const keep = this.items[this.sel];
      const items = this.compose(q, this.cache.get(q.toLowerCase()) || []);
      const idx = keep ? items.findIndex((x) => x.text === keep.text && x.kind === keep.kind) : -1;
      this.render(items, idx >= 0 ? idx : this.defaultSel(items));
    }, 350);
  },
  /** The card follows the selected search suggestion, after it stays selected for a moment. */
  scheduleCard() {
    clearTimeout(this.cardTimer);
    const it = this.items[this.sel];
    const text = it && it.kind === 'search' && !this.menuOpen && this.smartOn() ? String(it.query || it.text).trim() : '';
    if (!text || text.length < 3 || text.length > 100 || toUrl(text) && !isSearchUrl(toUrl(text))) { this.hideCard(); return; }
    const key = text.toLowerCase();
    if (this.wiki.has(key)) { this.showCard(this.wiki.get(key), it); return; }
    if (this.cardFor !== key) this.hideCard();
    this.cardTimer = setTimeout(async () => {
      const card = await (api?.smartWiki?.(text, wikiLang()) ?? Promise.resolve(null)).catch(() => null);
      this.wiki.set(key, card || null);
      if (this.wiki.size > 100) this.wiki.delete(this.wiki.keys().next().value);
      if (this.items[this.sel] === it && this.isOpen()) this.showCard(card, it);
    }, 450);
  },
  showCard(card, it) {
    if (!card) { this.hideCard(); return; }
    let el = document.getElementById('om-card');
    if (!el) {
      el = document.createElement('div');
      el.id = 'om-card';
      el.setAttribute('role', 'region');
      el.addEventListener('mousedown', (e) => {
        e.preventDefault(); // the bar keeps the focus until the click opens the article
        const url = el.dataset.url;
        if (!url || !this.input) return;
        const tab = this.tab;
        sfx.play('select');
        this.input.blur();
        navigate(tab, url);
      });
      document.body.appendChild(el);
    }
    const key = String(it.query || it.text).toLowerCase();
    if (this.cardFor === key && el.classList.contains('show')) { this.placeCard(); return; }
    this.cardFor = key;
    el.dataset.url = card.url;
    el.setAttribute('aria-label', card.title);
    el.innerHTML = `${card.thumb ? `<img class="omc-img" src="${escapeHtml(card.thumb)}" alt="" />` : ''}
      <div class="omc-title">${escapeHtml(card.title)}</div>
      ${card.description ? `<div class="omc-desc">${escapeHtml(card.description)}</div>` : ''}
      <div class="omc-text">${escapeHtml(card.extract)}</div>
      <div class="omc-src">${icon('globe')}Wikipedia</div>`;
    if (this.placeCard()) el.classList.add('show');
  },
  placeCard() {
    const el = document.getElementById('om-card');
    if (!el || !this.isOpen()) return false;
    const r = this.el.getBoundingClientRect();
    const w = 300, gap = 10;
    let left = r.right + gap;
    if (left + w > innerWidth - 8) left = r.left - gap - w; // no room on the right: on the left
    if (left < 8) { el.classList.remove('show'); return false; } // nor there: no card (the list matters more)
    el.style.left = `${left}px`;
    el.style.top = `${r.top}px`;
    return true;
  },
  hideCard() {
    clearTimeout(this.cardTimer);
    this.cardFor = null;
    document.getElementById('om-card')?.classList.remove('show');
  },

  /** Tabs matching the text, from this window and the others: [{ tabId, winId?, title, url }]. */
  matchTabs(q, max) {
    q = q.toLowerCase();
    const mine = tabs.filter((t) => t !== this.tab && /^https?:/.test(t.url)).map((t) => ({ tabId: t.id, title: t.title, url: t.url }));
    const others = (this.otherTabs || []).map((t) => ({ tabId: t.id, winId: t.winId, title: t.title, url: t.url }));
    return [...mine, ...others]
      .map((t) => ({ t, s: browseHistory.score(t.url.replace(/^https?:\/\/(www\.)?/, ''), q, 1, Date.now()) || (q ? browseHistory.score(t.title || '', q, 1, Date.now()) : 1) }))
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.t);
  },
  /** Favorites matching the text. */
  matchFavorites(q, max) {
    q = q.toLowerCase();
    return bookmarks.all()
      .map((b) => ({ b, s: q ? Math.max(browseHistory.score(b.title || '', q, 2, Date.now()), browseHistory.score(b.url.replace(/^https?:\/\/(www\.)?/, ''), q, 2, Date.now())) : 1 }))
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.b);
  },
  tabItem: (t) => ({ kind: 'tab', text: t.title || hostOf(t.url), url: t.url, tabId: t.tabId, winId: t.winId, sub: tl('Switch to this tab') }),
  favItem: (b) => ({ kind: 'fav', text: b.title || hostOf(b.url), url: b.url, sub: b.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') }),

  compose(q, suggestions) {
    const url = toUrl(q);
    const items = [];
    // calculations: the answer at the top (Enter keeps searching; choosing the answer copies it)
    const calc = calcAnswer(q);
    if (calc) items.push({ kind: 'calc', text: `= ${calc.text}`, value: calc.text, sub: q });
    // weather (when it has arrived) and flights: answers on top, like the calculation (Enter keeps searching)
    const w = this.smartOn() && weatherQuery(q) ? this.weather.get(weatherQuery(q).toLowerCase()) : null;
    if (w) {
      const look = weatherLook(w.code, w.day);
      const where = [w.place, w.region && w.region !== w.place ? w.region : '', w.country].filter(Boolean).join(', ');
      items.push({ kind: 'answer', icon: look.icon, text: `${w.temp}°${w.unit} · ${where}`, query: q, url: searchUrl(q),
        sub: [tl(look.text), w.high != null ? tl('High {high}° · Low {low}°', { high: w.high, low: w.low }) : ''].filter(Boolean).join(' · ') });
    }
    const flight = flightQuery(q);
    if (flight) items.push({ kind: 'answer', icon: 'plane', text: tl('Track flight {flight}', { flight: `${flight.code} ${flight.number}` }), url: flight.url, sub: 'FlightAware' });
    // with inline autocomplete, the 1st item (the Enter one) is the completed site
    const inline = this.inline && this.inline.typed.trim() === q ? this.inline : null;
    if (inline) items.push({ kind: 'go', text: inline.full, url: inline.url, sub: tl('Go to site') });
    if (inline && url && !isSearchUrl(url)) { /* what was typed is also an address: the completion already covers it */ }
    else if (url && !isSearchUrl(url)) items.push({ kind: 'go', text: q, url, sub: tl('Go to site') });
    else items.push({ kind: 'search', from: 'typed', text: q, query: q, sub: tl('{engine} Search', { engine: engine().name }) });
    // "Press Tab to search YouTube" (or @tabs, @favorites, @history)
    const kw = keywordFor(q);
    if (kw) items.push({ kind: 'keyword', kw, text: kw.kind === 'site' ? tl('Search {name}', { name: kw.site.name }) : tl(kw.scope.label), sub: tl('press Tab') });
    const seen = new Set([q.toLowerCase()]);
    const shown = new Set();
    const sites = []; // listed after the searches (as in Safari)
    for (const t of this.matchTabs(q, 2)) { sites.push(this.tabItem(t)); shown.add(t.url); }
    for (const b of this.matchFavorites(q, 2)) { if (shown.has(b.url)) continue; sites.push(this.favItem(b)); shown.add(b.url); }
    for (const v of browseHistory.matchVisits(q, 3)) {
      if (shown.has(v.url)) continue;
      sites.push({ kind: 'visit', text: v.title || hostOf(v.url), url: v.url, sub: v.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') });
    }
    for (const s of browseHistory.matchSearches(q, 3)) {
      seen.add(s.q.toLowerCase());
      items.push({ kind: 'search', from: 'history', text: s.q, query: s.q });
    }
    for (const s of suggestions) {
      if (items.length + sites.length >= 9) break;
      if (seen.has(s.toLowerCase())) continue;
      seen.add(s.toLowerCase());
      items.push({ kind: 'search', from: 'suggest', text: s, query: s });
    }
    return [...items, ...sites];
  },

  /* ── The magnifier: recent searches and another search engine just for this search ── */
  toggleSearchMenu() {
    if (!this.input) return;
    if (this.menuOpen) { this.menuOpen = false; this.input.closest('form')?.querySelector('.mag')?.classList.remove('on'); sfx.play('close'); this.update(); return; }
    const typed = this.keyword ? '' : this.input.value === this.tab?.url ? '' : this.input.value.trim();
    const recent = library.isPrivate() ? [] : browseHistory.recentSearches(5).map((e) => ({ kind: 'search', from: 'history', text: e.q, query: e.q, group: tl('Recent searches') }));
    const engines = Object.entries(ENGINES).filter(([id]) => id !== (settings.searchEngine || 'google'))
      .map(([id, e]) => ({ kind: 'engine', engine: id, text: e.name, sub: tl('Only for this search'), group: tl('Search with') }));
    this.menuOpen = true;
    this.input.closest('form')?.querySelector('.mag')?.classList.add('on');
    this.typed = typed;
    sfx.play('open');
    this.render([...recent, ...engines], -1);
  },
  closeSearchMenu() {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    this.input?.closest('form')?.querySelector('.mag')?.classList.remove('on');
  },

  /* ── "Search the site" mode / only tabs, favorites or history ── */
  enterKeyword(kw, keepText = '') {
    if (!this.input || !kw) return;
    this.closeSearchMenu();
    this.keyword = kw;
    this.input.value = keepText;
    this.typed = keepText;
    this.inline = null;
    const form = this.input.closest('form');
    form?.querySelector('.kw-chip')?.remove();
    const chip = document.createElement('span');
    chip.className = 'kw-chip';
    chip.innerHTML = `${icon(kw.kind === 'scope' ? kw.scope.icon : 'search')}<span></span>`;
    chip.lastChild.textContent = kw.kind === 'site' ? kw.site.name : kw.kind === 'engine' ? ENGINES[kw.engine].name : tl(kw.scope.label);
    form?.insertBefore(chip, this.input);
    form?.classList.add('kw-on');
    sfx.play('tick');
    this.update();
  },
  /** An engine from the magnifier: a chip with its name; what was typed stays and is searched there. */
  chooseEngine(it) { this.enterKeyword({ kind: 'engine', engine: it.engine }, this.typed); },
  leaveKeyword(refresh = true) {
    if (!this.keyword) return false;
    this.keyword = null;
    const form = this.input?.closest('form');
    form?.querySelector('.kw-chip')?.remove();
    form?.classList.remove('kw-on');
    if (refresh && this.input) this.update();
    return true;
  },
  composeKeyword(q) {
    const kw = this.keyword;
    if (kw.kind === 'engine') return q ? [{ kind: 'search', from: 'typed', text: q, query: q, url: searchUrl(q, q, kw.engine), sub: tl('{engine} Search', { engine: ENGINES[kw.engine].name }) }] : [];
    if (kw.kind === 'site') {
      const url = siteSearchUrl(kw.site, q);
      return url ? [{ kind: 'go', text: q || kw.site.name, url, sub: q ? tl('Search {name}', { name: kw.site.name }) : siteHost(kw.site) }] : [];
    }
    if (kw.scope.id === 'tabs') return this.matchTabs(q, 8).map((t) => this.tabItem(t));
    if (kw.scope.id === 'favorites') return this.matchFavorites(q, 8).map((b) => this.favItem(b));
    const visits = q ? browseHistory.matchVisits(q, 8) : browseHistory.data.visits.slice(0, 8);
    return visits.map((v) => ({ kind: 'visit', text: v.title || hostOf(v.url), url: v.url, sub: v.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') }));
  },

  /** Bolds the part that completes what was typed (as in Chrome). */
  highlight(text) {
    const q = this.typed.trim();
    if (q && text.toLowerCase().startsWith(q.toLowerCase()) && text.length > q.length) {
      return `${escapeHtml(text.slice(0, q.length))}<b>${escapeHtml(text.slice(q.length))}</b>`;
    }
    return escapeHtml(text);
  },

  /** Section of an item, as in Safari: the Enter item on top, then the searches, then favorites and history. */
  groupOf(it) {
    if (it.group !== undefined) return it.group;
    return this.heading || this.keyword ? '' : ['tab', 'fav', 'visit'].includes(it.kind) ? tl('Favorites and History')
      : it.kind === 'search' && it.from !== 'typed' ? tl('{engine} Suggestions', { engine: engine().name }) : '';
  },
  /** Ctrl+↓/↑: first item of the next section / of this section (or the previous one, when already on its first). */
  jumpSection(dir) {
    const n = this.items.length;
    if (!n) return;
    const g = (i) => this.groupOf(this.items[i]);
    let i = this.sel < 0 ? (dir > 0 ? -1 : n) : this.sel;
    if (dir > 0) {
      const cur = i >= 0 ? g(i) : null;
      while (i + 1 < n && (i < 0 || g(i + 1) === cur)) i++;
      i = Math.min(n - 1, i + 1);
      if (this.sel >= 0 && g(i) === g(this.sel)) i = 0; // already in the last section: back to the top
    } else {
      if (i >= n) i = n - 1;
      const start = (k) => { while (k > 0 && g(k - 1) === g(k)) k--; return k; };
      const first = start(i);
      i = first < i ? first : first > 0 ? start(first - 1) : start(n - 1); // on the first one: previous section (wraps to the last)
    }
    this.select(i);
  },

  render(items, sel, heading = '') {
    this.items = items;
    this.sel = sel;
    if (!items.length || !this.input) { this.el.classList.remove('show'); this.hideCard(); return; }
    this.heading = heading;
    const groupOf = (it) => this.groupOf(it);
    let group = '';
    const rows = items.map((it, i) => {
      const ic = it.icon || { visit: 'globe', go: this.keyword?.kind === 'site' ? 'search' : 'globe', calc: 'calc', tab: 'tabs', fav: 'star', keyword: 'search', engine: 'search' }[it.kind]
        || (it.from === 'history' ? 'clock' : 'search');
      const removable = it.from === 'history' || it.kind === 'visit';
      // sites: their icon, the title and the address below it
      const site = /^https?:/.test(it.url || '') && ['go', 'tab', 'fav', 'visit'].includes(it.kind) && this.keyword?.kind !== 'site';
      const sub = it.sub ? `<span class="om-sub">${site ? '' : '— '}${escapeHtml(it.sub)}</span>` : '';
      const g = groupOf(it);
      const head = g && g !== group ? `<div class="om-head">${escapeHtml(g)}</div>` : '';
      group = g;
      return `${head}<div class="om-row${i === sel ? ' sel' : ''} om-${it.kind}${site ? ' om-site' : ''}" data-i="${i}" role="option">
        <span class="om-ic">${site ? siteIcon(it.url) : icon(ic)}</span>
        <span class="om-text"><span class="om-title">${this.highlight(it.text)}</span>${sub}</span>
        ${removable ? `<button class="om-x" title="${tl('Remove from history')}" tabindex="-1">${icon('x')}</button>` : ''}
      </div>`;
    }).join('');
    this.el.innerHTML = (heading ? `<div class="om-head">${heading}</div>` : '') + rows;
    this.place();
    this.el.classList.add('show');
    this.scheduleCard();
  },

  place() {
    const tab = this.input?.closest('.tab');
    if (!tab) return;
    const r = tab.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 520), innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, innerWidth - width - 8));
    this.el.style.left = `${left}px`;
    this.el.style.width = `${width}px`;
    this.el.style.top = `${r.bottom + 6}px`;
    if (document.getElementById('om-card')?.classList.contains('show')) this.placeCard();
  },

  select(i) {
    if (!this.items.length) return;
    const prev = this.sel;
    this.sel = (i + this.items.length) % this.items.length;
    if (this.sel !== prev) sfx.play('tick');
    $$('.om-row', this.el).forEach((row, j) => row.classList.toggle('sel', j === this.sel));
    this.scheduleCard();
    const it = this.items[this.sel];
    // the "Press Tab…" row and the calculation answer don't replace the typed text
    if (it.kind === 'keyword' || it.kind === 'calc' || it.kind === 'engine' || it.kind === 'answer') { this.input.value = this.typed; return; }
    this.input.value = ['visit', 'tab', 'fav'].includes(it.kind) ? it.url : this.keyword?.kind === 'site' ? (this.typed || '') : it.text;
  },

  /** Keyboard in the bar: arrows choose, Esc goes back to what was typed / closes. Returns true if handled. */
  key(e) {
    // Tab: enters the site-search mode (or @tabs…) suggested by the text
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !this.keyword) {
      const kw = keywordFor(this.typed.trim());
      if (kw) { e.preventDefault(); this.enterKeyword(kw); return true; }
    }
    // Backspace with the field empty (or Esc) leaves the mode
    if (this.keyword && ((e.key === 'Backspace' && !this.input.value) || e.key === 'Escape')) { e.preventDefault(); this.leaveKeyword(); return true; }
    if (e.key === 'Enter' && this.isOpen() && this.items[this.sel]?.kind === 'keyword') { e.preventDefault(); this.enterKeyword(this.items[this.sel].kw); return true; }
    if (e.key === 'Enter' && this.isOpen() && this.items[this.sel]?.kind === 'engine') { e.preventDefault(); this.chooseEngine(this.items[this.sel]); return true; }
    if (e.key === 'Escape' && this.menuOpen) { e.preventDefault(); this.toggleSearchMenu(); return true; }
    if (!this.isOpen()) return false;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.ctrlKey) {
      e.preventDefault();
      this.jumpSection(e.key === 'ArrowDown' ? 1 : -1);
      return true;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.select(this.sel + (e.key === 'ArrowDown' ? 1 : -1));
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.typed && this.input.value !== this.typed) {
        this.input.value = this.typed; // back to what was typed
        this.sel = 0;
        $$('.om-row', this.el).forEach((row, j) => row.classList.toggle('sel', j === 0));
      } else {
        this.el.classList.remove('show');
      }
      return true;
    }
    if (e.key === 'Delete' && e.shiftKey && this.sel >= 0) {
      const it = this.items[this.sel];
      if (it.from === 'history' || it.kind === 'visit') { e.preventDefault(); this.forget(it); return true; }
    }
    return false;
  },

  forget(it) {
    if (it.kind === 'visit') browseHistory.remove('visit', it.url);
    else browseHistory.remove('search', it.text);
    const keepTyped = this.typed;
    this.input.value = keepTyped;
    this.update(!keepTyped && this.tab.url !== START);
  },
};

/* ───────────── The tabs' address field ─────────────
   Each tab's field (made in app.js createTabEl) is handled here, delegated from #tabs: tabs created
   before this script loads work too. What was typed stays with the tab when switching away (t.draft);
   Enter and Esc end the edit and drop it. */
(() => {
  const strip = document.getElementById('tabs');
  /** The tab whose address field the event is about (null: another element, or the drag ghost). */
  const fieldOf = (e) => {
    const el = e.target.closest?.('.tab');
    const input = el && $('.addr input', el);
    const t = input && tabs.find((x) => x.id === +el.dataset.id);
    return t && (e.type === 'submit' || e.target === input) ? { el, input, t } : null;
  };
  let dropDraft = false;
  strip.addEventListener('focusin', (e) => {
    const f = fieldOf(e); if (!f) return;
    const { el, input, t } = f;
    el.classList.add('editing');
    const draft = t.draft;
    t.draft = null;
    input.value = draft ?? (t.url === START ? '' : t.url);
    if (draft) input.setSelectionRange(draft.length, draft.length);
    else requestAnimationFrame(() => input.select());
    omnibox.open(input, t);
    if (draft) omnibox.update();
  });
  strip.addEventListener('focusout', (e) => {
    const f = fieldOf(e); if (!f) return;
    const { el, input, t } = f;
    el.classList.remove('editing');
    const shown = t.url === START ? '' : t.url;
    // kept only when the tab is left for another one (as Chrome); a click on the page reverts the text
    const leaving = t.id !== activeId;
    t.draft = !dropDraft && leaving && input.value && input.value !== shown ? input.value : null;
    dropDraft = false;
    paintTab(t, el);
    omnibox.close();
  });
  strip.addEventListener('input', (e) => { if (fieldOf(e)) omnibox.update(); });
  strip.addEventListener('keydown', (e) => {
    const f = fieldOf(e); if (!f) return;
    if (omnibox.key(e)) return;
    if (e.key === 'Escape') { dropDraft = true; f.input.blur(); }
  });
  strip.addEventListener('submit', (e) => {
    const f = fieldOf(e); if (!f) return;
    e.preventDefault();
    const choice = omnibox.choice() || { text: f.input.value };
    dropDraft = true;
    f.input.blur();
    go(f.t, choice);
  });
})();

// Mouse: choose without taking focus from the bar; remove a history item
// Deleting (Backspace/Delete) removes the autocomplete and doesn't bring it back while deleting, like Chrome;
// typing with a composition keyboard (accents, IME) doesn't complete in the middle of a composition either
document.addEventListener('beforeinput', (e) => {
  if (e.target !== omnibox.input) return;
  omnibox.deleting = !!e.inputType?.startsWith('delete') || e.isComposing;
}, true);

omnibox.el.addEventListener('mousedown', (e) => {
  e.preventDefault();
  const row = e.target.closest('.om-row');
  if (!row || !omnibox.input) return;
  const it = omnibox.items[+row.dataset.i];
  if (e.target.closest('.om-x')) { omnibox.forget(it); return; }
  if (it.kind === 'keyword') { omnibox.enterKeyword(it.kw); return; }
  if (it.kind === 'engine') { omnibox.chooseEngine(it); return; }
  const { input, tab } = omnibox;
  sfx.play('select');
  input.blur();
  go(tab, it);
});
omnibox.el.addEventListener('mousemove', (e) => {
  const row = e.target.closest('.om-row');
  if (!row) return;
  const i = +row.dataset.i;
  if (i !== omnibox.sel) {
    omnibox.sel = i;
    $$('.om-row', omnibox.el).forEach((r, j) => r.classList.toggle('sel', j === i));
    omnibox.scheduleCard();
  }
});
window.addEventListener('resize', () => { if (omnibox.isOpen()) { omnibox.place(); omnibox.placeCard(); } });
