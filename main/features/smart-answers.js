'use strict';
// Answers in the address bar (D2): a Wikipedia summary for the selected suggestion and the weather for
// "weather <place>". Keyless public services (Wikipedia's REST API, Open-Meteo). Requests go through an
// in-memory session without cookies, like the search suggestions, and only for what the UI asks
// after a pause (the UI also lets the person turn this off). Flights need nothing from here.
const { session, app } = require('electron');
const { handleUi } = require('../ipc');

const WIKI_LANGS = new Set(['en', 'pt', 'es']);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The Wikipedia page that answers the text, or null: the top title search hit must match what was typed. */
function pickWikiPage(q, data) {
  const page = Array.isArray(data?.pages) ? data.pages[0] : null;
  if (!page || typeof page.title !== 'string') return null;
  const a = norm(q), t = norm(page.title);
  if (!a || !t) return null;
  // "einstein" → "Albert Einstein" yes; "best pizza near me" → "Pizza" no; at most two words more than typed
  const extra = t.split(' ').length - a.split(' ').length;
  const ok = t === a || (extra <= 2 && (t.startsWith(a + ' ') || t.endsWith(' ' + a))) || (a.startsWith(t + ' ') && t.split(' ').length > 1);
  return ok ? page : null;
}
/** What the card shows, from the page summary. Disambiguation pages and empty extracts don't make a card. */
function wikiCard(summary, lang) {
  if (!summary || summary.type === 'disambiguation' || typeof summary.extract !== 'string' || !summary.extract.trim()) return null;
  const url = summary.content_urls?.desktop?.page;
  const thumb = summary.thumbnail?.source;
  return {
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
};
async function getJson(url) {
  const ses = session.fromPartition('kona-suggest'); // in memory, no cookies: the same one as the suggestions
  const res = await ses.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(3000), headers: { 'Api-User-Agent': 'Kona browser (address bar answers)' } });
  if (!res.ok) return null;
  return res.json();
}

function registerSmartAnswers() {
  handleUi('smart:wiki', async (_e, q, lang) => {
    if (typeof q !== 'string' || !q.trim() || q.length > 120) return null;
    const l = WIKI_LANGS.has(lang) ? lang : 'en';
    try {
      const found = await getJson(`${base.wiki(l)}/w/rest.php/v1/search/title?q=${encodeURIComponent(q.trim())}&limit=1`);
      const page = pickWikiPage(q, found);
      if (!page) return null;
      const summary = await getJson(`${base.wiki(l)}/api/rest_v1/page/summary/${encodeURIComponent(String(page.key || page.title).replace(/ /g, '_'))}`);
      return wikiCard(summary, l);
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

module.exports = { registerSmartAnswers, pickWikiPage, wikiCard, weatherCard };
