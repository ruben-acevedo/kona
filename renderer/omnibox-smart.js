'use strict';
// Smarter address bar (N12): calculations, search inside sites (shortcuts with Tab) and Kona's
// shortcuts (@tabs, @favorites, @history). The pure parts live here; the list itself is omnibox.js.

/* ───────────── Calculations ─────────────
   Own calculator (nothing typed is executed as code): + − × ÷ ^ %, parentheses,
   "15% of 80". Decimal comma in the languages that use it. */
function calcAnswer(input) {
  let s = String(input || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s || s.length > 120) return null;
  s = s.replace(/^=\s*/, '').replace(/=$/, '');
  // "15% de 80", "15% of 80", "15% del 80"
  const pct = /^(-?[\d.,]+)\s*%\s*(?:de|do|da|of|del)\s+(-?[\d.,]+)$/.exec(s);
  if (pct) s = `(${pct[1]})/100*(${pct[2]})`;
  // "200 + 10%" = 220, "200 - 10%" = 180 (like calculators)
  const plusPct = !pct && /^(.+?)\s*([+-])\s*([\d.,]+)\s*%$/.exec(s);
  if (plusPct) s = `(${plusPct[1]})*(1${plusPct[2]}(${plusPct[3]})/100)`;
  if (!/^[\d\s.,+\-*/x×÷^()%]+$/.test(s)) return null;
  // needs a real calculation: a number alone (or "50%") doesn't become an answer
  if (!pct && !/[+\-*/x×÷^]/.test(s.replace(/^\s*-/, ''))) return null;
  const commaDecimal = i18n.lang !== 'en';
  const num = (t) => {
    let x = t;
    if (commaDecimal) x = x.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); // 1.234,5 → 1234.5
    else x = x.replace(/,(?=\d{3}(\D|$))/g, ''); // 1,234.5 → 1234.5
    return /^\d*\.?\d+$|^\d+\.$/.test(x) ? Number(x) : NaN;
  };
  // tokens
  const tokens = [];
  const re = /\s*([\d.,]+|[+\-*/x×÷^()%])/gy;
  let m;
  let end = 0; // how far the text was read (the "sticky" search goes back to 0 when it ends)
  while ((m = re.exec(s))) {
    end = re.lastIndex;
    const t = m[1];
    if (/^[\d.,]+$/.test(t)) { const v = num(t); if (Number.isNaN(v)) return null; tokens.push({ v }); }
    else tokens.push({ op: { x: '*', '×': '*', '÷': '/' }[t] || t });
  }
  if (s.slice(end).trim()) return null;
  // recursive descent: expr = term (± term)*; term = factor (×÷ factor)*; factor = base (^ factor)?; base = ±base | number% | (expr)
  let i = 0;
  const peek = () => tokens[i]?.op;
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') { const o = tokens[i++].op; const r = term(); v = o === '+' ? v + r : v - r; }
    return v;
  }
  function term() {
    let v = factor();
    while (peek() === '*' || peek() === '/') { const o = tokens[i++].op; const r = factor(); v = o === '*' ? v * r : v / r; }
    return v;
  }
  function factor() {
    const b = base();
    if (peek() === '^') { i++; return b ** factor(); }
    return b;
  }
  function base() {
    const t = tokens[i];
    if (!t) throw new Error('end');
    if (t.op === '-') { i++; return -base(); }
    if (t.op === '+') { i++; return base(); }
    if (t.op === '(') { i++; const v = expr(); if (tokens[i]?.op !== ')') throw new Error(')'); i++; return pctOf(v); }
    if (t.v !== undefined) { i++; return pctOf(t.v); }
    throw new Error('token');
  }
  const pctOf = (v) => { if (peek() === '%') { i++; return v / 100; } return v; };
  let value;
  try { value = expr(); } catch { return null; }
  if (i !== tokens.length || !Number.isFinite(value)) return null;
  // rounding to 10 decimals overflows for huge results (10^300): they keep their value as is
  const scaled = value * 1e10;
  const rounded = Number.isFinite(scaled) ? Math.round(scaled) / 1e10 : value;
  return {
    value: rounded,
    text: rounded.toLocaleString(i18n.locale, { maximumFractionDigits: 10, useGrouping: Math.abs(rounded) >= 10000 }),
  };
}

/* ───────────── Search inside sites ─────────────
   Each shortcut: { id, name, keyword, url (with %s in place of the text) }. The built-in list follows the
   language; editing in Settings saves the person's list (settings.siteSearch). */
function defaultSiteSearches() {
  const lang = i18n.lang;
  const wiki = lang === 'pt-BR' ? 'pt' : lang === 'es' ? 'es' : 'en';
  const list = [
    { id: 'youtube', name: 'YouTube', keyword: 'yt', url: 'https://www.youtube.com/results?search_query=%s' },
    { id: 'wikipedia', name: 'Wikipedia', keyword: 'w', url: `https://${wiki}.wikipedia.org/w/index.php?search=%s` },
    { id: 'maps', name: 'Google Maps', keyword: 'maps', url: 'https://www.google.com/maps/search/%s' },
    { id: 'amazon', name: 'Amazon', keyword: 'amz', url: lang === 'pt-BR' ? 'https://www.amazon.com.br/s?k=%s' : lang === 'es' ? 'https://www.amazon.es/s?k=%s' : 'https://www.amazon.com/s?k=%s' },
    { id: 'github', name: 'GitHub', keyword: 'gh', url: 'https://github.com/search?q=%s' },
  ];
  if (lang === 'pt-BR') list.splice(4, 0, { id: 'mercadolivre', name: 'Mercado Livre', keyword: 'ml', url: 'https://lista.mercadolivre.com.br/%s' });
  return list;
}
const siteSearches = () => (Array.isArray(settings.siteSearch) ? settings.siteSearch : defaultSiteSearches())
  .filter((s) => s && s.name && s.keyword && /^https?:\/\/.+%s/.test(s.url || ''));
const siteHost = (s) => { try { return new URL(s.url.replace('%s', 'x')).hostname.replace(/^(www|lista|listado)\./, ''); } catch { return ''; } };
/** The site search address (empty text: the site's home page). */
function siteSearchUrl(s, q) {
  if (!q.trim()) { try { return new URL(s.url.replace('%s', '')).origin + '/'; } catch { return null; } }
  return s.url.replace('%s', encodeURIComponent(q.trim()).replace(/%20/g, '+'));
}

/* ───────────── Kona shortcuts: only tabs, only favorites, only history ───────────── */
const SCOPES = [
  { id: 'tabs', words: ['@tabs', '@abas', '@pestañas', '@pestanas'], label: /*i18n*/'Search tabs', icon: 'tabs' },
  { id: 'favorites', words: ['@favorites', '@bookmarks', '@favoritos'], label: /*i18n*/'Search favorites', icon: 'star' },
  { id: 'history', words: ['@history', '@historico', '@histórico', '@historial'], label: /*i18n*/'Search history', icon: 'clock' },
];

/**
 * What the typed text can become with Tab (or a space after the exact shortcut):
 * { kind: 'site', site } | { kind: 'scope', scope } | null. exact: the text is the shortcut itself.
 */
function keywordFor(typed) {
  const q = String(typed || '').trim().toLowerCase();
  if (!q || /\s/.test(q)) return null;
  if (q.startsWith('@')) {
    const scope = SCOPES.find((s) => s.words.some((w) => w.startsWith(q) && q.length >= 2));
    return scope ? { kind: 'scope', scope, exact: scope.words.includes(q) } : null;
  }
  const list = siteSearches();
  const exact = list.find((s) => s.keyword.toLowerCase() === q);
  if (exact) return { kind: 'site', site: exact, exact: true };
  if (q.length < 3) return null;
  const site = list.find((s) => s.name.toLowerCase().replace(/\s+/g, '').startsWith(q) || siteHost(s).startsWith(q.replace(/^www\./, '')));
  return site ? { kind: 'site', site, exact: false } : null;
}

/* ───────────── Answers while typing (D2): weather and flights ─────────────
   "weather lisbon", "lisbon weather", "tempo em Lisboa", "clima en Madrid" → the place.
   "LA 3456", "flight AA100", "voo G3 1234" → the flight. Only patterns: nothing leaves until the
   omnibox asks (weather) and flights only make a link to FlightAware. */
const WEATHER_PATTERNS = [
  /^(?:weather|forecast)\s+(?:in|for|at)?\s*(.+)$/i,
  /^(.+?)\s+(?:weather|forecast)$/i,
  /^(?:previs[aã]o\s+do\s+)?tempo\s+(?:em|no|na|de|para)\s+(.+)$/i,
  /^clima\s+(?:em|no|na|de|en|para)?\s*(.+)$/i,
  /^(?:el\s+)?tiempo\s+(?:en|de|para)\s+(.+)$/i,
  /^(.+?)\s+(?:clima|tempo|tiempo)$/i,
];
// "weather", "clima", "tempo hoje"… with no place: the weather where the computer is
const WEATHER_HERE = /^(?:weather|forecast|clima|tempo|previs[aã]o do tempo|(?:el )?tiempo)(?: (?:today|now|hoje|agora|hoy|ahora))?$/i;
/** The city of the computer's time zone ("America/Sao_Paulo" → "Sao Paulo"): nothing is sent to find it. */
function localPlace() {
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
  return /^(?:America|Europe|Asia|Africa|Australia|Pacific|Atlantic|Indian)\//.test(tz) ? tz.split('/').pop().replace(/_/g, ' ') : null;
}
function weatherQuery(text, here = localPlace()) {
  const s = String(text || '').trim().replace(/\s+/g, ' ');
  if (s.length < 4 || s.length > 80 || /[/:@]/.test(s)) return null;
  if (WEATHER_HERE.test(s)) return here || null;
  for (const re of WEATHER_PATTERNS) {
    const m = re.exec(s);
    const place = m?.[1]?.trim().replace(/[?!.]+$/, '');
    if (place && place.length >= 2 && !/^(today|hoje|hoy|now|agora|ahora|tomorrow|amanh[aã]|ma[nñ]ana)$/i.test(place)) return place;
  }
  return null;
}
// Common airline codes (IATA): a bare "LA 3456" is a flight only for a known airline;
// with "flight/voo/vuelo" in front, any code counts.
const AIRLINES = new Set(('AA AC AD AF AM AR AS AV AY AZ B6 BA CA CM CX CZ DL EK EY F9 FR G3 IB JJ JL KL LA LH LX ' +
  'MU NH NK OS QF QR SK SN SQ SU TK TP U2 UA UX VS VY WN WS H2 JA 2Z O6 AT ET SA MS ' +
  'HA NZ VA KE OZ CI BR MH TG GA VN EI LO A3 SV WY PC W6 DY D8 Y4 5J G4 SY HU 3K TR FZ').split(' '));
function flightQuery(text) {
  const s = String(text || '').trim();
  const m = /^(?:(?:flight|voo|vuelo|v[oô]o)\s+)?([a-z][a-z0-9]|[0-9][a-z])\s?(\d{1,4})$/i.exec(s);
  if (!m) return null;
  const code = m[1].toUpperCase();
  const named = /^(flight|voo|vuelo|v[oô]o)\s/i.test(s);
  if (!named && !AIRLINES.has(code)) return null;
  const number = String(Number(m[2]));
  return { code, number, id: code + number, url: `https://www.flightaware.com/live/flight/${code}${number}` };
}
/** Short description of an Open-Meteo weather code (WMO) and the icon that goes with it. */
function weatherLook(code, day = true) {
  if (code === 0) return { text: /*i18n*/'Clear sky', icon: day ? 'sun' : 'moon' };
  if (code === 1 || code === 2) return { text: /*i18n*/'Partly cloudy', icon: 'cloud' };
  if (code === 3) return { text: /*i18n*/'Overcast', icon: 'cloud' };
  if (code === 45 || code === 48) return { text: /*i18n*/'Fog', icon: 'cloud' };
  if (code >= 51 && code <= 57) return { text: /*i18n*/'Drizzle', icon: 'rain' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { text: /*i18n*/'Rain', icon: 'rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { text: /*i18n*/'Snow', icon: 'snow' };
  if (code >= 95 && code <= 99) return { text: /*i18n*/'Thunderstorm', icon: 'storm' };
  return { text: '', icon: 'cloud' };
}
/** Wikipedia edition for the UI language. */
const wikiLang = () => (i18n.lang === 'pt-BR' ? 'pt' : i18n.lang === 'es' ? 'es' : 'en');
