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
    this.hlBox = null;
    this.lastWiki = null;
    this.pvPick = null;
    this.commandMode = false;
    this.closeSearchMenu();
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
    // ">": Kona's commands, filtered by what follows
    if (q.startsWith('>')) {
      if (!this.commandMode) sfx.play('tick'); // entering the mode sounds like entering "search the site"
      this.commandMode = true;
      const items = this.composeCommands(q.slice(1).trim()); this.render(items, items.length ? 0 : -1, tl('Commands')); return;
    }
    this.commandMode = false;
    if (!q) {
      // focusing an empty bar shows nothing: suggestions come when typing (as in Chrome)
      if (focusing) { this.render([], -1); return; }
      const recent = browseHistory.recentSearches(6).map((e) => ({ kind: 'search', from: 'history', text: e.q, query: e.q }));
      this.render(recent, -1, tl('Recent searches'));
      return;
    }
    const first = this.compose(q, this.cache.get(q.toLowerCase()) || []);
    this.render(first, this.defaultSel(first));
    this.askAnswers(q);
    if (this.cache.has(q.toLowerCase())) return;
    const mySeq = ++this.seq;
    this.timer = setTimeout(async () => {
      if (!settings.suggestions) return; // off: nothing is sent (and nothing goes into the cache)
      const list = await (api?.suggest(q, library.private, settings.searchEngine) ?? Promise.resolve([]));
      this.cache.set(q.toLowerCase(), list);
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value);
      if (mySeq !== this.seq || !this.input || this.input.value.trim() !== q) return; // already typed something else
      if (this.keyword) return; // entered site-search mode while waiting
      this.askCompletion(q, list);
      const keep = this.items[this.sel];
      const items = this.compose(q, list);
      const idx = keep ? items.findIndex((x) => x.text === keep.text && x.kind === keep.kind) : -1;
      this.render(items, idx >= 0 ? idx : this.defaultSel(items));
    }, 160); // waits for a pause in typing: fewer requests to the search engine (a burst looks like a bot)
  },

  /** The Enter item: the first one that isn't a calculation answer (Enter keeps searching). */
  defaultSel(items) { const i = items.findIndex((x) => x.kind !== 'calc' && x.kind !== 'answer'); return i < 0 ? 0 : i; },

  /* ── Answers (D2): weather and a Wikipedia summary for what was typed, inside the list ── */
  weather: new Map(), // place (lowercase) → answer | null
  wiki: new Map(), // text (lowercase) → card | null
  smartOn() { return settings.smartAnswers !== false && !library.isPrivate(); },
  /** Asks for an answer after a pause in typing (cached by text); the list is redone when it arrives. */
  ask(cache, timer, key, fetch, q, delay = 350) {
    if (!key || cache.has(key.toLowerCase())) return;
    clearTimeout(this[timer]);
    this[timer] = setTimeout(async () => {
      let failed = false;
      const ans = await fetch().catch(() => { failed = true; return null; });
      cache.set(key.toLowerCase(), ans || null);
      // the service couldn't be reached: "nothing" only for a while, then the same text is asked again
      if (failed) setTimeout(() => { if (cache.get(key.toLowerCase()) === null) cache.delete(key.toLowerCase()); }, 30000);
      if (cache.size > 100) cache.delete(cache.keys().next().value);
      if (q === null) { this.pvKey = null; this.paintPreview(); return; } // asked by the preview: only the preview changes
      if (!this.input || this.keyword || this.input.value.trim() !== q) return;
      if (!ans && !this.el.classList.contains('om-wide')) return; // nothing new to show (a held panel does need to close)
      const keep = this.items[this.sel];
      const items = this.compose(q, this.cache.get(q.toLowerCase()) || []);
      const idx = keep ? items.findIndex((x) => x.text === keep.text && x.kind === keep.kind) : -1;
      this.render(items, idx >= 0 ? idx : this.defaultSel(items));
    }, delay);
  },
  fx: new Map(), // "100|USD|BRL" → rate answer | null
  time: new Map(), // place (lowercase) → { place, country, tz } | null
  define: new Map(), // word (lowercase) → meanings | null
  askAnswers(q) {
    if (!this.smartOn()) return;
    const place = weatherQuery(q);
    if (place) { this.ask(this.weather, 'weatherTimer', place, () => api?.smartWeather?.(place, wikiLang()) ?? Promise.resolve(null), q); return; }
    const fx = currencyQuery(q);
    if (fx) { this.ask(this.fx, 'fxTimer', `${fx.amount}|${fx.from}|${fx.to}`, () => api?.smartFx?.(fx.amount, fx.from, fx.to) ?? Promise.resolve(null), q); return; }
    if (unitAnswer(q)) return;
    const tq = timeQuery(q);
    if (tq) { this.ask(this.time, 'timeTimer', tq.place, () => api?.smartTime?.(tq.place, tq.big, wikiLang()) ?? Promise.resolve(null), q); if (!tq.big) return; }
    const word = defineQuery(q);
    if (word) { this.ask(this.define, 'defineTimer', word, () => api?.smartDefine?.(word, wikiLang()) ?? Promise.resolve(null), q); return; }
    // the Wikipedia summary: not for addresses, calculations or very short/long text
    if (q.length < 3 || q.length > 100 || calcAnswer(q) || flightQuery(q) || currencyQuery(q) || unitAnswer(q) || (toUrl(q) && !isSearchUrl(toUrl(q)))) return;
    this.wikiAsking = q.toLowerCase();
    this.ask(this.wiki, 'wikiTimer', q, () => api?.smartWiki?.(q, wikiLang()) ?? Promise.resolve(null), q, 220);
  },
  facts: new Map(), // Wikidata id → quick facts | null
  /** Half typed ("abel fer"): the search engine's first suggestion that completes it says who is meant ("abel ferreira"). */
  completionOf(q, list = this.cache.get(q.toLowerCase()) || []) {
    const lq = q.toLowerCase();
    const s = list.find((x) => typeof x === 'string' && x.toLowerCase().startsWith(lq) && x.length > q.length);
    return s && !this.wiki.get(lq) ? s.toLowerCase() : null;
  },
  askCompletion(q, list) {
    // not for texts that already have their own answer (a word's meaning, a clock, a rate, a conversion, the weather)
    const s = this.smartOn() && q.length >= 3 && !hasOwnAnswer(q) && !INTENT_HINT.test(q) && this.completionOf(q, list);
    if (s) this.ask(this.wiki, 'completionTimer', s, () => api?.smartWiki?.(s, wikiLang()) ?? Promise.resolve(null), q, 0);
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
    const unit = !calc && unitAnswer(q);
    if (unit) items.push({ kind: 'calc', text: `= ${unit.text}`, value: unit.value, sub: unit.sub });
    // with inline autocomplete, the 1st item (the Enter one) is the completed site
    const inline = this.inline && this.inline.typed.trim() === q ? this.inline : null;
    if (inline) items.push({ kind: 'go', text: inline.full, url: inline.url, sub: tl('Go to site') });
    if (inline && url && !isSearchUrl(url)) { /* what was typed is also an address: the completion already covers it */ }
    else if (url && !isSearchUrl(url)) items.push({ kind: 'go', text: q, url, sub: tl('Go to site') });
    else items.push({ kind: 'search', from: 'typed', text: q, query: q, sub: tl('{engine} Search', { engine: engine().name }) });
    // "Press Tab to search YouTube" (or @tabs, @favorites, @history)
    const kw = keywordFor(q);
    if (kw) items.push({ kind: 'keyword', kw, text: kw.kind === 'site' ? tl('Search {name}', { name: kw.site.name }) : tl(kw.scope.label), sub: tl('press Tab') });
    // answers (weather when it has arrived, flights, the Wikipedia summary): their own section under the Enter item, like Safari's suggestions
    const w = this.smartOn() && weatherQuery(q) ? this.weather.get(weatherQuery(q).toLowerCase()) : null;
    if (w) {
      const look = weatherLook(w.code, w.day);
      const where = [w.place, w.region && w.region !== w.place ? w.region : '', w.country].filter(Boolean).join(', ');
      items.push({ kind: 'answer', icon: look.icon, text: `${w.temp}°${w.unit} · ${where}`, query: q, url: searchUrl(q),
        sub: [tl(look.text), w.high != null ? tl('High {high}° · Low {low}°', { high: w.high, low: w.low }) : ''].filter(Boolean).join(' · ') });
    }
    const flight = flightQuery(q);
    if (flight) items.push({ kind: 'answer', icon: 'plane', text: tl('Track flight {flight}', { flight: `${flight.code} ${flight.number}` }), url: flight.url, sub: 'FlightAware' });
    if (this.smartOn()) {
      const fq = currencyQuery(q), fx = fq && this.fx.get(`${fq.amount}|${fq.from}|${fq.to}`.toLowerCase());
      if (fx) {
        const money = (n, c) => n.toLocaleString(i18n.locale, { style: 'currency', currency: c, maximumFractionDigits: n < 1 ? 4 : 2 });
        items.push({ kind: 'answer', icon: 'card', text: `${money(fx.amount, fx.from)} = ${money(fx.value, fx.to)}`, copy: money(fx.value, fx.to), query: q, url: searchUrl(q),
          sub: tl('Exchange rate from {date} · European Central Bank', { date: new Date(`${fx.date}T12:00`).toLocaleDateString(i18n.locale, { day: 'numeric', month: 'short' }) }) });
      }
      const tq = timeQuery(q), tm = tq && this.time.get(tq.place.toLowerCase());
      if (tm) {
        const now = new Date();
        const clock = now.toLocaleTimeString(i18n.locale, { timeZone: tm.tz, hour: '2-digit', minute: '2-digit' });
        const day = now.toLocaleDateString(i18n.locale, { timeZone: tm.tz, weekday: 'long', day: 'numeric', month: 'long' });
        items.push({ kind: 'answer', icon: 'clock', text: `${clock} · ${[tm.place, tm.country].filter(Boolean).join(', ')}`, copy: clock, query: q, url: searchUrl(q), sub: day });
      }
      const word = defineQuery(q), def = word && this.define.get(word.toLowerCase());
      if (def) items.push({ kind: 'answer', icon: 'book', text: `${def.word}${def.pos ? ` · ${def.pos}` : ''}`, sub: def.defs[0], more: def.defs, url: def.url, source: 'Wiktionary' });
    }
    const own = defineQuery(q) || timeQuery(q) || currencyQuery(q) || unitAnswer(q) || weatherQuery(q);
    const done = this.smartOn() && !own && this.completionOf(q, suggestions);
    const wiki = this.smartOn() ? this.wiki.get(q.toLowerCase()) || (done && this.wiki.get(done)) : null;
    if (wiki) items.push({ kind: 'answer', wiki, text: wiki.title, url: wiki.url });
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

  /** The commands that match the text after ">": every word typed must appear in the name (in the UI language or English). */
  composeCommands(q) {
    const words = plainText(q).split(' ').filter(Boolean);
    return konaCommands()
      .filter((c) => !c.disabled && words.every((w) => plainText(`${c.label} ${c.en}`).includes(w)))
      .slice(0, 12)
      .map((c) => ({ kind: 'command', text: c.label, sub: c.key || '', icon: c.icon, run: c.run }));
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
      : it.kind === 'answer' ? tl('Kona Suggestions')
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
    if (!items.length || !this.input) { this.el.classList.remove('show'); return; }
    this.heading = heading;
    const groupOf = (it) => this.groupOf(it);
    let group = '';
    const rows = items.map((it, i) => {
      const ic = it.icon || { visit: 'globe', go: this.keyword?.kind === 'site' ? 'search' : 'globe', calc: 'calc', tab: 'tabs', fav: 'star', keyword: 'search', engine: 'search' }[it.kind]
        || (it.from === 'history' ? 'clock' : 'search');
      const removable = it.from === 'history' || it.kind === 'visit';
      // sites: their icon, the title and the address below it
      const site = /^https?:/.test(it.url || '') && ['go', 'tab', 'fav', 'visit'].includes(it.kind) && this.keyword?.kind !== 'site';
      const sub = it.kind === 'command' ? (it.sub ? `<kbd class="om-kbd">${escapeHtml(it.sub)}</kbd>` : '')
        : it.sub ? `<span class="om-sub">${site ? '' : '— '}${escapeHtml(it.sub)}</span>` : '';
      const g = groupOf(it);
      const head = g && g !== group ? `<div class="om-head">${escapeHtml(g)}</div>` : '';
      group = g;
      // the Wikipedia summary: picture, title, what it is and the first lines of the article
      if (it.wiki) {
        const c = it.wiki;
        return `${head}<div class="om-row om-wiki${i === sel ? ' sel' : ''}" data-i="${i}" role="option">
          <span class="om-thumb">${c.thumb ? `<img src="${escapeHtml(c.thumb)}" alt="" crossorigin="anonymous" />` : icon('globe')}</span>
          <span class="om-text"><span class="om-title">${escapeHtml(c.title)}</span>${c.description ? `<span class="om-desc">${escapeHtml(c.description)}</span>` : ''}<span class="om-extract">${escapeHtml(c.extract)}</span></span>
          <span class="om-src">${icon('globe')}Wikipedia</span>
          <span class="om-acts">${wikiActs()}</span>
        </div>`;
      }
      return `${head}<div class="om-row${i === sel ? ' sel' : ''} om-${it.kind}${site ? ' om-site' : ''}" data-i="${i}" role="option">
        <span class="om-ic">${site ? siteIcon(it.url) : icon(ic)}</span>
        <span class="om-text"><span class="om-title">${it.kind === 'command' ? escapeHtml(it.text) : this.highlight(it.text)}</span>${it.kind === 'command' ? '' : sub}</span>${it.kind === 'command' ? sub : ''}
        ${removable ? `<button class="om-x" title="${tl('Remove from history')}" tabindex="-1">${icon('x')}</button>` : ''}
      </div>`;
    }).join('');
    // rows that weren't in the last list (an answer arriving) grow into place instead of pushing the list at once
    const was = this.isOpen() ? this.shownKeys : null;
    this.shownKeys = new Set(items.map((it) => `${it.kind}|${it.text}`));
    this.pvKey = null;
    this.el.innerHTML = `<div class="om-body"><div class="om-list${was ? '' : ' om-fresh'}"><div class="om-hl"></div>${heading ? `<div class="om-head">${heading}</div>` : ''}${rows}</div><aside class="om-pv"></aside></div><div class="om-foot"></div>`;
    if (was) $$('.om-row', this.el).forEach((row) => { const it = items[+row.dataset.i]; if (it.kind === 'answer' && !was.has(`${it.kind}|${it.text}`)) row.classList.add('om-in'); });
    $$('.om-wiki img', this.el).forEach((img) => { img.onload = () => tintFrom(img, img.closest('.om-row')); });
    this.place();
    this.el.classList.add('show');
    this.paintSel();
  },
  /** The glass highlight glides to the selected row; the footer shows that row's keys. */
  paintSel() {
    const hl = $('.om-hl', this.el), row = $$('.om-row', this.el)[this.sel];
    if (!hl) return;
    if (!row) { hl.style.opacity = '0'; this.hlBox = null; }
    else {
      const box = [row.offsetLeft, row.offsetTop, row.offsetWidth, row.offsetHeight];
      const put = (b) => { hl.style.transform = `translate(${b[0]}px, ${b[1]}px)`; hl.style.width = `${b[2]}px`; hl.style.height = `${b[3]}px`; };
      // a new list starts the highlight where the old one was, so it keeps gliding instead of jumping
      if (this.hlBox && !hl.style.transform) { hl.style.transition = 'none'; put(this.hlBox); hl.style.opacity = '1'; void hl.offsetWidth; hl.style.transition = ''; }
      put(box); hl.style.opacity = '1'; this.hlBox = box;
    }
    this.paintPreview();
    const foot = $('.om-foot', this.el);
    if (foot) foot.innerHTML = this.keysFor(this.items[this.sel]).map(([k, label]) => `<span><kbd>${escapeHtml(k)}</kbd>${escapeHtml(label)}</span>`).join('');
  },
  /** The preview beside the list: what the selected item is, before opening it. */
  /** The Wikipedia summary the panel shows: the selected search's own, else the one for what was typed (so the panel stays put while moving over other rows). */
  pvWiki() {
    if (!this.smartOn()) return null;
    const typed = this.typed.trim().toLowerCase();
    if (this.pvPick?.typed === typed) return this.pvPick.card; // chosen from the "Also" chips
    const it = this.items[this.sel];
    const text = it && it.kind === 'search' ? (it.query || it.text || '').trim().toLowerCase() : '';
    const found = it?.wiki || (text && this.wiki.get(text)) || this.items.find((x) => x.wiki)?.wiki || null;
    if (found) { this.lastWiki = found; return found; }
    // still typing: the last summary stays (dimmed) until the answer for the new text arrives, so the panel doesn't blink
    const done = this.completionOf(typed);
    const waiting = !hasOwnAnswer(typed) && ((this.wikiAsking === typed && !this.wiki.has(typed)) || (!!done && !this.wiki.has(done)));
    return waiting && this.lastWiki ? { ...this.lastWiki, loading: true } : null;
  },
  paintPreview() {
    const it = this.items[this.sel];
    // a search asks for the Wikipedia summary of its text after a short pause
    const text = it && it.kind === 'search' ? (it.query || it.text || '').trim() : '';
    if (text && this.smartOn() && !this.wiki.has(text.toLowerCase()) && text.length >= 3 && !hasOwnAnswer(text)) {
      this.ask(this.wiki, 'pvTimer', text, () => api?.smartWiki?.(text, wikiLang()) ?? Promise.resolve(null), null, 250);
    }
    const wiki = this.pvWiki();
    const wide = this.el.classList.contains('om-wide');
    if (!!wiki !== wide) { this.place(); if (wiki) $('.om-pv', this.el)?.classList.add('pv-new'); this.hlBox = null; const row = $$('.om-row', this.el)[this.sel]; if (row) { const hl = $('.om-hl', this.el); hl.style.transition = 'none'; hl.style.width = `${row.offsetWidth}px`; void hl.offsetWidth; hl.style.transition = ''; } }
    const pv = $('.om-pv', this.el);
    if (!pv || !wiki || !this.el.classList.contains('om-wide')) return;
    pv.classList.toggle('pv-loading', !!wiki.loading);
    const key = `w|${wiki.url}`;
    if (key === this.pvKey) return;
    this.pvKey = key;
    pv.innerHTML = previewHtml(it, wiki);
    const img = $('.pv-pic img', pv);
    if (img) img.onload = () => tintFrom(img, pv);
    else pv.classList.remove('tinted');
    this.paintFacts(wiki);
  },
  /** Quick facts from Wikidata under the summary, asked once per subject. */
  paintFacts(wiki) {
    if (!wiki.qid) return;
    const fill = (f) => { const box = this.pvKey === `w|${wiki.url}` && $('.pv-facts', this.el); if (box && f) { box.innerHTML = factsHtml(f); box.classList.add('on'); } };
    if (this.facts.has(wiki.qid)) { fill(this.facts.get(wiki.qid)); return; }
    api?.smartFacts?.(wiki.qid, wikiLang()).then((f) => { this.facts.set(wiki.qid, f || null); if (this.facts.size > 100) this.facts.delete(this.facts.keys().next().value); fill(f); }).catch(() => {});
  },
  /** The keys that do something on the selected item. */
  keysFor(it) {
    if (!it) return [['↑↓', tl('Choose')], ['Esc', tl('Close')]];
    if (it.kind === 'command') return [['↵', tl('Run')], ['↑↓', tl('Choose')], ['Esc', tl('Close')]];
    const keys = [['↵', it.kind === 'calc' || it.copy ? tl('Copy') : it.kind === 'tab' ? tl('Switch') : it.kind === 'keyword' ? tl('Search') : tl('Open')]];
    if (it.url || ['search', 'go', 'visit', 'fav'].includes(it.kind)) { if (it.kind !== 'tab' && it.kind !== 'calc' && it.kind !== 'keyword' && it.kind !== 'engine') keys.push(['Alt+↵', tl('New tab')]); }
    if (keywordFor(this.typed.trim()) && !this.keyword) keys.push(['Tab', tl('Search site')]);
    if (it.from === 'history' || it.kind === 'visit') keys.push(['Shift+Del', tl('Remove')]);
    keys.push(['Ctrl+↑↓', tl('Sections')]);
    return keys;
  },

  place() {
    const tab = this.input?.closest('.tab');
    if (!tab) return;
    const r = tab.getBoundingClientRect();
    // wide windows get the preview beside the list (Raycast/Arc style), centred under the bar
    // only when there is a Wikipedia summary to show: an empty panel with just a title helps nobody
    const wide = innerWidth >= 1100 && !this.heading && !this.menuOpen && !!this.pvWiki();
    this.el.classList.toggle('om-wide', wide);
    const width = Math.min(Math.max(r.width, 520) + (wide ? 340 : 0), innerWidth - 16);
    const left = Math.max(8, Math.min(wide ? r.left + r.width / 2 - width / 2 : r.left, innerWidth - width - 8));
    this.el.style.left = `${left}px`;
    this.el.style.width = `${width}px`;
    this.el.style.top = `${r.bottom + 6}px`;
  },

  select(i) {
    if (!this.items.length) return;
    const prev = this.sel;
    this.sel = (i + this.items.length) % this.items.length;
    if (this.sel !== prev) sfx.play('tick');
    $$('.om-row', this.el).forEach((row, j) => row.classList.toggle('sel', j === this.sel));
    this.paintSel();
    const it = this.items[this.sel];
    // the "Press Tab…" row and the calculation answer don't replace the typed text
    if (['keyword', 'calc', 'engine', 'answer', 'command'].includes(it.kind)) { this.input.value = this.typed; return; }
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
    if (e.key === 'Enter' && this.isOpen() && this.items[this.sel]?.kind === 'command') { e.preventDefault(); runCommand(this.items[this.sel]); return true; }
    if (e.key === 'Enter' && this.isOpen() && this.items[this.sel]?.kind === 'engine') { e.preventDefault(); this.chooseEngine(this.items[this.sel]); return true; }
    if (e.key === 'Enter' && e.altKey && this.isOpen() && this.sel >= 0) {
      const it = this.items[this.sel];
      if (['tab', 'calc', 'keyword', 'engine'].includes(it.kind)) return false;
      e.preventDefault();
      const input = this.input;
      input.blur();
      go(newTab(START, false), it);
      return true;
    }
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
        this.paintSel();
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
    // kept when the tab is left for another one, or the window for another app (Alt+Tab), as in Chrome; a click on the page reverts the text
    const leaving = t.id !== activeId || !document.hasFocus();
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

const plainText = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// for the i18n check: the command names below go through tl() by variable
const COMMAND_NAMES = [/*i18n*/'Private browsing', /*i18n*/'Find in page', /*i18n*/'Save to Reading List', /*i18n*/'Print…', /*i18n*/'Take screenshot', /*i18n*/'Zoom in', /*i18n*/'Zoom out',
  /*i18n*/'Actual size', /*i18n*/'Full screen', /*i18n*/'Tab overview', /*i18n*/'Notes', /*i18n*/'Clear browsing data'];
/** Kona's commands for ">": the tab's own menu (context-menu.js) plus the browser's places and tools. */
function konaCommands() {
  const t = active();
  const web = /^https?:/i.test(t?.url || '');
  const c = (en, ic, run, key = '', disabled = false) => ({ en, label: tl(en), icon: ic, run, key, disabled }); // names: see COMMAND_NAMES
  const tabIcons = { 'New tab': 'plus', 'New window': 'restore', Reload: 'reload', Duplicate: 'copy', 'Close tab': 'x', 'Reopen closed tab': 'reload', 'Close other tabs': 'x' };
  const fromTab = tabItems(t).filter((x) => x !== '-').map((x) => ({ en: x.label, label: x.label, icon: tabIcons[x.label] || (/avorit/.test(x.label) ? 'star' : /ute|udo|lenc/i.test(x.label) ? 'volume' : /in|ix|ijar/i.test(x.label) ? 'thumbtack' : 'tabs'), run: x.run, key: x.key || '', disabled: x.disabled }));
  return [
    ...fromTab,
    ...(library.isPrivate() ? [] : [c('Private browsing', 'eyeOff', () => api?.newPrivateWindow(), 'Ctrl+Shift+N')]),
    c('Find in page', 'search', () => findBar.open(), 'Ctrl+F', !t?.wv),
    c('Copy link', 'copy', () => copyText(t.url), '', !web),
    c('Save to Reading List', 'glasses', () => addToReadingList(t), '', !web),
    c('Print…', 'more', () => openPrint(t), 'Ctrl+P', !web),
    c('Take screenshot', 'camera', () => takeScreenshot(), 'Ctrl+Shift+S', !canCapture(t)),
    c('Zoom in', 'plus', () => zoomStep(1), 'Ctrl++', !t?.wv), c('Zoom out', 'plus', () => zoomStep(-1), 'Ctrl+-', !t?.wv), c('Actual size', 'restore', () => zoomReset(), 'Ctrl+0', !t?.wv),
    c('Full screen', 'max', () => api?.toggleFullscreen(), 'F11'),
    c('Tab overview', 'grid', () => toggleOverview(), 'Alt+V'),
    c('Favorites', 'star', () => openSidebarView('bookmarks')), c('Reading List', 'glasses', () => openSidebarView('reading')),
    c('History', 'clock', () => openSidebarView('history')), c('Downloads', 'download', () => openSidebarView('downloads'), 'Ctrl+J'),
    c('Notes', 'note', () => openSidebarView('notes')), c('Style guide', 'palette', () => openSidebarView('guide')),
    c('Clear browsing data', 'trash', () => openClearSheet(), '', library.isPrivate()),
    c('Customize', 'palette', () => toggleCustomize(true), 'Alt+C'),
    c('Settings', 'gear', () => openSettings(), 'Ctrl+,'),
  ];
}
/** Runs a ">" command once the bar has let go of the focus (it may open a sheet or move the focus). */
function runCommand(it) {
  sfx.play('select');
  omnibox.input?.blur();
  requestAnimationFrame(() => it.run());
}
const wikiActs = () => [['open', 'external', tl('Open article')], ['copy', 'copy', tl('Copy summary')], ['images', 'image', tl('Images')], ['bg', 'tabs', tl('Open in background')]]
  .map(([a, ic, label]) => `<button class="om-act" data-act="${a}" title="${escapeHtml(label)}" tabindex="-1">${icon(ic)}<span>${escapeHtml(label)}</span></button>`).join('');
/** The preview panel's content for an item (and the Wikipedia summary that goes with it, if any). */
function previewHtml(it, wiki) {
  if (!it) return '';
  if (wiki) {
    return `${wiki.thumb ? `<div class="pv-pic"><img src="${escapeHtml(wiki.thumb)}" alt="" crossorigin="anonymous" /></div>` : ''}
      <div class="pv-title">${escapeHtml(wiki.title)}</div>${wiki.description ? `<div class="pv-desc">${escapeHtml(wiki.description)}</div>` : ''}
      <div class="pv-facts"></div>
      <p class="pv-extract">${escapeHtml(wiki.extract)}</p>
      <div class="pv-acts">${wikiActs()}</div>
      ${wiki.others?.length ? `<div class="pv-also"><span>${escapeHtml(tl('Also'))}</span>${wiki.others.map((o) => `<button class="pv-other" data-lang="${escapeHtml(o.lang)}" data-key="${escapeHtml(o.key)}" tabindex="-1">${escapeHtml(o.title)}</button>`).join('')}</div>` : ''}
      <div class="pv-src">${icon('globe')}Wikipedia</div>`;
  }
  const site = /^https?:/.test(it.url || '') && ['go', 'tab', 'fav', 'visit'].includes(it.kind);
  const big = (html, cls = '') => `<div class="pv-big ${cls}">${html}</div>`;
  if (site) {
    const what = { tab: tl('Open tab'), fav: tl('Favorite'), visit: tl('History'), go: tl('Go to site') }[it.kind];
    return `${big(siteIcon(it.url), 'pv-site')}<div class="pv-title">${escapeHtml(it.text)}</div>
      <div class="pv-desc pv-url">${escapeHtml(it.url.replace(/^https?:\/\/(www\.)?/, ''))}</div><div class="pv-tag">${escapeHtml(what)}</div>`;
  }
  if (it.kind === 'calc') return `${big(icon('calc'))}<div class="pv-title pv-num">${escapeHtml(it.text)}</div><div class="pv-desc">${escapeHtml(it.sub)}</div>`;
  if (it.kind === 'answer' && it.more) {
    return `${big(icon(it.icon || 'globe'))}<div class="pv-title">${escapeHtml(it.text)}</div>
      <ol class="pv-defs">${it.more.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ol>${it.source ? `<div class="pv-src">${icon('book')}${escapeHtml(it.source)}</div>` : ''}`;
  }
  if (it.kind === 'answer') return `${big(icon(it.icon || 'globe'))}<div class="pv-title">${escapeHtml(it.text)}</div><div class="pv-desc">${escapeHtml(it.sub || '')}</div>`;
  if (it.kind === 'keyword') return `${big(icon('search'))}<div class="pv-title">${escapeHtml(it.text)}</div><div class="pv-desc">${escapeHtml(tl('press Tab'))}</div>`;
  const q = it.query || it.text || '';
  return `${big(icon(it.from === 'history' ? 'clock' : 'search'))}<div class="pv-title">${escapeHtml(q)}</div>
    <div class="pv-desc">${escapeHtml(tl('{engine} Search', { engine: engine().name }))}</div>`;
}
// how-to and shopping searches: no summary for the completion either (the main process has the full rule)
/** Texts with an answer of their own (a meaning, a clock, a rate, a conversion, the weather, a sum, a flight): no Wikipedia panel for them. */
const hasOwnAnswer = (q) => !!(defineQuery(q) || timeQuery(q) || currencyQuery(q) || unitAnswer(q) || weatherQuery(q) || calcAnswer(q) || flightQuery(q));
const INTENT_HINT = /^(?:how\s|como\s|c[oó]mo\s|comprar|buy|best\s|melhor|why\s|por\s*qu)/i;
/** Wikidata facts as label/value rows, dates and numbers in the UI language. */
function factsHtml(f) {
  const date = (d) => { const m = /^(-?\d+)-(\d\d)-(\d\d)/.exec(d); if (!m) return d; const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return m[2] === '01' && m[3] === '01' ? m[1] : dt.toLocaleDateString(i18n.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  const age = (a, b) => { const x = /^(\d+)-(\d\d)-(\d\d)/.exec(a), y = b ? /^(\d+)-(\d\d)-(\d\d)/.exec(b) : null; if (!x) return ''; const end = y ? [+y[1], +y[2], +y[3]] : [new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()]; let n = end[0] - +x[1]; if (end[1] < +x[2] || (end[1] === +x[2] && end[2] < +x[3])) n--; return n >= 0 && n < 130 ? ` (${tln(n, '{n} year', '{n} years')})` : ''; };
  const rows = [
    f.born && [tl('Born'), date(f.born) + (f.died ? '' : age(f.born))], f.died && [tl('Died'), date(f.died) + age(f.born || '', f.died)],
    f.occupation && [tl('Occupation'), f.occupation.join(', ')], f.founded && [tl('Founded'), date(f.founded)], f.founder && [tl('Founded by'), f.founder.join(', ')],
    f.author && [tl('Author'), f.author.join(', ')], f.published && [tl('Published'), date(f.published)],
    f.hq && [tl('Headquarters'), f.hq], f.country && !f.born && [tl('Country'), f.country],
    f.population && [tl('Population'), Number(f.population).toLocaleString(i18n.locale)],
  ].filter(Boolean).slice(0, 4);
  const site = f.website ? `<button class="pv-site-link" data-url="${escapeHtml(f.website)}" tabindex="-1">${icon('external')}${escapeHtml(f.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</button>` : '';
  return rows.map(([k, v]) => `<div><span>${escapeHtml(k)}</span><b>${escapeHtml(v)}</b></div>`).join('') + site;
}
/** A Wikipedia card's button: open, copy the summary, its pictures, or open it in a background tab. */
function wikiAction(act, wiki) {
  const { tab } = omnibox;
  sfx.play('select');
  if (act === 'copy') { copyText(`${wiki.title} — ${wiki.extract}\n${wiki.url}`); return; }
  if (act === 'bg') { openInBackground(wiki.url); return; }
  omnibox.input?.blur();
  if (act === 'images') go(tab, { kind: 'search', text: wiki.title, query: wiki.title, url: searchUrl(wiki.title).replace(/^(https:\/\/www\.google\.[^/]+\/search\?)/, '$1tbm=isch&') });
  else go(tab, { kind: 'go', url: wiki.url, text: wiki.title });
}

/** Tints the answer card with the average color of its picture (Wikipedia allows reading its pixels). */
function tintFrom(img, row) {
  if (!row) return;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 8;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gr = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; }
    row.style.setProperty('--tint', `${Math.round(r / 64)}, ${Math.round(gr / 64)}, ${Math.round(b / 64)}`);
    row.classList.add('tinted');
  } catch { /* a picture without CORS: no tint */ }
}

omnibox.el.addEventListener('mousedown', (e) => {
  e.preventDefault();
  const siteLink = e.target.closest('.pv-site-link');
  if (siteLink && omnibox.input) { const { tab } = omnibox; sfx.play('select'); omnibox.input.blur(); go(tab, { kind: 'go', url: siteLink.dataset.url, text: siteLink.dataset.url }); return; }
  const other = e.target.closest('.pv-other');
  if (other && omnibox.input) {
    sfx.play('select');
    const typed = omnibox.typed.trim().toLowerCase();
    $('.om-pv', omnibox.el)?.classList.add('pv-loading');
    api?.smartWikiPage?.(other.dataset.lang, other.dataset.key).then((card) => {
      if (!card || omnibox.typed.trim().toLowerCase() !== typed) { $('.om-pv', omnibox.el)?.classList.remove('pv-loading'); return; }
      omnibox.pvPick = { typed, card: { ...card, others: (omnibox.pvWiki()?.others || []).filter((o) => o.key !== other.dataset.key) } };
      omnibox.paintPreview();
    }).catch(() => {});
    return;
  }
  const act = e.target.closest('.om-act');
  if (act && omnibox.input) {
    const it = omnibox.items[omnibox.sel];
    const fromRow = act.closest('.om-row');
    const wiki = fromRow ? omnibox.items[+fromRow.dataset.i]?.wiki : omnibox.pvWiki();
    if (wiki) wikiAction(act.dataset.act, wiki);
    return;
  }
  const row = e.target.closest('.om-row');
  if (!row || !omnibox.input) return;
  const it = omnibox.items[+row.dataset.i];
  if (e.target.closest('.om-x')) { omnibox.forget(it); return; }
  if (it.kind === 'keyword') { omnibox.enterKeyword(it.kw); return; }
  if (it.kind === 'engine') { omnibox.chooseEngine(it); return; }
  if (it.kind === 'command') { runCommand(it); return; }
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
    omnibox.paintSel();
  }
});
window.addEventListener('resize', () => { if (omnibox.isOpen()) { omnibox.place(); } });
