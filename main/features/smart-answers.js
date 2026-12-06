'use strict';
// Answers in the address bar (D2): a Wikipedia summary for the selected suggestion and the weather for
// "weather <place>". Keyless public services (Wikipedia's REST API, Open-Meteo). Requests go through an
// in-memory session without cookies, like the search suggestions, and only for what the UI asks
// after a pause (the UI also lets the person turn this off). Flights need nothing from here.
const { session, app } = require('electron');
const { handleUi } = require('../ipc');

// editions the app knows people in (UI languages plus common system ones); anything else falls back to English
const WIKI_LANGS = new Set(['en', 'pt', 'es', 'fr', 'de', 'it', 'ja', 'nl', 'pl', 'ru', 'zh', 'ko', 'sv', 'uk', 'tr', 'ar']);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Does a page name answer the text? "einstein" → "Albert Einstein" yes; "best pizza near me" → "Pizza" no. */
function nameFits(a, t) {
  if (!a || !t) return false;
  const extra = t.split(' ').length - a.split(' ').length; // at most two words more than typed
  return t === a || (extra <= 2 && (t.startsWith(a + ' ') || t.endsWith(' ' + a))) || (a.startsWith(t + ' ') && t.split(' ').length > 1);
}
/** Does a title complete what is being typed? "albert ein" → "Albert Einstein" (the last word half typed). */
function completes(a, t) {
  return a.length >= 5 && t.startsWith(a) && t !== a && t.split(' ').length <= a.split(' ').length + 2;
}
/** The Wikipedia page that answers the text, or null: the first of the top title hits whose title, or the redirect it was found by, fits;
 * the first hit may also just complete a half-typed name. */
function pickWikiPage(q, data) {
  const a = norm(q);
  const pages = Array.isArray(data?.pages) ? data.pages.slice(0, 3) : [];
  const ok = (p) => typeof p?.title === 'string';
  return pages.find((p) => ok(p) && (nameFits(a, norm(p.title)) || nameFits(a, norm(p.matched_title))))
    || (ok(pages[0]) && completes(a, norm(pages[0].title)) ? pages[0] : null); // not through a redirect: "decemb" isn't a band
}
// searches for doing, buying or finding something nearby: a summary of a subject doesn't answer them (as in Safari)
const INTENT = /^(?:how\s+(?:to|do|can|much)|why\s|what\s+to\s|where\s+to\s|por\s*qu[eê]\s|onde\s+(?:comprar|assistir|ver)|promo[cç][aã]o\s|como\s+(?:fazer|faço|faco|fa[cç]o|baixar|usar|tirar|ganhar|ver|ser|se)|c[oó]mo\s+(?:hacer|hago)|receitas?\s|recetas?\s|comprar|buy|cheap|best\s|melhor(?:es)?\s|mejor(?:es)?\s|top\s+\d|login|entrar\s|sign\s+in|download|baixar|descargar|frases?\s|quanto\s+custa|cu[aá]nto\s+cuesta|price\s|pre[cç]o\s|previs[aã]o|hor[aá]rio\s|telefone\s|whatsapp\s+(?:do|da|de))|(?:near\s+me|perto\s+de\s+mim|cerca\s+de\s+m[ií]|barato|baratos|cheap|sale|promo[cç][aã]o|delivery|tonight|hoje\s+[àa]\s+noite)$/i;
// words people add to a subject they look up
const EXTRA = new Set(('history historia wiki wikipedia biografia biography bio idade age filme film movie serie series livro book banda band musica song album '
  + 'ator actor atriz actress cantor cantora singer jogador player clube club time team mapa map bandeira flag populacao population capital significado meaning '
  + 'morte death esposa wife marido husband filhos children altura height fotos photos imagens images patrimonio wealth carreira career resumo summary').split(' '));
// words that say nothing about the subject: left out when weighing how much of the text a title covers
const STOP = new Set(('de da do das dos e o a os as um uma the of and in on at em no na nos nas para por com y el la los las del en que is are '
  + 'idade age altura height quantos anos old how muito melhor best near perto mim me').split(' '));
const words = (s) => norm(s).split(' ').filter((w) => w && !STOP.has(w));
/** Questions and "wiki" around the subject: "quem é Fabio Akita?", "who was Einstein", "lula wikipedia" → the subject. */
function cleanQuery(q) {
  return String(q || '').trim().replace(/[?!.]+$/, '')
    .replace(/^(?:quem\s+(?:é|e|foi|são|sao|eram)|o\s*que\s+(?:é|e|são|sao|foi|significa)|oq\s+(?:é|e)|qual\s+(?:é|e|foi)|who\s+(?:is|was|are|were)|what\s+(?:is|are|was|were)|qui[eé]n\s+(?:es|fue|era)|qu[eé]\s+(?:es|son|fue)|hist[oó]ria\s+(?:de|do|da|del)|history\s+of|wiki(?:pedia)?)\s+/i, '')
    .replace(/\s+(?:wiki(?:pedia)?)$/i, '').trim();
}
/** From a full-text search: the first hit whose title (or the redirect it was found by) covers enough of the text and is mostly made of it.
 * "neymar idade" → Neymar; "best pizza near me" → nothing. */
function pickFromSearch(q, data) {
  const qw = new Set(words(q));
  if (!qw.size) return null;
  const hits = Array.isArray(data?.query?.search) ? data.query.search.slice(0, 5) : [];
  return hits.find((h) => [h?.title, h?.redirecttitle].some((t) => {
    const tw = words(t);
    const shared = tw.filter((w) => qw.has(w)).length;
    // a number in the title (a year, a season) has to be one that was typed: "2027 série c" isn't "2026 Série A"
    if (tw.some((w) => /^\d+$/.test(w) && !qw.has(w))) return false;
    return tw.length && shared && shared / tw.length > 0.6 && shared / qw.size >= 0.5;
  })) || null;
}
/** What the card shows, from the page summary. Disambiguation pages and empty extracts don't make a card. */
function wikiCard(summary, lang) {
  if (!summary || summary.type === 'disambiguation' || typeof summary.extract !== 'string' || !summary.extract.trim()) return null;
  const url = summary.content_urls?.desktop?.page;
  const thumb = summary.thumbnail?.source;
  return {
    lang, qid: /^Q\d{1,12}$/.test(summary.wikibase_item || '') ? summary.wikibase_item : '',
    title: str(summary.title, 200),
    description: str(summary.description, 200),
    extract: str(summary.extract, 600),
    thumb: typeof thumb === 'string' && /^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(thumb) ? thumb : '',
    url: typeof url === 'string' && /^https:\/\/[a-z]+\.wikipedia\.org\//.test(url) ? url : `https://${lang}.wikipedia.org/`,
  };
}

/** Weather answer from Open-Meteo's place search and forecast. */
function weatherCard(place, forecast, fahrenheit) {
  const c = forecast?.current, d = forecast?.daily;
  if (!place || !c || !Number.isFinite(c.temperature_2m)) return null;
  const n = (v) => (Number.isFinite(v) ? Math.round(v) : null);
  return {
    place: str(place.name, 100), region: str(place.admin1, 100), country: str(place.country, 100),
    temp: n(c.temperature_2m), feels: n(c.apparent_temperature), code: Number.isInteger(c.weather_code) ? c.weather_code : -1,
    wind: n(c.wind_speed_10m), high: n(d?.temperature_2m_max?.[0]), low: n(d?.temperature_2m_min?.[0]),
    unit: fahrenheit ? 'F' : 'C', day: c.is_day !== 0,
  };
}

const base = {
  wiki: (lang) => process.env.KONA_WIKI_URL || `https://${lang}.wikipedia.org`,
  geo: () => process.env.KONA_GEO_URL || 'https://geocoding-api.open-meteo.com',
  meteo: () => process.env.KONA_METEO_URL || 'https://api.open-meteo.com',
  fx: () => process.env.KONA_FX_URL || 'https://api.frankfurter.dev',
  wikt: (lang = 'en') => process.env.KONA_WIKT_URL || `https://${lang}.wiktionary.org`,
  wikidata: () => process.env.KONA_WIKIDATA_URL || 'https://query.wikidata.org',
};
/** Wikidata's answer as { born: '1879-03-14', occupation: ['physicist', …], website: 'https://…', … }. Only plain values go through. */
function factsOf(r, props) {
  const rows = Array.isArray(r?.results?.bindings) ? r.results.bindings : [];
  const out = {};
  for (const b of rows) {
    const name = props[String(b?.p?.value || '').split('/').pop()];
    let v = b?.vLabel?.value ?? b?.v?.value;
    if (!name || typeof v !== 'string') continue;
    if (name === 'website') { if (!/^https?:\/\/[^\s"<>]+$/.test(v)) continue; }
    else if (['born', 'died', 'founded', 'published'].includes(name)) { const m = /^-?\d{1,4}-\d\d-\d\d/.exec(v); if (!m) continue; v = m[0]; }
    else if (name === 'population') { if (!/^\d+(\.\d+)?$/.test(v)) continue; }
    else if (/^Q\d+$/.test(v) || /^https?:/.test(v)) continue; // an item without a label in these languages
    v = str(v, 120);
    if (['occupation', 'founder', 'author'].includes(name)) { (out[name] ||= []).length < 3 && !out[name].includes(v) && out[name].push(v); }
    else if (!(name in out) || name === 'population') out[name] = name === 'population' ? String(Math.max(Number(v), Number(out[name] || 0))) : v;
  }
  return Object.keys(out).length ? out : null;
}
/** Wiktionary definitions come as HTML: only the text, entities decoded. */
const textOf = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
/** A word's meanings from Wiktionary's definition API (English Wiktionary: English definitions of words in any language):
 * the entry in the first of the languages given that has one, else in English, else in any language the word exists in. */
function defineCard(word, data, langs) {
  if (!data || typeof data !== 'object') return null;
  const order = [...[].concat(langs), 'en', ...Object.keys(data)];
  const code = order.find((l) => Array.isArray(data[l]) && data[l].some((x) => Array.isArray(x?.definitions)));
  const entries = code ? data[code] : null;
  if (!entries) return null;
  const e = entries.find((x) => Array.isArray(x?.definitions) && x.definitions.some((d) => textOf(d?.definition)));
  if (!e) return null;
  const defs = e.definitions.map((d) => textOf(d?.definition)).filter(Boolean).slice(0, 3).map((d) => str(d, 300));
  return { word: str(word, 40), pos: str(e.partOfSpeech, 40), language: str(e.language, 40), code, defs,
    url: `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g, '_'))}` };
}
/** One line of wikitext as plain text: the words of links and of {{plm|…}}, without other templates, refs, quotes or tags. */
function plainWiki(line) {
  let t = String(line).replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '');
  for (let i = 0; i < 3; i++) {
    t = t.replace(/\{\{plm\|([^{}|]*)[^{}]*\}\}/gi, (_m, w) => w.charAt(0).toUpperCase() + w.slice(1))
      .replace(/\{\{(?:l|ll|link)\|(?:[a-z-]+\|)?([^{}|]*)[^{}]*\}\}/gi, '$1')
      .replace(/\{\{[^{}]*\}\}/g, '');
  }
  t = t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<[^>]+>/g, '');
  return t.replace(/\s+/g, ' ').replace(/^[\s:;,.]+/, '').trim();
}
/** Definitions written in the word's own language, from that language's Wiktionary (its own page layout):
 * Portuguese ("={{-pt-}}=", "==Substantivo==", "# …") and Spanish ("== {{lengua|es}} ==", "=== {{sustantivo femenino|es}} ===", ";1: …"). */
const NATIVE = {
  pt(text) {
    const m = /^=\s*\{\{-pt-\}\}\s*=\s*$/m.exec(text);
    if (!m) return null;
    let sec = text.slice(m.index + m[0].length);
    const end = sec.search(/^=\s*\{\{-[a-z-]+-\}\}\s*=\s*$/m);
    if (end >= 0) sec = sec.slice(0, end);
    for (const part of sec.split(/\n==(?!=)/).slice(1)) {
      const defs = part.split('\n').filter((l) => /^#(?![*:#])/.test(l)).map((l) => plainWiki(l.slice(1))).filter(Boolean);
      if (defs.length) return { pos: plainWiki(part.slice(0, part.indexOf('=='))), defs };
    }
    return null;
  },
  es(text) {
    const m = /^==\s*\{\{lengua\|es\}\}\s*==\s*$/m.exec(text);
    if (!m) return null;
    let sec = text.slice(m.index + m[0].length);
    const end = sec.search(/^==\s*\{\{lengua\|/m);
    if (end >= 0) sec = sec.slice(0, end);
    let pos = '';
    const defs = [];
    for (const line of sec.split('\n')) {
      const h = /^={3,}\s*\{\{([^|}]+)/.exec(line);
      if (h) { if (defs.length) break; pos = h[1].trim(); continue; }
      const d = /^;\d+[^:]*:\s*(.+)$/.exec(line);
      if (d) { const t = plainWiki(d[1]); if (t) defs.push(t); }
    }
    return defs.length ? { pos, defs } : null;
  },
};
function nativeCard(word, data, code) {
  const text = data?.parse?.wikitext;
  const found = typeof text === 'string' && NATIVE[code]?.(text);
  if (!found) return null;
  return { word: str(word, 40), pos: str(found.pos, 40), language: '', code, defs: found.defs.slice(0, 3).map((d) => str(d, 300)),
    url: `https://${code}.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g, '_'))}` };
}
async function getJson(url, timeout = 3000) {
  const ses = session.fromPartition('kona-suggest'); // in memory, no cookies: the same one as the suggestions
  const res = await ses.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(timeout), headers: { 'Api-User-Agent': 'Kona browser (address bar answers)' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function registerSmartAnswers() {
  // each lookup has its own requests, and remembers whether one failed (network, rate limit): "nothing found" is then not an answer to keep
  const requests = (mine) => {
    const safe = (p) => p.catch(() => { mine.failed = true; return null; });
    return {
      summaryOf: async (l, page) => wikiCard(await safe(getJson(`${base.wiki(l)}/api/rest_v1/page/summary/${encodeURIComponent(String(page.key || page.title).replace(/ /g, '_'))}`)), l),
      titleSearch: (l, q) => safe(getJson(`${base.wiki(l)}/w/rest.php/v1/search/title?q=${encodeURIComponent(q)}&limit=5`)),
      fullSearch: (l, q) => safe(getJson(`${base.wiki(l)}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=5&srprop=redirecttitle&srinfo=suggestion&format=json`)),
    };
  };
  /** Other pages the text may mean, for the panel's "Also" chips. */
  const othersOf = (l, list, chosen) => list.filter((p) => typeof p?.title === 'string' && p.title !== chosen && !/\(desambigua|disambiguation|desambiguaci/i.test(p.title))
    .slice(0, 3).map((p) => ({ title: str(p.title, 120), key: str(p.key || p.title.replace(/ /g, '_'), 200), lang: l }));
  handleUi('smart:wiki', async (_e, raw, lang, pageLang) => {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 120 || INTENT.test(raw.trim())) return null;
    const q = cleanQuery(raw);
    if (q.length < 2) return null;
    const mine = { failed: false };
    const card = await lookup(q, lang, requests(mine), typeof pageLang === 'string' ? pageLang.toLowerCase().split('-')[0] : '');
    if (!card && mine.failed) throw new Error('Wikipedia unreachable'); // the UI asks again later instead of keeping "nothing"
    return card;
  });
  async function lookup(q, lang, { summaryOf, titleSearch, fullSearch }, pageLang = '') {
    // like Safari's knowledge answers, not tied to one edition: the UI language's, the system's, then English
    const sys = String(app.getSystemLocale?.() || app.getLocale() || '').slice(0, 2).toLowerCase();
    const langs = [...new Set([/^[a-z]{2,3}$/.test(pageLang) ? pageLang : '', ...[lang, sys, 'en'].filter((l) => WIKI_LANGS.has(l))].filter(Boolean))];
    const tryPages = async (l, pages, list) => {
      for (const page of pages) {
        const card = await summaryOf(l, page);
        if (card) return { ...card, others: othersOf(l, list, card.title) };
      }
      return null;
    };
    // 1) the title search (completes half-typed names, follows redirects)
    const byTitle = await Promise.all(langs.map((l) => titleSearch(l, q)));
    for (const [i, l] of langs.entries()) {
      const page = pickWikiPage(q, byTitle[i]);
      const list = byTitle[i]?.pages || [];
      // a disambiguation page gives way to the next hits
      if (!page) continue;
      // found only through another name ("lula" → the squid's article): the other meanings come from the full-text search, offered as "Also"
      const byOtherName = !nameFits(norm(q), norm(page.title)) && !completes(norm(q), norm(page.title));
      const more = byOtherName ? ((await fullSearch(l, q))?.query?.search || []).map((h) => ({ title: h?.title })) : [];
      const card = await tryPages(l, [page, ...list.filter((p) => p !== page).slice(0, 2)].filter((p) => p === page || nameFits(norm(q), norm(p.title))), [...more, ...list]);
      if (card) return card;
    }
    // 2) without a word people add to a subject: "world war ii history" → "world war ii", "biografia machado de assis" → "machado de assis"
    // (only those words: dropping any word would make "paulo fnoseca" the article "Paulo")
    const ws = q.split(/\s+/);
    if (ws.length >= 2) {
      const shorter = [EXTRA.has(norm(ws.at(-1))) && ws.slice(0, -1).join(' '), EXTRA.has(norm(ws[0])) && ws.slice(1).join(' ')].filter((x) => x && norm(x).length >= 3);
      for (const x of shorter) {
        const found = await Promise.all(langs.map((l) => titleSearch(l, x)));
        for (const [i, l] of langs.entries()) {
          const a = norm(x), page = (found[i]?.pages || []).slice(0, 3).find((p) => typeof p?.title === 'string' && (nameFits(a, norm(p.title)) || nameFits(a, norm(p.matched_title))));
          if (page) { const card = await tryPages(l, [page], found[i].pages); if (card) return card; }
        }
      }
    }
    // 3) the full-text search: a subject inside a longer text, and typing mistakes (its "did you mean")
    const byText = await Promise.all(langs.map((l) => fullSearch(l, q)));
    for (const [i, l] of langs.entries()) {
      const hit = pickFromSearch(q, byText[i]);
      if (hit) { const card = await tryPages(l, [{ title: hit.title }], byTitle[i]?.pages || []); if (card) return card; }
      const fix = str(byText[i]?.query?.searchinfo?.suggestion, 120);
      if (fix && norm(fix) !== norm(q)) {
        const again = await titleSearch(l, fix);
        const page = pickWikiPage(fix, again);
        if (page) { const card = await tryPages(l, [page], again?.pages || []); if (card) return card; }
      }
    }
    return null;
  }
  // a page chosen from the panel's "Also" chips
  handleUi('smart:wikiPage', async (_e, l, key) => {
    if (!WIKI_LANGS.has(l) || typeof key !== 'string' || !key || key.length > 200) return null;
    return requests({}).summaryOf(l, { key });
  });
  // quick facts from Wikidata for the panel: dates, occupation, country, population, founding, headquarters, website
  handleUi('smart:facts', async (_e, qid, lang) => {
    if (typeof qid !== 'string' || !/^Q\d{1,12}$/.test(qid)) return null;
    const l = ['en', 'pt', 'es'].includes(lang) ? lang : 'en';
    const props = { P569: 'born', P570: 'died', P106: 'occupation', P17: 'country', P1082: 'population', P571: 'founded', P159: 'hq', P112: 'founder', P856: 'website', P50: 'author', P577: 'published' };
    const query = `SELECT ?p ?v ?vLabel WHERE { VALUES ?p { ${Object.keys(props).map((k) => `wdt:${k}`).join(' ')} } wd:${qid} ?p ?v . SERVICE wikibase:label { bd:serviceParam wikibase:language "${l},en". } } LIMIT 60`;
    try {
      const r = await getJson(`${base.wikidata()}/sparql?format=json&query=${encodeURIComponent(query)}`, 4000);
      return factsOf(r, props);
    } catch { return null; }
  });
  // exchange rates (the European Central Bank's, through Frankfurter)
  handleUi('smart:fx', async (_e, amount, from, to) => {
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12 || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) || from === to) return null;
    try {
      const r = await getJson(`${base.fx()}/v1/latest?amount=${amount}&from=${from}&to=${to}`);
      const value = r?.rates?.[to];
      return Number.isFinite(value) ? { amount, from, to, value, date: str(r.date, 10) } : null;
    } catch { return null; }
  });
  // the time in a place: Open-Meteo finds the place and its time zone; the clock is the computer's
  handleUi('smart:time', async (_e, place, big, lang) => {
    if (typeof place !== 'string' || !place.trim() || place.length > 60) return null;
    const l = ['en', 'pt', 'es'].includes(lang) ? lang : 'en';
    try {
      // the name in any of the three languages ("Tóquio" is only Tokyo in Portuguese); the most populous match wins
      const found = await Promise.all([l, ...['en', 'pt', 'es'].filter((x) => x !== l)].map((x) =>
        getJson(`${base.geo()}/v1/search?name=${encodeURIComponent(place.trim())}&count=5&language=${x}&format=json`).catch(() => null)));
      const all = found.flatMap((g) => (Array.isArray(g?.results) ? g.results : []));
      const p = all.sort((a, b) => (b?.population || 0) - (a?.population || 0))[0] || null;
      if (!p || typeof p.timezone !== 'string' || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(p.timezone)) return null;
      if (big && !(p.population >= 100000)) return null;
      return { place: str(p.name, 100), country: str(p.country, 100), tz: p.timezone };
    } catch { return null; }
  });
  handleUi('smart:define', async (_e, word, lang, pageLang) => {
    if (typeof word !== 'string' || !word.trim() || word.length > 40) return null;
    const w = word.trim();
    // which language the word is in, with nothing to set up: the page's, then the UI's and Windows' languages; else any it exists in
    const code = (l) => (typeof l === 'string' && /^[a-z]{2,3}(-|$)/i.test(l) ? l.toLowerCase().split('-')[0] : null);
    const langs = [...new Set([code(pageLang), code(lang), ...(app.getPreferredSystemLanguages?.() || []).map(code)].filter(Boolean))];
    try {
      // Wiktionary keeps lower-case entries; a capitalised word is tried as typed only after that
      for (const t of [...new Set([w.toLowerCase(), w])]) {
        const slug = encodeURIComponent(t.replace(/ /g, '_'));
        const data = await getJson(`${base.wikt()}/api/rest_v1/page/definition/${slug}`).catch(() => null);
        const card = defineCard(t, data, langs);
        // written in the word's own language where that Wiktionary is read (Portuguese, Spanish); English definitions otherwise
        const own = (card ? [card.code] : langs).find((l) => NATIVE[l]);
        if (own && (!card || card.code === own)) {
          const native = nativeCard(t, await getJson(`${base.wikt(own)}/w/api.php?action=parse&page=${slug}&prop=wikitext&format=json&formatversion=2`).catch(() => null), own);
          if (native) return native;
        }
        if (card) return card;
      }
      return null;
    } catch { return null; }
  });
  handleUi('smart:weather', async (_e, place, lang) => {
    if (typeof place !== 'string' || !place.trim() || place.length > 80) return null;
    const l = ['en', 'pt', 'es'].includes(lang) ? lang : 'en';
    // Fahrenheit where people read it (the United States and a few others)
    const fahrenheit = /-(US|LR|MM)$/i.test(app.getSystemLocale?.() || app.getLocale());
    try {
      const geo = await getJson(`${base.geo()}/v1/search?name=${encodeURIComponent(place.trim())}&count=1&language=${l}&format=json`);
      const p = Array.isArray(geo?.results) ? geo.results[0] : null;
      if (!p || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) return null;
      const f = await getJson(`${base.meteo()}/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}`
        + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day&daily=temperature_2m_max,temperature_2m_min'
        + `&timezone=auto&forecast_days=1${fahrenheit ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : ''}`);
      return weatherCard(p, f, fahrenheit);
    } catch { return null; }
  });
}

module.exports = { registerSmartAnswers, pickWikiPage, pickFromSearch, cleanQuery, factsOf, INTENT, wikiCard, weatherCard, defineCard, nativeCard, plainWiki };
