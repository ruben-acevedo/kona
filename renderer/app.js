'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const api = window.kona;
const params = new URLSearchParams(location.search);

/* ───────────── Icons ───────────── */
const ICONS = {
  gauge: '<path d="M4.6 16.5a8 8 0 1 1 14.8 0"/><path d="M12 13.2l3.6-3.8"/><circle cx="12" cy="13.5" r="1.2"/>',
  sidebar: '<rect x="3" y="4.5" width="18" height="15" rx="3.5"/><path d="M9.5 4.5v15"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  forward: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  reload: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.5H15"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  tabs: '<rect x="3.5" y="6.5" width="17" height="13" rx="3"/><path d="M7 6.5V5.8A1.8 1.8 0 0 1 8.8 4h6.4A1.8 1.8 0 0 1 17 5.8v.7"/>',
  hand: '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11"/><path d="M11 10.5V5a1.5 1.5 0 0 1 3 0v6"/><path d="M14 10.5V6.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.6-2.2L3.6 15a1.5 1.5 0 0 1 2.2-2L8 15"/>',
  folder: '<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h3.6l2 2h7.4a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  book: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15.5H5.5A1.5 1.5 0 0 1 4 18z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15.5h5.5A1.5 1.5 0 0 0 20 18z"/>',
  glasses: '<circle cx="6.5" cy="14.5" r="3.5"/><circle cx="17.5" cy="14.5" r="3.5"/><path d="M10 14.5a2 2 0 0 1 4 0"/><path d="M3 14l2-7h2M21 14l-2-7h-2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6z"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  puzzle: '<path d="M10 4.8a2 2 0 1 1 4 0V6h3.5A1.5 1.5 0 0 1 19 7.5V11h-1.2a2 2 0 1 0 0 4H19v3.5a1.5 1.5 0 0 1-1.5 1.5H14v-1.2a2 2 0 1 0-4 0V20H6.5A1.5 1.5 0 0 1 5 18.5V15h1.2a2 2 0 1 0 0-4H5V7.5A1.5 1.5 0 0 1 6.5 6H10z"/>',
  store: '<path d="M4 9h16l-1.2 9.6A1.6 1.6 0 0 1 17.2 20H6.8a1.6 1.6 0 0 1-1.6-1.4z"/><path d="M8.5 9V7.5a3.5 3.5 0 0 1 7 0V9"/>',
  chevron: '<path d="m8 10 4 4 4-4"/>',
  star: '<path d="m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.6A7.6 7.6 0 0 0 6.9 6.6l-2.3-1-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 0 0 2.6 1.5l.5 2.6h4l.5-2.6a7.6 7.6 0 0 0 2.6-1.5l2.3 1 2-3.4z"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
  thumbtack: '<path d="M9 4.5h6M10 4.5v5.2L7.5 13h9L14 9.7V4.5M12 13v6.5"/>',
  volume: '<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="M15 9.2a4 4 0 0 1 0 5.6M17.6 6.8a7.5 7.5 0 0 1 0 10.4"/>',
  volumeOff: '<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="m15.5 9.5 5 5M20.5 9.5l-5 5"/>',
  popupBlocked: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M3.5 9h17"/><path d="m10 12.5 4 4M14 12.5l-4 4"/>',
  translate: '<path d="M4 5.5h9M8.5 4v1.5M6 5.5c.6 2.8 2.6 5 5.5 6.2M11 5.5c-.7 3-2.8 5.6-6.5 7"/><path d="m12.5 20 3.7-9 3.8 9M13.8 17h4.8"/>',
  reader: '<rect x="4.5" y="4" width="15" height="16" rx="2.5"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/>',
  speaker: '<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="M15 9.2a4 4 0 0 1 0 5.6"/>',
  key: '<circle cx="8" cy="14.5" r="3.8"/><path d="m10.7 11.8 8.3-8.3M15.5 7.3l2.2 2.2M17.6 5.2l1.6 1.6"/>',
  eye: '<path d="M2.8 12s3.4-6.2 9.2-6.2 9.2 6.2 9.2 6.2-3.4 6.2-9.2 6.2S2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeOff: '<path d="M2.8 12s3.4-6.2 9.2-6.2c1.6 0 3 .5 4.2 1.1M21.2 12s-3.4 6.2-9.2 6.2c-1.6 0-3-.5-4.2-1.1"/><path d="M4 20 20 4"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  pin: '<path d="M12 21s6.5-6.1 6.5-11.2a6.5 6.5 0 0 0-13 0C5.5 14.9 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.4"/>',
  bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  clipboard: '<rect x="5.5" y="5" width="13" height="15.5" rx="2.5"/><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/>',
  external: '<path d="M13.5 4.5h6v6M19.5 4.5l-8 8"/><path d="M17.5 13.5v4a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h4"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
  play: '<path d="M8.5 6.2v11.6a.8.8 0 0 0 1.2.7l9.2-5.8a.8.8 0 0 0 0-1.4L9.7 5.5a.8.8 0 0 0-1.2.7z"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3.5"/>',
  calc: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8.5 7.5h7"/><path d="M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01" stroke-width="2.4"/>',
  music: '<path d="M9 17.5V6.5l10-2v11"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
  prevTrack: '<path d="M18 6.6v10.8a.6.6 0 0 1-.9.5L9.6 12.5a.6.6 0 0 1 0-1l7.5-5.4a.6.6 0 0 1 .9.5z"/><path d="M6.5 6v12"/>',
  nextTrack: '<path d="M6 6.6v10.8a.6.6 0 0 0 .9.5l7.5-5.4a.6.6 0 0 0 0-1L6.9 6.1a.6.6 0 0 0-.9.5z"/><path d="M17.5 6v12"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  cookie: '<path d="M20.5 12.5A8.5 8.5 0 1 1 11.5 3.5a3 3 0 0 0 3.6 3.4 3 3 0 0 0 3.3 3.6 2.5 2.5 0 0 0 2.1 2z"/><circle cx="9" cy="10" r=".9"/><circle cx="14" cy="15" r=".9"/><circle cx="9.5" cy="15.5" r=".9"/>',
  installApp: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M8.5 20h7M12 7.5v5.5M9.5 10.5 12 13l2.5-2.5"/>',
  openApp: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M8.5 20h7M10 12.5l4-4M10.5 8.5H14V12"/>',
  more: '<circle cx="12" cy="5.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="18.5" r="1.3"/>',
  codeOff: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/><path d="M4 4l16 16"/>',
  code: '<path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.3-1.5-1.3-2.8 0-1 .8-1.8 1.8-1.8h2.2a4 4 0 0 0 4-4C20.5 6.8 16.7 3.5 12 3.5z"/><circle cx="7.8" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.8" r="1"/>',
  loupe: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z"/>',
  rain: '<path d="M7 15h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 8a3.5 3.5 0 0 0 1 7z"/><path d="m8 18-1 2.5M12 18l-1 2.5M16 18l-1 2.5"/>',
  snow: '<path d="M7 15h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 8a3.5 3.5 0 0 0 1 7z"/><path d="M8 19h.01M12 20.5h.01M16 19h.01"/>',
  storm: '<path d="M7 15h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 8a3.5 3.5 0 0 0 1 7z"/><path d="m12.5 15-2 3.5h3l-2 3.5"/>',
  tag: '<path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1a1 1 0 0 1 .7.3l7.4 7.4a1 1 0 0 1 0 1.4l-8.1 8.1a1 1 0 0 1-1.4 0l-7.4-7.4a1 1 0 0 1-.3-.7z"/><circle cx="8.3" cy="8.3" r="1.4"/>',
  plane: '<path d="M21 15.5v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0v5l-8 5v2l8-2.5v5l-2 1.5V21l3.5-1 3.5 1v-1.5l-2-1.5v-5z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5s1.1-6.1 3.5-8.5z"/>',
  pencil: '<path d="M15.5 5.5l3 3L9 18H6v-3z"/><path d="M13.5 7.5l3 3"/>',
  note: '<path d="M5.5 4.5h13v9.5l-5 5.5h-8z"/><path d="M13.5 19.5V14h5"/><path d="M9 9h6"/>',
  check: '<path d="m5.5 12.5 4 4 9-9"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5"/>',
};
const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const hydrateIcons = (root = document) =>
  $$('[data-icon]', root).forEach((el) => {
    if (!el.querySelector('svg')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
  });

const WIN_ICONS = {
  max: '<svg viewBox="0 0 16 16"><rect x="3.5" y="3.5" width="9" height="9" rx="2"/></svg>',
  restore: '<svg viewBox="0 0 16 16"><rect x="3" y="5.5" width="7.5" height="7.5" rx="1.8"/><path d="M5.5 5.5V4.8A1.8 1.8 0 0 1 7.3 3h3.9A1.8 1.8 0 0 1 13 4.8v3.9a1.8 1.8 0 0 1-1.8 1.8h-.7"/></svg>',
};

/* ───────────── Utilities ───────────── */
const START = 'kona://start';
const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
};
const brandOf = (url) => {
  const host = hostOf(url);
  if (/^[\d.:]+$/.test(host) || host === 'localhost') return host; // IP / localhost: no "brand"
  const parts = host.split('.');
  return parts.length > 1 ? parts[parts.length - 2] : parts[0];
};
const monogram = (name) => `<span class="mono">${(name[0] || '?').toUpperCase()}</span>`;
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function luminance(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const ENGINES = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' },
  ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=' },
};
const engine = () => ENGINES[settings.searchEngine] || ENGINES.google;
const isSearchUrl = (url) => Object.values(ENGINES).some((e) => url.startsWith(e.url));
/**
 * Search address. On Google, in the same format as Chrome's address bar (oq, sourceid,
 * ie): a bare "/search?q=" from a new client is the pattern of bots that scrape
 * results, and the first search hit the "I'm not a robot" check.
 */
function searchUrl(q, typed = q, engineId = null) {
  const e = ENGINES[engineId] || engine();
  const enc = encodeURIComponent(q);
  if (e === ENGINES.google) return `${e.url}${enc}&oq=${encodeURIComponent(typed)}&sourceid=chrome&ie=UTF-8`;
  return e.url + enc;
}
const SETTINGS = 'kona://settings';
const isInternal = (url) => url === START || url === SETTINGS;

function toUrl(input) {
  const q = input.trim();
  if (!q) return null;
  if (/^(https?|file|about|data):/i.test(q) || /^view-source:https?:/i.test(q)) return q;
  if (/^kona:\/\/(settings|configura[cç](o|õ)es)\/?$/i.test(q)) return SETTINGS;
  if (/^localhost(:\d+)?(\/|$)/i.test(q) || /^[\d.]+(:\d+)?(\/|$)/.test(q)) return 'http://' + q;
  if (/^[^\s]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(q)) return 'https://' + q;
  return searchUrl(q);
}

// Icons bundled with the app for popular sites whose icon isn't at the default address
// (or that require sign-in): they show up right away, without the network (renderer/sites/)
const LOCAL_ICONS = {
  'mail.google.com': 'gmail.png', 'chatgpt.com': 'chatgpt.png', 'youtube.com': 'youtube.png',
  'reddit.com': 'reddit.png', 'netflix.com': 'netflix.png', 'web.whatsapp.com': 'whatsapp.png',
  'en.wikipedia.org': 'wikipedia.png', 'instagram.com': 'instagram.webp', 'open.spotify.com': 'spotify.png',
};

// Icons the pages themselves declared (<link rel="icon">), by host: sites like framer.com keep theirs on another
// address, not at /apple-touch-icon.png or /favicon.ico
const PAGE_ICONS_KEY = 'kona.pageIcons';
const pageIcons = (() => { try { return JSON.parse(localStorage.getItem(PAGE_ICONS_KEY)) || {}; } catch { return {}; } })();
function rememberPageIcon(url, icon) {
  const host = hostOf(url);
  if (!host || !/^https:\/\//.test(icon || '') || pageIcons[host] === icon || library.isPrivate?.()) return;
  pageIcons[host] = icon;
  try { localStorage.setItem(PAGE_ICONS_KEY, JSON.stringify(pageIcons)); } catch { /* no space: the letter shows */ }
}

/** An image from a page, for the UI to show. In a private window it goes through that window's session, in memory:
 *  loaded directly, it would stay in the disk cache of the UI's own session. */
const pageImage = (url) => (library.isPrivate() && /^https?:/i.test(url || '')
  ? `kona-icon://site/?p=${library.partition()}&u=${encodeURIComponent(url)}` : url);

/** Site icon: the bundled icon, or the one Kona keeps for the site (main/features/site-icons.js: the site's large icon,
 *  the icon the page declared or the favicon, fetched once without cookies), finally the letter. */
function siteIcon(url, letterClass = '') {
  const origin = (() => { try { return new URL(url).origin; } catch { return ''; } })();
  const letter = brandOf(url)[0]?.toUpperCase() || '?';
  const kept = `kona-icon://site/?o=${encodeURIComponent(origin)}${pageIcons[hostOf(url)] ? `&f=${encodeURIComponent(pageIcons[hostOf(url)])}` : ''}${library.isPrivate() ? `&p=${library.partition()}` : ''}`;
  const local = LOCAL_ICONS[hostOf(url)];
  if (local) return `<img src="sites/${local}" data-fallback="${escapeHtml(kept)}" data-letter="${letter}" class="${letterClass}" alt="" />`;
  return `<img src="${escapeHtml(kept)}" data-letter="${letter}" class="${letterClass}" alt="" />`;
}
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.letter) return;
  if (img.dataset.fallback) {
    img.src = img.dataset.fallback;
    delete img.dataset.fallback;
  } else if (img.closest('.sb-fav')) {
    // in the sidebar, the initial goes in the usual little square
    const m = document.createElement('span');
    m.className = 'mono';
    m.textContent = img.dataset.letter;
    img.replaceWith(m);
  } else {
    img.replaceWith(document.createTextNode(img.dataset.letter));
  }
}, true);

let toastTimer;
/** Quick notice; with `action` ({ label, run }) it gets a button and stays longer. */
function toast(msg, action) {
  const t = $('#toast');
  t.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-act';
    b.textContent = action.label;
    b.addEventListener('click', () => { action.run(); t.classList.remove('show'); });
    t.append(b);
  }
  t.classList.toggle('actionable', !!action);
  t.classList.add('show');
  // the notice usually comes with the action's sound; if it appeared on its own, it gets a tick
  setTimeout(() => { if (sfx.quietFor(350)) sfx.play('tick'); }, 40);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action ? 5000 : 1800);
}

/* ───────────── Settings (saved locally) ───────────── */
const SECTIONS = [
  { id: 'favorites', name: /*i18n*/'Favorites' },
  { id: 'frequent', name: /*i18n*/'Frequently Visited' },
  { id: 'privacy', name: /*i18n*/'Privacy Report' },
  { id: 'reading', name: /*i18n*/'Reading List' },
];
// The built-in backgrounds follow the website's: thin iridescent lines bent by waves, each in its own colors, with a
// dark and a light version picked by the theme (renderer/wallpapers/, rendered by tests/debug/app-wallpapers.js).
// The base color shows while the image loads; single quotes, since the css also goes inside style="…".
const WALLPAPERS = [
  { id: 'aurora', name: /*i18n*/'Aurora', base: ['#08080b', '#eef0f6'] },
  { id: 'grafite', name: /*i18n*/'Graphite', base: ['#0b0b0d', '#eeeff1'] },
  { id: 'noite', name: /*i18n*/'Night', base: ['#07081a', '#eeeefa'] },
  { id: 'oceano', name: /*i18n*/'Ocean', base: ['#04101a', '#eaf5f6'] },
  { id: 'floresta', name: /*i18n*/'Forest', base: ['#05100a', '#eef4ea'] },
  { id: 'brasa', name: /*i18n*/'Ember', base: ['#120607', '#f8eeea'] },
  { id: 'areia', name: /*i18n*/'Sand', base: ['#120d08', '#f5efe6'] },
  { id: 'nevoa', name: /*i18n*/'Mist', base: ['#0b0d12', '#f3f4f7'] },
];
const wallpaperFile = (w) => `wallpapers/${w.id}-${isDark ? 'dark' : 'light'}.webp`;
const wallpaperCss = (w) => `center / cover no-repeat url('${wallpaperFile(w)}'), ${w.base[isDark ? 0 : 1]}`;
const { DEFAULTS, MAIN_KEYS: PREF_KEYS } = window.KONA_SETTINGS; // renderer/settings-schema.js

function loadSettings() {
  try {
    const raw = localStorage.getItem(profileKey('settings'));
    const s = JSON.parse(raw || '{}');
    const base = structuredClone(DEFAULTS);
    return { ...base, ...s, sections: { ...base.sections, ...(s.sections || {}) }, permissions: { ...base.permissions, ...(s.permissions || {}) }, sites: s.sites || {}, siteRules: s.siteRules || {} };
  } catch {
    return structuredClone(DEFAULTS);
  }
}
const settings = loadSettings();
/** Replaces the settings' content with the current profile's (the object stays the same). */
function reloadSettings() {
  const fresh = loadSettings();
  for (const k of Object.keys(settings)) delete settings[k];
  Object.assign(settings, fresh);
  syncPrefs();
}
/** Sends the main process the settings it applies (cookies, GPC, permissions, downloads). */
function syncPrefs() {
  const p = {};
  for (const k of PREF_KEYS) p[k] = settings[k];
  api?.setPrefs(PROFILES.currentProfile().partition, p);
}
function saveSettings() {
  try {
    localStorage.setItem(profileKey('settings'), JSON.stringify(settings));
    syncPrefs();
    return true;
  } catch {
    toast(tl('Couldn’t save: the image is too large'));
    return false;
  }
}

const darkMq = matchMedia('(prefers-color-scheme: dark)');
let isDark = true;
function applyTheme(animate = false) {
  const run = () => {
    const pref = params.get('theme') || settings.theme;
    api?.setTheme(pref);
    isDark = pref === 'system' ? darkMq.matches : pref === 'dark';
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    $$('#seg-theme button').forEach((b) => b.setAttribute('aria-pressed', String(b.classList.toggle('on', b.dataset.theme === settings.theme))));
    applyWallpaper();
    // the built-in swatches show the version of the theme
    $$('#wp-grid .wp-swatch').forEach((b) => { const w = WALLPAPERS.find((x) => x.id === b.dataset.wp); if (w) b.style.background = wallpaperCss(w); });
  };
  // Animated switch with View Transitions: Chromium fades between a "snapshot" of the UI
  // before and the new UI (two layers on the GPU), instead of animating each element's color.
  if (animate && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.startViewTransition(run);
  } else {
    run();
  }
}
darkMq.addEventListener('change', () => settings.theme === 'system' && applyTheme(true));

/** src, color: its picture, or its only color. */
function wallpaperStyle() {
  const id = settings.wallpaper;
  if (id === 'image' && settings.customImage)
    return { css: `center / cover no-repeat url("${settings.customImage}")`, tone: settings.customImageTone, src: settings.customImage };
  const cur = curationPhoto();
  if (id === 'curation' && cur)
    return { css: `center / cover no-repeat url("${CURATION_URL}${cur.file}"), ${wallpaperCss(WALLPAPERS[0])}`, tone: cur.tone, src: CURATION_URL + cur.file };
  if (id === 'color') return { css: settings.customColor, tone: luminance(settings.customColor) > 0.4 ? 'light' : 'dark', color: settings.customColor };
  const w = WALLPAPERS.find((x) => x.id === id) || WALLPAPERS[0];
  return { css: wallpaperCss(w), tone: isDark ? 'dark' : 'light', src: wallpaperFile(w) };
}

/** Switches the background with a fade: the new layer comes in on top, the old one leaves after. */
function applyWallpaper() {
  const { css, tone } = wallpaperStyle();
  const wp = $('#start .wallpaper');
  const current = wp.lastElementChild;
  if (current?.dataset.css !== css) {
    const layer = document.createElement('div');
    layer.className = settings.wallpaper === 'curation' ? 'wp-layer photo' : 'wp-layer';
    layer.dataset.css = css;
    layer.style.background = css;
    wp.appendChild(layer);
    requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('in')));
    layer.addEventListener('transitionend', () => {
      while (wp.firstElementChild !== layer) wp.firstElementChild.remove();
    }, { once: true });
  }
  $('#start').classList.toggle('tone-dark', tone === 'dark');
  $('#start').classList.toggle('tone-light', tone === 'light');
  const credit = $('#wp-credit');
  const cur = curationPhoto();
  $('#wp-credit-bar').hidden = !(settings.wallpaper === 'curation' && cur?.author);
  if (cur?.author) credit.textContent = tl('Photo: {name}', { name: cur.author });
  $('#settings').style.setProperty('--wall', css); // Settings sits on the same wallpaper, veiled
  syncToolbarTone();
  $$('.wp-swatch[data-wp]').forEach((b) => b.setAttribute('aria-pressed', String(b.classList.toggle('on', b.dataset.wp === settings.wallpaper))));
}

function applySections() {
  SECTIONS.forEach((s) => { $(`#sec-${s.id}`).hidden = !settings.sections[s.id]; });
  $$('#toggles .toggle').forEach((t) => t.setAttribute('aria-checked', String(t.classList.toggle('on', !!settings.sections[t.dataset.sec]))));
  $('#tg-sounds').setAttribute('aria-checked', String($('#tg-sounds').classList.toggle('on', settings.sounds !== false)));
}

/* ───────────── Customize panel ───────────── */
function buildCustomize() {
  const grid = $('#wp-grid');
  grid.innerHTML =
    WALLPAPERS.map((w) => `<button class="wp-swatch" data-wp="${w.id}" title="${tl(w.name)}" style="background:${wallpaperCss(w)}"></button>`).join('') +
    (curationPhoto()
      ? `<button class="wp-swatch" data-wp="curation" title="${tl('From the Curation')}" style="background:center / cover url('${CURATION_URL}${curationPhoto().file}')"></button>`
      : '') +
    `<button class="wp-swatch color" data-wp="color" title="Solid color"><span class="dot" style="background:${settings.customColor}"></span><input type="color" value="${settings.customColor}" /></button>` +
    (settings.customImage
      ? `<button class="wp-swatch" data-wp="image" title="Your image" style="background:center / cover url('${settings.customImage}')"></button>`
      : '') +
    `<button class="wp-swatch add" id="wp-upload" title="Choose an image…">${icon('image')}</button>`;

  $('#toggles').innerHTML = SECTIONS.map((s) =>
    `<button class="toggle" role="switch" data-sec="${s.id}"><span>${tl(s.name)}</span><span class="switch"></span></button>`).join('');
  applyWallpaper();
  applySections();
}

/* ───────────── From the Curation ─────────────
   A set of photos on the website (site/wallpapers/curation.json, see docs/WALLPAPERS.md): new photos go up
   without a new Kona build. The photo changes every CURATION_EVERY, the same one in every window and tab. */
const CURATION_URL = 'https://ruben-acevedo.github.io/kona/wallpapers/';
const CURATION_EVERY = 10 * 60e3;
/** Shuffled order of the list for each full round: a new order every round, different in each install
    (curationSeed), yet the same in every window because it only depends on the time and the seed. */
function curationShuffle(round, n) {
  if (settings.curationSeed == null) { settings.curationSeed = Math.floor(Math.random() * 2 ** 32); saveSettings(); }
  let s = (settings.curationSeed ^ Math.imul(round + 1, 0x9e3779b1)) >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let x = Math.imul(s ^ (s >>> 15), s | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const order = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return order;
}
let curationRound = { key: '', order: [] };
function curationOrder(round, n) {
  const key = `${settings.curationSeed}:${round}:${n}`;
  if (curationRound.key !== key) {
    const order = curationShuffle(round, n);
    // the round never starts with the photo that ended the last one
    if (n > 2 && order[0] === curationShuffle(round - 1, n)[n - 1]) [order[0], order[1]] = [order[1], order[0]];
    curationRound = { key: `${settings.curationSeed}:${round}:${n}`, order };
  }
  return curationRound.order;
}
const curationAt = (t) => {
  const l = settings.curation;
  if (!l?.length) return null;
  const slot = Math.floor(t / CURATION_EVERY) + (settings.curationSkip || 0);
  return l[curationOrder(Math.floor(slot / l.length), l.length)[slot % l.length]];
};
const curationPhoto = () => curationAt(Date.now());
let curationCheckedAt = 0;
async function refreshCuration() {
  if (Date.now() - curationCheckedAt < 6 * 3600e3) return; // the list changes rarely; the window can stay open for days
  curationCheckedAt = Date.now();
  try {
    const { photos } = await (await fetch(`${CURATION_URL}curation.json`, { cache: 'no-cache' })).json();
    const list = photos.filter((x) => /^[\w.-]+$/.test(x.file) && ['light', 'dark'].includes(x.tone))
      .map((x) => ({ file: x.file, tone: x.tone, author: String(x.author || ''), link: String(x.link || '') }));
    if (JSON.stringify(list) === JSON.stringify(settings.curation ?? [])) return; // an empty list takes the swatch away
    settings.curation = list;
    saveSettings();
    buildCustomize();
    showCuration(); // the first start, with the curation as the default: the photo comes in once the list arrives
  } catch { /* offline or site down: keeps the last list */ }
}
// shortcut: offline, the photos come only from Chromium's HTTP cache (else the Aurora shows), store them locally if that bothers
/** Shows the photo of the moment only once it is downloaded and decoded, so the fade never shows a half-loaded image. */
let curationShown = null;
function showCuration() {
  const cur = curationPhoto();
  if (settings.wallpaper !== 'curation' || !cur || cur === curationShown) return;
  curationShown = cur;
  const img = new Image();
  img.src = CURATION_URL + cur.file;
  img.decode().catch(() => {}).then(applyWallpaper);
  // the next 3 go into the disk cache now (download only: decoding waits for their turn, so memory holds just one)
  for (let i = 1; i <= 3; i++) new Image().src = CURATION_URL + curationAt(Date.now() + i * CURATION_EVERY).file;
}
setInterval(() => {
  if (!document.hidden && document.body.classList.contains('on-start')) showCuration();
}, 60e3);
$('#wp-credit').addEventListener('click', () => {
  const link = curationPhoto()?.link;
  if (/^https:\/\//.test(link)) newTab(link);
});
// the wheel jumps to the next photo of the list (it is already in the disk cache, see showCuration)
// one turn per click, 1 s: clicks in a row can't skip photos before they load
$('#wp-next').addEventListener('click', (e) => {
  const b = e.currentTarget;
  if (b.classList.contains('spin')) return;
  b.classList.add('spin');
  setTimeout(() => b.classList.remove('spin'), 1000);
  settings.curationSkip = (settings.curationSkip || 0) + 1;
  saveSettings();
  sfx.play('select');
  showCuration();
});

$('#wp-grid').addEventListener('click', (e) => {
  const b = e.target.closest('.wp-swatch');
  if (!b) return;
  if (b.id === 'wp-upload') { $('#wp-file').click(); return; }
  settings.wallpaper = b.dataset.wp;
  saveSettings();
  applyWallpaper();
});
$('#wp-grid').addEventListener('input', (e) => {
  if (e.target.type !== 'color') return;
  settings.customColor = e.target.value;
  settings.wallpaper = 'color';
  $('.wp-swatch.color .dot').style.background = e.target.value;
  applyWallpaper();
});
$('#wp-grid').addEventListener('change', (e) => { if (e.target.type === 'color') saveSettings(); });

$('#wp-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    // The image's average tone decides whether the text is light or dark
    const s = document.createElement('canvas');
    s.width = s.height = 8;
    const sx = s.getContext('2d');
    sx.drawImage(c, 0, 0, 8, 8);
    const px = sx.getImageData(0, 0, 8, 8).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
    const prev = { img: settings.customImage, tone: settings.customImageTone, wp: settings.wallpaper };
    settings.customImage = c.toDataURL('image/jpeg', 0.86);
    settings.customImageTone = sum / 64 > 0.55 ? 'light' : 'dark';
    settings.wallpaper = 'image';
    if (!saveSettings()) {
      settings.customImage = prev.img; settings.customImageTone = prev.tone; settings.wallpaper = prev.wp;
    }
    buildCustomize();
  } catch {
    toast(tl('Couldn’t open that image'));
  }
});

$('#seg-theme').addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme]');
  if (!b) return;
  settings.theme = b.dataset.theme;
  saveSettings();
  params.delete('theme');
  applyTheme(true);
});

$('#toggles').addEventListener('click', (e) => {
  const t = e.target.closest('.toggle');
  if (!t) return;
  settings.sections[t.dataset.sec] = !settings.sections[t.dataset.sec];
  saveSettings();
  applySections();
  if (settings.sections[t.dataset.sec]) renderStartContent(); // a card turned on fills in now (the Privacy Report came up empty)
});

$('#tg-sounds').addEventListener('click', () => {
  settings.sounds = settings.sounds === false;
  saveSettings();
  applySections();
  if (settings.sounds) sfx.play('select'); // sample when turned on
});

function toggleCustomize(force) {
  const pop = $('#custom-pop');
  const show = force ?? !pop.classList.contains('show');
  if (show !== pop.classList.contains('show')) sfx.play(show ? 'open' : 'close');
  pop.classList.toggle('show', show);
  $('#btn-customize').classList.toggle('on', show);
  if (!show && pop.contains(document.activeElement)) document.activeElement.blur();
  if (show) warmOtherTheme();
}
// The theme switch is here: decode the other theme's wallpapers ahead, so the switch doesn't decode 9 images at once
function warmOtherTheme() {
  const other = isDark ? 'light' : 'dark';
  warmOtherTheme.done ??= new Map();
  if (warmOtherTheme.done.has(other)) return;
  warmOtherTheme.done.set(other, WALLPAPERS.map((w) => { const img = new Image(); img.src = `wallpapers/${w.id}-${other}.webp`; img.decode().catch(() => {}); return img; }));
}
// keyboard: the arrows move between the panel's buttons by position, Enter presses (native), Esc closes (global handler)
$('#custom-pop').addEventListener('keydown', (e) => {
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!dir || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  e.stopPropagation();
  const items = $$('#custom-pop button:not([hidden])');
  const cur = items.includes(document.activeElement) ? document.activeElement : null;
  const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  let next = null;
  if (!cur) next = items[0];
  else {
    const [cx, cy] = mid(cur);
    let best = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const [x, y] = mid(el);
      const along = (x - cx) * dir[0] + (y - cy) * dir[1];
      if (along <= 2) continue; // only what lies in the arrow's direction
      const across = Math.abs((x - cx) * dir[1] + (y - cy) * dir[0]);
      const score = along + across * 3;
      if (score < best) { best = score; next = el; }
    }
  }
  if (next) { next.focus(); sfx.play('tick'); }
});
document.addEventListener('mousedown', (e) => {
  if (!e.target.closest('#custom-pop, #btn-customize, #sb-settings')) toggleCustomize(false);
});

/* ───────────── Tabs ───────────── */
let seq = 0;
const tabs = [];
let activeId = null;
const active = () => tabs.find((t) => t.id === activeId);

/** Tab's displayed title: internal pages in the current language. */
const tabTitle = (t) => (t.url === START ? tl('New Tab') : t.url === SETTINGS ? tl('Settings') : t.title);

function makeTab(url = START, { title, index, pinned = false, lastSeen } = {}) {
  const t = {
    id: ++seq, url, title: title || (url === START ? 'New Tab' : url === SETTINGS ? 'Settings' : hostOf(url)),
    favicon: null, loading: false, canBack: false, canFwd: false, fromStart: false, wv: null, thumb: null,
    partition: library.partition(), pinned,
    created: Date.now(), lastSeen: lastSeen <= Date.now() ? lastSeen : undefined, // a restored tab keeps its age (the clock may have been ahead)
  };
  placeTab(t, index ?? tabs.length);
  return t;
}

/** The bar becomes `list`, in that order: the tabs that leave lose their page and their place in the recent order. */
function replaceTabs(list) {
  for (const t of tabs) if (!list.includes(t)) { t.wv?.remove(); discardParked(t); }
  tabs.splice(0, tabs.length, ...list);
  mru = mru.filter((id) => list.some((t) => t.id === id));
}

/**
 * Puts the tab at `index` on the bar (taking it from where it was), always in its zone: pinned tabs at the
 * start, the others after them. Every change of a tab's place goes through here. true: the tab moved.
 */
function placeTab(t, index) {
  const from = tabs.indexOf(t);
  if (from >= 0) tabs.splice(from, 1);
  const np = library.pinnedCount();
  const to = t.pinned ? Math.min(index, np) : Math.max(Math.min(index, tabs.length), np);
  tabs.splice(to, 0, t);
  return to !== from;
}

function ensureWebview(t) {
  if (t.wv || isInternal(t.url)) return;
  const wv = document.createElement('webview');
  // tab coming from another window: born empty and the main process returns its history
  wv.setAttribute('src', t.restore ? `about:blank#kona-restore-${t.restore}` : t.url);
  if (!t.restore) holdPage(t); // restored tabs load their history first: nothing to wait for
  t.restore = null;
  t.suspended = null; // a tab that was suspended (memory saver) comes back with its history
  wv.setAttribute('partition', t.partition);
  wv.setAttribute('allowpopups', ''); // window.open/target=_blank reach main.js, which opens them as tabs
  wv.setAttribute('plugins', ''); // Chromium's PDF viewer (without it, PDFs are downloaded)
  const sync = () => {
    try { t.canBack = wv.canGoBack(); t.canFwd = wv.canGoForward(); } catch { /* not ready yet */ }
  };
  // A stored page (after going "back" to the new tab) no longer touches the tab's state
  const on = (ev, fn) => wv.addEventListener(ev, (e) => { if (t.wv === wv) fn(e); });
  // Chromium announces a web page's icon right after loading, but only if it differs from the previous page's:
  // without news by then, that one still applies
  let lastIcon = null, iconDue = false;
  on('did-start-loading', () => { t.loading = true; render(); });
  on('did-fail-load', (e) => { if (e.isMainFrame && e.errorCode !== -3) iconDue = false; }); // the error page has none (-3: only stopped)
  on('did-stop-loading', () => {
    t.loading = false; sync(); render(); revealPage(t);
    setTimeout(() => { if (iconDue && !t.loading && t.wv === wv) { iconDue = false; t.favicon = lastIcon; render(); } }, 100);
    // the settled top edge: pages keep painting after they load (fonts, images, animated heroes)
    for (const ms of [300, 1000, 2500]) setTimeout(() => { if (t.wv && (!t.tint || t.tint.kind === 'sample')) sampleBar(t); }, ms);
    setTimeout(() => { if (t.id === activeId) captureThumb(t); }, 700);
    if (typeof paintNotes === 'function') paintNotes(t); // highlights and notes saved for this page
    if (typeof detectPrice === 'function') detectPrice(t); // a product with a price: the tag (D12)
    const el = tabEl(t);
    el?.classList.add('done');
    setTimeout(() => el?.classList.remove('done'), 600);
  });
  // full screen requested by the page (video): hides Kona's UI; the window already goes full screen
  on('enter-html-full-screen', () => document.body.classList.add('page-fullscreen'));
  on('leave-html-full-screen', () => document.body.classList.remove('page-fullscreen'));
  // site zoom (or the default) and find in page (renderer/page-tools.js, loaded after this file)
  on('dom-ready', () => { if (typeof applyHidden === 'function') applyHidden(t); setTimeout(() => revealPage(t), 120); if (typeof applyZoom === 'function') applyZoom(t); else if (settings.zoom !== 1) wv.setZoomFactor(settings.zoom); });
  on('dom-ready', () => { if (typeof detectPrice === 'function') detectPrice(t); }); // before the page can move without loading (READ in main/features/price-watch.js)
  on('did-finish-load', () => { if (typeof checkApp === 'function') checkApp(t); });
  on('ipc-message', (e) => { if (e.channel === 'tint') onPageTint(t, e.args[0]); }); // preload/page-tint.js
  if (typeof findBar !== 'undefined') findBar.watch(t, wv);
  // the source code (view-source:) arrives as the page address: keep the prefix and leave it out of history
  const viewSource = (url) => (t.url.startsWith('view-source:') && !url.startsWith('view-source:') ? `view-source:${url}` : url);
  on('did-navigate', (e) => {
    t.blocked = null; // another page opened (e.g. back): the dangerous-site warning goes away
    t.reader = null; // reader mode applies per page
    t.tr = null; // and so does translation
    t.blockedPopups = null; // and so do blocked pop-ups
    t.siteRulesLoaded = null; // the new page already comes with the site settings chosen now
    t.appState = null; // "Install app": checked again when the page loads
    if (typeof forgetPrice === 'function') forgetPrice(t); // read again when the page loads
    t.tintSeen = null; t.tint = null; // the new page reports its own color (preload/page-tint.js)
    t.url = viewSource(e.url); t.favicon = null; iconDue = /^https?:/.test(e.url); sync(); render();
    if (!t.url.startsWith('view-source:')) browseHistory.addVisit(e.url, t.title);
    if (t.pinned) library.pinnedNavigated(t);
  });
  // pinned tab: the main process opens links to other sites in a new tab
  on('did-attach', () => { if (t.pinned) api?.tabPinned?.(wv.getWebContentsId(), true); });
  for (const moved of ['did-navigate', 'did-navigate-in-page']) on(moved, (e) => { if (t.id === activeId && e.isMainFrame !== false && typeof leavePage !== 'undefined') leavePage(true); });
  on('did-fail-load', (e) => { if (t.id === activeId && e.isMainFrame && e.errorCode !== -3 && typeof leavePage !== 'undefined') leavePage(true); });
  if (typeof guidePage !== 'undefined') { // the Style guide, when it's open
    on('did-navigate', () => guidePage(t, { moved: true }));
    on('did-fail-load', (e) => { if (e.isMainFrame && e.errorCode !== -3) guidePage(t, { moved: true }); }); // the error page is no did-navigate (-3: only stopped)
    on('did-navigate-in-page', (e) => { if (e.isMainFrame) guidePage(t, { within: true }); });
    on('dom-ready', () => guidePage(t));
    on('did-stop-loading', () => guidePage(t, { ended: true }));
  }
  on('did-navigate-in-page', (e) => {
    if (!e.isMainFrame) return;
    if (typeof forgetPrice === 'function' && priceKey(e.url) !== priceKey(t.url)) forgetPrice(t, true); // read again by did-stop-loading, which comes here too
    t.url = viewSource(e.url); sync(); render(); resampleBar(t);
  });
  on('page-title-updated', (e) => { t.title = e.title; render(); browseHistory.updateTitle(t.url, e.title); if (t.pinned) library.pinnedNavigated(t); });
  wv.addEventListener('page-favicon-updated', (e) => {
    iconDue = false; lastIcon = pageImage(e.favicons?.[0]) || null;
    if (t.wv === wv) { t.favicon = lastIcon; rememberPageIcon(t.url, t.favicon); render(); }
    else if (t.parked?.wv === wv) t.parked.favicon = lastIcon; // not announced again when the page returns
  });
  performance.mark('kona:webview-create');
  $('#views').appendChild(wv);
  performance.measure('kona:webview-append', 'kona:webview-create');
  t.wv = wv;
}

function discardParked(t) {
  t.parked?.wv.remove();
  t.parked = null;
}

function navigate(t, url) {
  discardParked(t);
  t.blocked = null; // another address: the dangerous-site warning goes away
  if (t.url === START) { t.fromStart = true; holdPage(t); }
  if (typeof forgetPrice === 'function') forgetPrice(t); // the page still showing isn't this address's
  t.url = url;
  t.title = hostOf(url);
  t.favicon = null;
  // loadURL rejects when the page doesn't load (no internet, invalid address, interrupted
  // navigation); Chromium's error page already shows in the tab, so there's nothing to handle here
  if (t.wv) t.wv.loadURL(url).catch(() => {});
  else {
    // suspended tab going to another address: the saved history doesn't come back (opens the new address)
    if (t.restore) { api?.tabStashDrop?.(t.restore); t.restore = null; t.suspended = null; }
    ensureWebview(t);
  }
  render();
}

async function captureThumb(t) {
  if (!t?.wv) return;
  try {
    const img = await t.wv.capturePage();
    if (img && !img.isEmpty()) t.thumb = img.resize({ width: 480 }).toDataURL();
  } catch { /* ignore */ }
}

// Only the active tab is painted (plus the one leaving, during the fade); the rest are "parked"
// (visibility: hidden), which stops their animations and frees their GPU memory, as background tabs in Chrome.
// Measured: switching to a parked tab takes as long as to a painted one (~30 ms, tests/debug/bg-tabs.js).
// KEEP_RENDERED: how many recent tabs prewarmTabs loads in the background (loaded, not painted).
const KEEP_RENDERED = 3;
let mru = [];
let parkTimer = 0;

function activate(id) {
  if (typeof findBar !== 'undefined' && findBar.tab && findBar.tab.id !== id) findBar.close(false);
  if (typeof hiding !== 'undefined' && hiding.tab && hiding.tab.id !== id) stopHiding(false); // picking belongs to its page
  // leaving a tab whose video is fullscreen (e.g. Ctrl+T on YouTube): exit fullscreen, else the video keeps covering the new tab
  if (id !== activeId && document.body.classList.contains('page-fullscreen')) {
    document.body.classList.remove('page-fullscreen');
    active()?.wv?.executeJavaScript('document.fullscreenElement && document.exitFullscreen()').catch(() => {});
    refocusAfterFullscreen = true; // the window leaves fullscreen a moment later and hands focus back to the old page
  }
  const leaving = id !== activeId;
  // the tab being left was just seen, however briefly ("Close tabs" goes by it)
  if (leaving && active()) active().lastSeen = Date.now();
  activeId = id;
  // the highlight bar and card belong to the page they were opened on (after activeId: the card hands focus to the new page)
  if (leaving && typeof closeNoteBar !== 'undefined') { closeNoteBar(); closeNoteCard(); }
  if (leaving && typeof leavePage !== 'undefined') leavePage();
  mru = [id, ...mru.filter((x) => x !== id)].slice(0, 12);
  ensureWebview(active());
  render();
  if (typeof extTabChanged === 'function') requestAnimationFrame(extTabChanged); // extensions: active tab and badges
}

let refocusAfterFullscreen = false;
function newTab(url = START, focus = true) {
  // app window (N11): new tabs and links asking for a new window go to the browser
  if (APP_MODE) { api?.apps.toBrowser(url === START ? '' : url); return active(); }
  const t = makeTab(url, { index: active()?.pinned ? tabs.length : tabs.indexOf(active()) + 1 });
  sfx.play('tabOpen');
  leaveSidebar();
  activate(t.id);
  // with the overview open, the new tab shows up there right away (and is selected)
  if (ovOpen()) { ovSel = tabs.indexOf(t); buildOverview(); }
  if (focus && url === START) focusAddress(); // already in the DOM: immediate focus (doesn't depend on a frame)
  return t;
}

/** moved: the tab went to another window (doesn't enter "reopen closed tab" nor plays the sound). silent: closed on its own, without the sound. */
function closeTab(id, { moved = false, force = false, silent = false } = {}) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  // a pinned tab doesn't close with Ctrl+W or the middle button: goes to the next tab
  if (tabs[i].pinned && !force) {
    if (activeId === id) {
      const next = tabs.find((t) => !t.pinned);
      if (next) activate(next.id); else newTab();
    }
    return;
  }
  if (tabs[i].pinned) { library.unpin(tabs[i]); return closeTab(id, { moved, force, silent }); }
  const [t] = tabs.splice(i, 1);
  if (!moved && typeof rememberClosed === 'function') rememberClosed(t, i); // Ctrl+Shift+T
  if (!moved && !silent) sfx.play('tabClose');
  t.wv?.remove();
  // its address field was being edited (Ctrl+W with the list open): the field goes away without a blur, so the list is closed here
  if (typeof omnibox !== 'undefined' && omnibox.tab === t) { const input = omnibox.input; omnibox.close(); input?.blur(); }
  discardParked(t);
  if (t.restore) api?.tabStashDrop?.(t.restore); // suspended: the saved history is no longer needed
  mru = mru.filter((x) => x !== id);
  if (!tabs.length) {
    if (APP_MODE) { api?.close(); return; } // closing the app's page closes the window
    makeTab();
  }
  const wasActive = activeId === id;
  if (wasActive) {
    activeId = (tabs[i] || tabs[i - 1]).id;
    if (typeof closeNoteBar !== 'undefined') { closeNoteBar(); closeNoteCard(); } // as in activate()
    if (typeof leavePage !== 'undefined') leavePage();
  }
  ensureWebview(active());
  render();
  if (wasActive) focusIfBlank(); // the tab left behind takes the keyboard, as on a tab switch (AD5)
  if ($('#overview').classList.contains('show')) buildOverview();
}

/** Moves the tab one position sideways (pinned ones only among pinned ones). */
function moveTabBy(t, dir) {
  const i = tabs.indexOf(t);
  if (i < 0 || i + dir < 0 || !placeTab(t, i + dir)) return;
  if (t.pinned) library.savePinned();
  render();
  library.onTabsChanged();
}

function focusAddress() {
  const id = activeId;
  const put = () => {
    if (activeId !== id) return; // switched away meanwhile: the new tab keeps its own focus
    const input = $('#tabs .tab.active:not(.leaving) input');
    if (!input || document.activeElement === input) return;
    if (document.activeElement?.tagName === 'WEBVIEW') document.activeElement.blur(); // else the page keeps the keys (AD5)
    input.focus(); input.select();
  };
  put();
  // When closing a tab whose page had focus, Chromium gives focus back to the window a moment later and takes it
  // from the bar; leaving a page's fullscreen (Ctrl+T on YouTube) gives it back to that page, now hidden.
  // If focus falls into nothing or into a page not on screen right after, the bar takes it back.
  const lost = () => document.activeElement === document.body || (document.activeElement?.tagName === 'WEBVIEW' && document.activeElement !== active()?.wv);
  for (const ms of [30, 120, 300, 600]) setTimeout(() => { if (lost()) put(); }, ms);
}

/** Switching by keyboard to an empty tab puts the cursor in its address bar, as a new tab does (no suggestions until typing);
    to a page, gives it the keyboard (AD5: else the keys keep going to the page that was left, now hidden). */
/** Gives the keyboard to a tab's page (AD5). The page that had it lets go at once; the new one takes it a moment later, with a
    blur first: right at the switch, or with a plain focus(), the keys stay with the old page (measured, tests/debug/tab-focus-probe.js). */
function focusPage(t) {
  if (document.activeElement?.tagName === 'WEBVIEW') document.activeElement.blur();
  setTimeout(() => {
    const a = document.activeElement; // a closed tab's button (its X) still holds focus while the tab slides out
    if (t?.id !== activeId || !t.wv || !(a === document.body || a === t.wv || a?.closest('.leaving'))) return; // switched again, or the user is somewhere else by now
    t.wv.blur(); t.wv.focus();
  }, 150);
}
const focusIfBlank = () => { if (active()?.url === START && !APP_MODE) focusAddress(); else focusPage(active()); };

const tabEl = (t) => $(`#tabs .tab[data-id="${t.id}"]:not(.leaving)`);

function createTabEl(t) {
  const el = document.createElement('div');
  el.className = 'tab';
  el.dataset.id = t.id;
  // screen readers: "Title, tab, current"; the keyboard moves between tabs with the arrows (a11y.js)
  el.setAttribute('role', 'group');
  el.setAttribute('aria-roledescription', tl('tab'));
  el.tabIndex = -1;
  el.innerHTML = `
    <span class="slot"><span class="tfav"></span><button class="x" title="${tl('Close tab')}" tabindex="-1">${icon('x')}</button></span>
    <span class="title"></span>
    <button class="snd" title="${tl('Mute tab')}" hidden></button>
    <form class="addr"><button type="button" class="lock" title="${tl('View site information')}">${icon('lock')}</button><button type="button" class="mag" title="${tl('Recent searches and search engines')}" tabindex="-1">${icon('search')}</button><input spellcheck="false" autocomplete="off" placeholder="${tl('Search or enter address')}" role="combobox" aria-autocomplete="list" aria-controls="omnibox" aria-expanded="false" /></form>
    <button class="popupind" title="${tl('Pop-ups blocked')}" hidden></button>
    <button class="jsind" title="${tl('JavaScript blocked on this site')}" hidden></button>
    <button class="appbtn" hidden></button>
    <button class="trbtn" hidden></button>
    <button class="readerbtn" title="${tl('Show Reader (Ctrl+Shift+R)')}" hidden></button>
    <button class="aabtn" title="${tl('Reader options')}" hidden>Aa</button>
    <button class="pricebtn" hidden>${icon('tag')}</button>
    <button class="zoomind" title="${tl('Reset zoom (Ctrl+0)')}" hidden></button>
    <button class="bm" title="${tl('Add to Favorites (Ctrl+D)')}">${icon('star')}</button>
    <button class="reload" title="${tl('Reload')}">${icon('reload')}</button>
    <span class="progress"></span>`;

  const input = $('input', el);
  let wasActive = false;
  let wasEditing = false;
  el.addEventListener('mousedown', (e) => {
    wasActive = t.id === activeId;
    wasEditing = document.activeElement === input; // read before the click moves the focus
    if (e.button === 1) { e.preventDefault(); closeTab(t.id); return; }
    // right click: only the menu (doesn't switch tabs nor start editing the address)
    if (e.button === 2) { if (document.activeElement !== input) e.preventDefault(); return; }
    // Ctrl/Shift+click: selects several tabs (D9), without switching
    // (the field of an inactive tab is only its title; on the active one Shift+click selects text)
    if (e.button === 0 && (e.ctrlKey || e.shiftKey) && !APP_MODE && !e.target.closest('.x') && !(t.id === activeId && e.target.closest('input')) && typeof pickTab === 'function') {
      e.preventDefault(); pickTab(t, e.shiftKey); return;
    }
    // inside a selection the press keeps it (to drag them all); the click without dragging ends it
    if (e.button === 0 && typeof pressPicked === 'function' && pressPicked(t, e.target.closest('.x'))) { e.preventDefault(); return; }
    // an inactive tab opens on the click, not on the press: it can be dragged away without taking the place of the current one (AD4)
    if (t.id !== activeId && !e.target.closest('.x')) e.preventDefault();
  });
  // On the active tab, any point of the box (not just the text) starts editing the address.
  // It's done on "click" (not by cancelling mousedown): that way the click takes focus away from a
  // page opened before, and the field can receive it. Clicking an inactive tab only activates it.
  el.addEventListener('click', (e) => {
    if (e.ctrlKey || e.shiftKey) return; // selecting tabs, not editing
    if (typeof releasePicked === 'function' && releasePicked()) return; // a click inside a selection only ends it
    if (t.id !== activeId) { if (tabs.includes(t) && !e.target.closest('.x')) { sfx.play('select'); activate(t.id); focusPage(t); } return; }
    if (APP_MODE) return; // the app window has no address bar
    if (!wasActive || t.id !== activeId || e.target.closest('.x, .reload, .bm, .lock, .mag, .jsind, .appbtn, .pricebtn, input')) return;
    // clicking the bar outside the text while editing closes the editing (the bar's focus would reopen it)
    if (wasEditing) input.blur(); else input.focus();
  });
  $('.x', el).addEventListener('click', (e) => { e.stopPropagation(); closeTab(t.id); });
  $('.reload', el).addEventListener('click', () => { if (t.wv) (t.loading ? t.wv.stop() : t.wv.reload()); });
  $('.bm', el).addEventListener('click', () => toggleBookmark(t));
  $('.zoomind', el).addEventListener('click', () => zoomReset());
  $('.readerbtn', el).addEventListener('click', (e) => { e.stopPropagation(); toggleReader(t); });
  $('.trbtn', el).addEventListener('click', (e) => { e.stopPropagation(); toggleTranslatePop(e.currentTarget); });
  $('.lock', el).addEventListener('click', (e) => { e.stopPropagation(); toggleSitePop(t, e.currentTarget); });
  // the lock drags the address out (to an e-mail, a chat, the desktop), like Safari's address field
  const lock = $('.lock', el);
  lock.draggable = true;
  lock.addEventListener('dragstart', (e) => linkDragStart(e, t));
  // the magnifier (while editing): recent searches and a one-time search engine; the field keeps the focus
  $('.mag', el).addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
  $('.mag', el).addEventListener('click', (e) => { e.stopPropagation(); if (omnibox.input === input) omnibox.toggleSearchMenu(); });
  $('.appbtn', el).addEventListener('click', (e) => { e.stopPropagation(); appButton(t); });
  $('.jsind', el).addEventListener('click', (e) => { e.stopPropagation(); toggleSitePop(t, $('.lock', el)); });
  $('.popupind', el).addEventListener('click', (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); popupMenu(t, r.left, r.bottom + 6); });
  $('.aabtn', el).addEventListener('click', (e) => { e.stopPropagation(); toggleReaderPop(e.currentTarget); });
  $('.pricebtn', el).addEventListener('click', (e) => { e.stopPropagation(); priceMenu(t, e.currentTarget); });
  $('.snd', el).addEventListener('mousedown', (e) => e.stopPropagation()); // doesn't switch tabs
  $('.snd', el).addEventListener('click', (e) => { e.stopPropagation(); toggleMute(t); });
  // typing in the address field: omnibox.js
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault(); e.stopPropagation();
    const group = typeof pickedTabs === 'function' ? pickedTabs(t) : [t];
    if (group.length > 1) pickedMenu(group, e.clientX, e.clientY);
    else tabMenu(t, e.clientX, e.clientY, e.target.closest('input'));
  });
  return el;
}

/** Opens what came from the address bar (typed text or a chosen suggestion). */
/** Drag of a tab's address: the link (with its title), a small label with icon and title under the pointer. */
function linkDragStart(e, t) {
  if (!/^(https?|file):/.test(t.url || '')) { e.preventDefault(); return; }
  const dt = e.dataTransfer;
  dt.effectAllowed = 'copyLink';
  dt.setData('text/uri-list', t.url);
  dt.setData('text/plain', t.url);
  dt.setData('application/x-kona-tab', '1'); // dropped on a Kona bar it becomes a new tab, never replaces one
  dt.setData('text/html', `<a href="${escapeHtml(t.url)}">${escapeHtml(t.title || t.url)}</a>`);
  const label = document.createElement('div');
  label.id = 'link-drag';
  label.innerHTML = `<span class="tfav">${favHtml(t).html}</span><span>${escapeHtml(t.title || hostOf(t.url))}</span>`;
  document.body.appendChild(label);
  dt.setDragImage(label, 16, 16);
  setTimeout(() => label.remove(), 0); // the image is taken at dragstart
  sfx.play('select');
}

function go(t, choice) {
  // the answer to a calculation: copies the result
  if (choice.kind === 'calc') { copyText(choice.value); return; }
  if (choice.copy) { copyText(choice.copy); return; } // exchange rates and clocks: their value
  // "Switch to tab": the tab that was already open (in this window or another)
  if (choice.kind === 'tab') {
    if (choice.winId != null) api?.focusTab(choice.winId, choice.tabId);
    else if (tabs.some((x) => x.id === choice.tabId)) activate(choice.tabId);
    return;
  }
  const url = choice.url || toUrl(choice.text || '');
  if (!url) return;
  if (url === SETTINGS) { openSettings(); return; }
  if (isSearchUrl(url) && !library.isPrivate()) browseHistory.addSearch(choice.query || choice.text.trim());
  navigate(t, url);
}

/** Toggles the favorite for the tab's page. */
/** Opens Settings (reuses their tab, or a new empty tab). */
function openSettings(section) {
  if (APP_MODE) { api?.apps.toBrowser(SETTINGS); return; }
  const existing = tabs.find((x) => x.url === SETTINGS);
  const a = active();
  if (existing) activate(existing.id);
  else if (a.url === START && !a.wv) { a.url = SETTINGS; a.title = 'Settings'; render(); }
  else newTab(SETTINGS, false);
  if (section) requestAnimationFrame(() => settingsPage.scrollTo(section));
  toggleSidebar(false); // Settings takes over from the menu, focus included
  settingsFocus(section);
}

function toggleBookmark(t = active()) {
  if (!t || t.url === START || !/^https?:/.test(t.url)) return;
  const added = bookmarks.toggle(t.url, t.title);
  toast(added ? tl('Added to Favorites') : tl('Removed from Favorites'));
  render();
}
/** Saves the tab's page to the Reading List. */
function addToReadingList(t = active()) {
  if (!t || t.url === START || !/^https?:/.test(t.url)) { toast(tl('Open a page to save it to your Reading List')); return; }
  readingList.add(t.url, t.title);
  toast(tl('Saved to Reading List'));
}

function favHtml(t) {
  if (t.url === START) return { key: 'start', html: icon('compass') };
  if (t.url === SETTINGS) return { key: 'settings', html: icon('gear') };
  if (t.favicon) return { key: t.favicon, html: `<img src="${escapeHtml(t.favicon)}" alt="" />` };
  const b = brandOf(t.url);
  return { key: 'm:' + b, html: monogram(b) };
}

function paintTab(t, el) {
  const isActive = t.id === activeId;
  el.classList.toggle('active', isActive);
  el.classList.toggle('pinned', !!t.pinned);
  el.classList.toggle('picked', typeof isPicked === 'function' && isPicked(t));
  el.classList.toggle('web', !isInternal(t.url));
  el.classList.toggle('loading', t.loading);
  el.classList.toggle('secure', t.url.startsWith('https://'));
  el.classList.toggle('insecure', t.url.startsWith('http://'));
  const lk = $('.lock', el), lkIc = t.url.startsWith('http://') ? 'info' : 'lock';
  if (lk.dataset.ic !== lkIc) { lk.dataset.ic = lkIc; lk.innerHTML = icon(lkIc); }
  // JavaScript blocked on this site (per-site settings): icon on the bar
  const ji = $('.jsind', el);
  ji.hidden = !(isActive && t.jsBlockedFor && t.jsBlockedFor === t.url);
  if (!ji.hidden && !ji.firstChild) ji.innerHTML = icon('codeOff');
  // a site that can become an app (N11): "Install app"; already installed: "Open in app"
  const ab = $('.appbtn', el), as = isActive && !APP_MODE && t.appState?.url === t.url ? t.appState : null;
  ab.hidden = !(as && (as.installed || as.manifest));
  if (!ab.hidden) {
    const k = as.installed ? 'openApp' : 'installApp';
    if (ab.dataset.ic !== k) { ab.dataset.ic = k; ab.innerHTML = icon(k); }
    ab.title = as.installed ? tl('Open in app') : tl('Install app');
  }
  el.classList.toggle('bookmarked', isActive && t.url !== START && !!bookmarks.find(t.url));
  // pop-ups blocked on this page: icon on the bar (clicking shows the list and "always allow")
  const pi = $('.popupind', el);
  pi.hidden = !(isActive && t.blockedPopups?.length);
  if (!pi.hidden && !pi.firstChild) pi.innerHTML = icon('popupBlocked');
  if (typeof renderTranslateButton === 'function') renderTranslateButton(t, el, isActive); // translate-ui.js
  // reader mode: icon when the page is an article; "Aa" with the reader open
  const rb = $('.readerbtn', el), aa = $('.aabtn', el);
  rb.hidden = !(isActive && t.reader?.available);
  aa.hidden = !(isActive && t.reader?.active);
  if (!rb.hidden && !rb.firstChild) rb.innerHTML = icon('reader');
  rb.classList.toggle('on', !!t.reader?.active);
  rb.title = t.reader?.active ? tl('Hide Reader (Ctrl+Shift+R)') : tl('Show Reader (Ctrl+Shift+R)');
  // sound: 🔊 playing, 🔇 muted (click toggles)
  const snd = $('.snd', el);
  const muted = !!t.muted;
  snd.hidden = !(t.audible || muted);
  el.classList.toggle('audible', !!t.audible && !muted);
  el.classList.toggle('muted', muted);
  if (!snd.hidden && snd.dataset.state !== String(muted)) {
    snd.dataset.state = String(muted);
    snd.innerHTML = icon(muted ? 'volumeOff' : 'volume');
    snd.title = muted ? tl('Unmute tab') : tl('Mute tab');
  }
  // zoom different from the default: shows on the bar (clicking goes back to the default)
  const z = isActive && t.wv && typeof zoomFor === 'function' ? zoomFor(t.url) : settings.zoom;
  const zi = $('.zoomind', el);
  zi.hidden = Math.abs(z - (settings.zoom || 1)) < 0.001;
  if (!zi.hidden) zi.textContent = `${Math.round(z * 100)}%`;
  const bm = $('.bm', el);
  if (bm) bm.title = el.classList.contains('bookmarked') ? tl('Remove from Favorites (Ctrl+D)') : tl('Add to Favorites (Ctrl+D)');
  // suspended by the memory saver: dimmed icon and, in the tooltip, how much it freed
  el.classList.toggle('suspended', !!t.suspended);
  el.title = isActive ? '' : tabTitle(t) + (t.suspended ? `\n${suspendedNote(t)}` : '');
  el.setAttribute('aria-label', tabTitle(t) + (t.suspended ? `, ${tl('inactive')}` : ''));
  if (isActive) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
  $('.title', el).textContent = tabTitle(t);
  // app window (N11): outside the app's site, the address shows before the title (as in Chrome)
  if (APP_MODE) {
    const out = /^https?:\/\//.test(t.url) && !t.url.startsWith(APP_MODE.scope);
    el.classList.toggle('outscope', out);
    $('.title', el).dataset.host = out ? hostOf(t.url) : '';
  }

  const f = favHtml(t);
  const fav = $('.tfav', el);
  if (fav.dataset.key !== f.key) {
    fav.dataset.key = f.key;
    fav.innerHTML = f.html;
    const img = $('img', fav);
    if (img) img.onerror = () => { t.favicon = null; fav.dataset.key = ''; paintTab(t, el); };
  }

  const input = $('input', el);
  input.placeholder = library.isPrivate() ? tl('Private browsing — search or enter address') : tl('Search or enter address');
  if (document.activeElement !== input) input.value = t.draft ?? (t.url === START ? '' : t.url === SETTINGS ? tl('Settings') : hostOf(t.url));
  const loadKey = t.loading ? 'x' : 'reload';
  if (el.dataset.reload !== loadKey) {
    el.dataset.reload = loadKey;
    $('.reload', el).innerHTML = icon(loadKey);
  }
}

/** Tab strip: turns scrolling on when it doesn't fit and keeps the active tab in view. */
let stripPending = false;
/** With a single tab, the address box sits at the center of the WINDOW (not just of the free space,
 *  which is asymmetric). The offset is an animated padding-left on the tab strip. */
function centerSingleTab() {
  const strip = $('#tabs');
  const live = $$('#tabs .tab:not(.leaving)');
  let pad = 4;
  let max = 720;
  if (live.length === 1) {
    const s = strip.getBoundingClientRect();
    // the largest symmetric width around the window center that fits in the strip
    const half = Math.min(innerWidth / 2 - s.left - 4, s.right - innerWidth / 2 - 4);
    const w = Math.min(720, Math.floor(half * 2));
    if (w >= 300) { max = w; pad = Math.round(innerWidth / 2 - w / 2 - s.left); }
    else max = Math.min(720, s.width - 8); // too narrow: fills the strip
  }
  strip.style.setProperty('--pad-l', `${pad}px`);
  strip.style.setProperty('--single-max', `${max}px`);
}

function syncTabStrip() {
  if (stripPending) return;
  stripPending = true;
  requestAnimationFrame(() => {
    stripPending = false;
    centerSingleTab();
    const strip = $('#tabs');
    const over = strip.scrollWidth > strip.clientWidth + 1;
    strip.classList.toggle('overflowing', over);
    if (!over) { strip.scrollLeft = 0; return; }
    const el = $('#tabs .tab.active:not(.leaving)');
    if (!el) return;
    const s = strip.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.left < s.left + 20 || r.right > s.right - 20) el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  });
  // tab widths animate for 400 ms: check again once they settle
  clearTimeout(syncTabStrip.t);
  syncTabStrip.t = setTimeout(() => { if (!stripPending) { stripPending = false; syncTabStripNow(); } }, 460);
}
function syncTabStripNow() {
  centerSingleTab();
  const strip = $('#tabs');
  const over = strip.scrollWidth > strip.clientWidth + 1;
  strip.classList.toggle('overflowing', over);
  const el = $('#tabs .tab.active:not(.leaving)');
  if (!over || !el) return;
  const s = strip.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  if (r.left < s.left + 20 || r.right > s.right - 20) el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
}
new ResizeObserver(syncTabStrip).observe($('#tabs'));
$('#tabs').addEventListener('transitionend', (e) => { if (e.propertyName === 'flex-grow' || e.propertyName === 'max-width') syncTabStrip(); });
$('#tabs').addEventListener('wheel', (e) => {
  const strip = e.currentTarget;
  if (!strip.classList.contains('overflowing') || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  strip.scrollBy({ left: e.deltaY });
  e.preventDefault();
}, { passive: false });

/** On the new tab, the acrylic bar follows the background's tone; on pages, the page's own top edge (sampleBar). */
function syncToolbarTone() {
  const onStart = $('#start').classList.contains('show');
  const tb = $('#toolbar');
  const bar = (!onStart && !$('#settings').classList.contains('show') && !document.body.matches('.private, .ov-open') && active()?.wv && active().bar) || null;
  tb.classList.toggle('site-tint', !!bar);
  paintBar(bar?.color || null);
  tb.classList.toggle('tone-dark', onStart ? $('#start').classList.contains('tone-dark') : bar?.tone === 'dark');
  tb.classList.toggle('tone-light', onStart ? $('#start').classList.contains('tone-light') : bar?.tone === 'light');
}

/** The bar's skin on site tabs: one color; a new one is interpolated from the last (CSS transition). With no color,
 *  the skin fades out; coming back, it takes the color while hidden and then fades in. */
function paintBar(color) {
  const skin = $('#bar-skin');
  if (!color) { skin.classList.remove('in'); return; }
  // as oklch, the browser interpolates in Oklab: the steps between two colors look even to the eye (no muddy middle)
  const c = `oklch(from ${color} l c h)`;
  if (!skin.classList.contains('in')) { skin.style.transition = 'none'; skin.style.backgroundColor = c; void skin.offsetWidth; skin.style.transition = ''; }
  else skin.style.backgroundColor = c;
  skin.classList.add('in');
}

/** Site tabs: the bar disappears into the page, the way Safari does it. The page tells what is under the bar
 *  (preload/page-tint.js): content scrolling by comes with its background color, from the DOM, at no cost; a pinned
 *  header or the page's top holds still, so one capture of a few rows gives its color, whatever paints it. The bar
 *  doesn't wait for that capture: it goes at once to the color those pixels had last time, or to the one the page's CSS
 *  adds up to (`look`), and the capture only confirms it. */
function onPageTint(t, r) {
  if (!r || typeof r.color !== 'string' || !CSS.supports('color', r.color)) return;
  t.tint = { kind: r.kind === 'sample' ? 'sample' : 'color', color: r.color, key: `${r.key}|${r.color}|${r.look}` };
  clearTimeout(t.tintTimer);
  if (t.tint.kind === 'color') { setBarColor(t, r.color); return; }
  const now = t.tintSeen?.get(t.tint.key) || (typeof r.look === 'string' && CSS.supports('color', r.look) ? r.look : null);
  // a header that just slid in, or the page settling at its top: one capture once it holds still
  const settle = () => { t.tintTimer = setTimeout(() => sampleBar(t, true), 180); };
  // a page still coming up may be white for an instant before its styles arrive: a color the site
  // chose only has to last a little, but white waits for the pixels, or a dark site would flash white in the bar
  if (t.loading || !t.tintSeen) {
    if (now && luminance(cssToHex(now)) < 0.9) t.tintTimer = setTimeout(() => { setBarColor(t, now); settle(); }, 60);
    else settle();
  } else if (now) { setBarColor(t, now); settle(); }
  else t.tintTimer = setTimeout(() => { sampleBar(t, true); settle(); }, 34); // only pixels can tell: as soon as this frame is on screen
}
/** Another page within the same document (a site that swaps its content): its top may look different under the same CSS. */
function resampleBar(t) {
  t.tintSeen?.clear();
  for (const ms of [300, 1000]) setTimeout(() => { if (t.wv && t.tint?.kind === 'sample') sampleBar(t); }, ms);
}
function setBarColor(t, color) {
  const hex = cssToHex(color);
  if (t.bar?.color === hex) return;
  // around 0.25 dark text starts reading better than white; the margin keeps the icons from flipping back and forth
  // on colors near it
  const lum = luminance(hex), was = t.bar?.tone;
  const tone = was === 'light' ? (lum < 0.2 ? 'dark' : 'light') : was === 'dark' ? (lum > 0.3 ? 'light' : 'dark') : (lum > 0.25 ? 'light' : 'dark');
  t.bar = { color: hex, tone };
  if (t.id === activeId) syncToolbarTone();
}
/** Any CSS color → #rrggbb, composited over white when translucent (a canvas does the parsing). */
const cssToHex = (() => {
  const cx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  return (color) => {
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, 1, 1); cx.fillStyle = color; cx.fillRect(0, 0, 1, 1);
    const [r, g, b] = cx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };
})();
/** The color covering most of some RGBA pixels (colors grouped in steps of 16, then averaged). */
function dominantColor(px) {
  const groups = new Map();
  for (let i = 0; i < px.length; i += 4) {
    // where the page paints nothing the capture is see-through: on screen that's the white behind every page
    const al = px[i + 3] / 255, [r, g, b] = [0, 1, 2].map((c) => Math.round(px[i + c] * al + 255 * (1 - al)));
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const sum = groups.get(k) || [0, 0, 0, 0];
    sum[0] += r; sum[1] += g; sum[2] += b; sum[3]++;
    groups.set(k, sum);
  }
  const [r, g, b, n] = [...groups.values()].reduce((a, v) => (v[3] > a[3] ? v : a));
  return `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
}
/** One capture of the page's top rows, turned into the color covering most of them (also tells whether the page
 *  has painted, for revealPage). `must`: if a capture is already under way, another follows it. */
async function sampleBar(t, must = false) {
  if (t.sampling) { t.resample ||= must; return false; }
  t.sampling = true;
  const asked = t.tint;
  try {
    // capturePage can stay unanswered (no frame comes while the window is minimized or hidden): give up after 600 ms
    const shot = await Promise.race([t.wv.capturePage({ x: 0, y: 0, width: t.wv.clientWidth, height: 4 }), new Promise((r) => setTimeout(r, 600))]);
    if (!shot || shot.isEmpty()) return false; // nothing painted yet
    // the color only follows the page's word: nothing yet (not painted, or a page without it: PDF, view-source:)
    // means the plain bar; content scrolled under it meanwhile means its DOM color
    if (!t.tint) return true;
    if (asked && t.tint !== asked) return true; // the top changed meanwhile: these pixels are of what was there before
    if (t.tint.kind !== 'sample') { setBarColor(t, t.tint.color); return true; }
    // NativeImage bitmaps need Buffer, which this context doesn't have: the pixels come through a canvas
    const pic = new Image(); pic.src = shot.toDataURL(); await pic.decode();
    const cv = document.createElement('canvas'); cv.width = pic.naturalWidth; cv.height = pic.naturalHeight;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(pic, 0, 0);
    if (!t.tint || (asked && t.tint !== asked)) return true;
    const color = dominantColor(cx.getImageData(0, 0, cv.width, cv.height).data);
    if (t.tint.kind === 'sample') { (t.tintSeen ||= new Map()).set(t.tint.key, color); setBarColor(t, color); }
    return true;
  } catch { return false; /* page not ready */ } finally {
    t.sampling = false;
    if (t.resample) { t.resample = false; sampleBar(t); }
  }
}
// While a page loads at its top, its first paints change the edge: sample a few times a second until it stops
// loading. Pages without the preload's report (pdf, view-source:) are sampled the same way.
setInterval(() => {
  const a = active();
  if (a?.wv && a.loading && !a.pending && a.tint?.kind !== 'color' && !document.hidden && document.body.classList.contains('on-web')) sampleBar(a);
}, 250);

/** A page opened from the new tab stays covered by the new tab until it has painted
 *  (the page renders underneath it), then the new tab fades away over it while the bar fades into the page's color,
 *  as in Safari: no white flash under a dark bar. */
async function revealPage(t) {
  const tok = t.pending;
  if (!tok || t.revealing) return;
  t.revealing = true;
  // DOM ready isn't painted yet: waits for a first frame (it also gives the color, so both fade together)
  for (let i = 0; t.pending === tok && !(await sampleBar(t)) && i < 30; i++) await new Promise((r) => setTimeout(r, 100));
  t.revealing = false;
  if (t.pending !== tok) return;
  t.pending = null;
  if (t.id === activeId) render();
}
/** Starts hiding a page until it paints. Whatever happens (no frame, mailto:, a download), it shows within 4 s. */
function holdPage(t) {
  const tok = t.pending = {};
  setTimeout(() => { if (t.pending !== tok) return; t.pending = null; if (t.id === activeId) render(); }, 4000);
}

let startShownFor = null;
function render() {
  if (typeof paintSafe === 'function') paintSafe(); // dangerous-site warning of the current tab (safe-ui.js)
  const strip = $('#tabs');
  $$('.tab:not(.leaving)', strip).forEach((el) => {
    if (tabs.some((t) => String(t.id) === el.dataset.id)) return;
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 420);
  });
  tabs.forEach((t, i) => {
    let el = tabEl(t);
    if (!el) {
      el = createTabEl(t);
      el.classList.add('entering');
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('entering')));
    }
    const live = $$('.tab:not(.leaving)', strip);
    if (live[i] !== el) strip.insertBefore(el, live[i] || null);
    paintTab(t, el);
  });

  const a = active();
  tabs.forEach((t) => {
    if (!t.wv) return;
    const was = t.wv.classList.contains('active');
    t.wv.classList.toggle('parked', t !== a && !was); // the one leaving stays visible under the fade
    if (was && t !== a) t.wv.classList.add('under'); // stays underneath during the next one's fade
    else if (t === a || !was) t.wv.classList.remove('under');
    t.wv.classList.toggle('active', t === a);
  });
  $$('#views webview.under').forEach((wv) => { if (!tabs.some((t) => t.wv === wv && t !== a)) wv.classList.remove('under'); });
  clearTimeout(parkTimer);
  parkTimer = setTimeout(() => $$('#views webview.under').forEach((wv) => { wv.classList.remove('under'); wv.classList.add('parked'); }), 300); // after the .22 s fade
  const onStart = a.url === START;
  const onSettings = a.url === SETTINGS;
  const showStart = onStart || !!(a.wv && a.pending); // a page that hasn't painted yet: the new tab stays (revealPage)
  $('#start').classList.toggle('show', showStart);
  $('#start').classList.toggle('ghost', showStart && !onStart);
  $('#settings').classList.toggle('show', onSettings);
  if (onSettings && typeof settingsPage !== 'undefined') settingsPage.render();
  if (onStart && startShownFor !== a.id) {
    renderStartContent();
    refreshCuration();
    showCuration();
    const start = $('#start');
    start.classList.remove('enter');
    void start.offsetWidth; // restarts the animation
    start.classList.add('enter');
  }
  startShownFor = onStart ? a.id : null;
  syncToolbarTone();
  library.onTabsChanged();
  syncTabStrip();
  document.body.classList.toggle('on-web', !showStart && !onSettings);
  document.body.classList.toggle('on-start', showStart);
  if (!onStart) { toggleCustomize(false); closeFolderPop(); }
  $('#back').disabled = !(a.canBack || (a.fromStart && !onStart));
  $('#fwd').disabled = !a.canFwd;
  updateWindowTitle();
}
/** Window title (taskbar, Alt+Tab). With more than one profile open, it carries the profile name (O7). */
let winProfileTag = '';
function updateWindowTitle() {
  const a = active();
  const brand = winProfileTag ? `Kona (${winProfileTag})` : 'Kona';
  document.title = APP_MODE ? (a?.title || APP_MODE.name) : !a || a.url === START || !a.title ? brand : `${a.title} — ${brand}`;
}
api?.on('win:identity', (d) => { winProfileTag = typeof d?.profile === 'string' ? d.profile : ''; updateWindowTitle(); });

function goBack() {
  const a = active();
  if (a.wv && a.canBack) a.wv.goBack();
  else if (a.fromStart && a.url !== START) {
    discardParked(a);
    if (a.wv) {
      a.wv.classList.remove('active', 'under');
      a.wv.classList.add('parked');
      a.parked = { wv: a.wv, url: a.url, title: a.title, favicon: a.favicon };
    }
    Object.assign(a, { wv: null, url: START, title: 'New Tab', favicon: null, canBack: false, canFwd: !!a.parked, loading: false });
    render();
  }
}

function goForward() {
  const a = active();
  if (a.url === START && a.parked) {
    const p = a.parked;
    a.parked = null;
    Object.assign(a, { wv: p.wv, url: p.url, title: p.title, favicon: p.favicon, fromStart: true, loading: false });
    try { a.canBack = a.wv.canGoBack(); a.canFwd = a.wv.canGoForward(); } catch { a.canBack = false; a.canFwd = false; }
    render();
  } else {
    a.wv?.goForward();
  }
}

/* ───────────── Overview ───────────── */
// Keyboard navigation: Alt+V opens/closes, arrows choose, Enter opens, Esc closes.
// Mouse and keyboard move the same selection, so there are never two highlights at once.
let ovSel = 0;
const ovOpen = () => $('#overview').classList.contains('show');

async function openOverview() {
  toggleCustomize(false);
  await captureThumb(active());
  ovSel = Math.max(0, tabs.indexOf(active()));
  buildOverview();
  sfx.play('open');
  $('#overview').classList.add('show');
  document.body.classList.add('ov-open'); syncToolbarTone();
  $('#btn-overview').classList.add('on');
  // takes focus away from the page, so the arrows reach here
  $('#ov-grid').focus({ preventScroll: true });
  ovSelect(ovSel, false);
}
const toggleOverview = () => (ovOpen() ? closeOverview() : openOverview());
function closeOverview() {
  const wasOpen = ovOpen();
  if (wasOpen) sfx.play('close');
  $('#ov-grid').classList.remove('kb');
  $('#overview').classList.remove('show');
  // focus goes back to the page, so the keyboard scrolls the opened tab
  if (wasOpen && document.activeElement === $('#ov-grid')) active()?.wv?.focus();
  document.body.classList.remove('ov-open'); syncToolbarTone();
  $('#btn-overview').classList.remove('on');
}

function buildOverview() {
  const grid = $('#ov-grid');
  $('#ov-count').textContent = tln(tabs.length, '{n} Tab', '{n} Tabs');
  grid.innerHTML = '';
  const wp = wallpaperStyle().css || 'linear-gradient(135deg, #9ec5ff, #f7c2e1 55%, #ffd9a8)';
  ovSel = Math.min(ovSel, tabs.length - 1);
  tabs.forEach((t, i) => {
    const card = document.createElement('div');
    card.className = 'ov-card' + (t.id === activeId ? ' current' : '') + (i === ovSel ? ' sel' : '');
    card.style.transitionDelay = `${i * 25}ms`;
    let cls = '', style = '', inner = '';
    if (t.url === START) style = `background:${wp}`;
    else if (t.url === SETTINGS) { cls = 'page-thumb'; inner = `<span class="big-mono">${icon('gear')}</span><span class="host">${tl('Settings')}</span>`; }
    else if (t.thumb) style = `background-image:url(${t.thumb})`;
    else {
      cls = 'page-thumb';
      inner = `<span class="big-mono">${(brandOf(t.url)[0] || '?').toUpperCase()}</span><span class="host">${escapeHtml(hostOf(t.url))}</span>`;
    }
    card.innerHTML = `
      <div class="thumb ${cls}" style="${escapeHtml(style)}">${inner}<button class="ov-x glass" title="Close tab">${icon('x')}</button></div>
      <div class="cap"><span class="tfav">${favHtml(t).html}</span><span>${escapeHtml(tabTitle(t))}</span></div>`;
    card.addEventListener('click', (e) => {
      if (e.target.closest('.ov-x')) { closeTab(t.id, { force: true }); return; }
      sfx.play('select');
      activate(t.id);
      closeOverview();
    });
    card.addEventListener('mouseenter', () => { grid.classList.remove('kb'); ovSelect(tabs.indexOf(t), false); });
    grid.appendChild(card);
  });
}

/* ───────────── New tab: content (real library data) ───────────── */
function renderStartContent() {
  const favs = bookmarks.list.slice(0, 16);
  // discreet "+" after the last favorite (blends into the background until the mouse passes)
  const add = `<button class="fav-item fav-add" id="fav-add" style="--i:${favs.length}" title="${tl('Add favorite')}">
        <span class="tile">${icon('plus')}</span><span class="label">${tl('Add')}</span></button>`;
  $('#fav-grid').innerHTML = favs.map((f, i) => favTile(f, i)).join('') + add;
  if (folderPop.id && !bookmarks.get(folderPop.id)) closeFolderPop();
  const visits = typeof browseHistory !== 'undefined' ? browseHistory.data.visits : [];
  const freq = [...visits].sort((a, b) => b.n - a.n || b.t - a.t).slice(0, 4);
  $('#freq-grid').innerHTML = freq.length
    ? freq.map((f, i) => `
      <button class="freq" data-url="${escapeHtml(f.url)}" style="--i:${i + favs.length}">
        <span class="ftile">${siteIcon(f.url)}</span>
        <div><b>${escapeHtml(f.title || hostOf(f.url))}</b><span>${escapeHtml(hostOf(f.url))}</span></div>
      </button>`).join('')
    : `<p class="start-empty">${tl('The sites you visit most will show up here.')}</p>`;
  // Privacy: real profile data (only when the section is visible)
  if (settings.sections.privacy) {
    const label = { allow: tl('Cookies allowed'), 'block-third-party': tl('Third-party cookies blocked'), 'block-all': tl('All cookies blocked') }[settings.cookies];
    $('#privacy-body').innerHTML = `<div class="big-num" id="pv-sites">–</div>
      <p>${tl('sites store cookies in this profile.')}<br><b>${label}</b>${settings.gpc ? ` · <b>GPC</b> ${tl('on')}` : ''}</p>`;
    api?.sitesList(PROFILES.currentProfile().partition).then((l) => { const el = $('#pv-sites'); if (el) el.textContent = l.length; });
  }
  const unread = readingList.items.filter((x) => !x.read).slice(0, 3);
  $('#reading-list').innerHTML = unread.length
    ? unread.map((x) => `<li data-url="${escapeHtml(x.url)}" data-rid="${x.id}"><b>${escapeHtml(x.title)}</b><span>${escapeHtml(hostOf(x.url))}</span></li>`).join('')
    : `<li class="start-empty">${tl('Nothing to read right now. Press Ctrl+Shift+D to save a page.')}</li>`;
}
/** An item of the favorites grid: site or folder (icon with up to 4 thumbnails, like on the iPhone). */
function favTile(f, i) {
  if (f.folder) {
    const sites = bookmarks.all(f.children).slice(0, 4);
    const minis = sites.length ? [0, 1, 2, 3].map((k) => (sites[k] ? `<span class="mini">${siteIcon(sites[k].url)}</span>` : '<span class="mini slot"></span>')).join('') : '';
    return `<button class="fav-item fav-folder" draggable="true" data-folder="${f.id}" style="--i:${i}" title="${escapeHtml(f.title)}">
        <span class="tile glass">${minis ? `<span class="minis">${minis}</span>` : icon('folder')}</span>
        <span class="label">${escapeHtml(f.title)}</span>
      </button>`;
  }
  return `<button class="fav-item" draggable="true" data-url="${escapeHtml(f.url)}" data-bm="${f.id}" style="--i:${i}" title="${escapeHtml(f.title)}">
        <span class="tile glass">${siteIcon(f.url)}</span>
        <span class="label">${escapeHtml(f.title)}</span>
      </button>`;
}

/* Favorites folder opened on the new tab: panel with its items (subfolders open in the same panel) */
const folderPop = { id: null, trail: [], anchor: null };
function openFolderPop(id, anchor) {
  const f = bookmarks.get(id);
  if (!f) return;
  if (anchor) { folderPop.trail = []; folderPop.anchor = anchor; }
  else if (folderPop.id) folderPop.trail.push(folderPop.id);
  folderPop.id = id;
  const pop = $('#folder-pop');
  pop.innerHTML = `<div class="fp-head">
      ${folderPop.trail.length ? `<button class="tb small" data-fp-back title="${tl('Back')}">${icon('back')}</button>` : ''}
      <b>${escapeHtml(f.title)}</b><span>${bookmarks.count(f.children)}</span></div>
    <div class="fav-grid fp-grid">${f.children.length ? f.children.map((c, i) => favTile(c, i)).join('') : `<p class="start-empty">${tl('This folder is empty.')}</p>`}</div>`;
  hydrateIcons(pop);
  placeFolderPop();
  if (!pop.classList.contains('show')) { pop.classList.add('show'); sfx.play('open'); }
}
function placeFolderPop() {
  const pop = $('#folder-pop');
  const a = folderPop.anchor?.isConnected ? folderPop.anchor.getBoundingClientRect() : null;
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const vw = innerWidth, vh = innerHeight;
  let x = a ? a.left + a.width / 2 - w / 2 : (vw - w) / 2;
  let y = a ? a.bottom + 10 : (vh - h) / 2;
  if (a && y + h > vh - 16) y = Math.max(60, a.top - h - 10);
  x = Math.min(Math.max(16, x), vw - w - 16);
  pop.style.left = `${x}px`; pop.style.top = `${y}px`;
}
function closeFolderPop() {
  const pop = $('#folder-pop');
  if (!pop.classList.contains('show')) { folderPop.id = null; return false; }
  pop.classList.remove('show');
  folderPop.id = null; folderPop.trail = [];
  sfx.play('close');
  return true;
}
$('#folder-pop').addEventListener('click', (e) => {
  if (e.target.closest('[data-fp-back]')) {
    const prev = folderPop.trail.pop();
    folderPop.id = null;
    if (prev) { const t = folderPop.trail; openFolderPop(prev); folderPop.trail = t; }
    return;
  }
  const sub = e.target.closest('[data-folder]');
  if (sub) { sfx.play('select'); openFolderPop(sub.dataset.folder); return; }
  const el = e.target.closest('[data-url]');
  if (el) { closeFolderPop(); navigate(active(), el.dataset.url); }
});
$('#folder-pop').addEventListener('auxclick', (e) => {
  const el = e.target.closest('[data-url]');
  if (e.button === 1 && el) { e.preventDefault(); newTab(el.dataset.url, false); }
});
document.addEventListener('mousedown', (e) => {
  if (folderPop.id && !e.target.closest('#folder-pop, .fav-folder')) closeFolderPop();
}, true);
addEventListener('resize', () => { if (folderPop.id) placeFolderPop(); });

/* Add a favorite through the new tab's "+" */
function openFavSheet() {
  $('#fav-url').value = '';
  $('#fav-name').value = '';
  $('#fav-error').hidden = true;
  openSheet('#fav-sheet');
  $('#fav-url').focus();
}
function saveFav() {
  const raw = $('#fav-url').value.trim();
  const url = raw && toUrl(raw);
  if (!url || isSearchUrl(url) || !/^https?:\/\//.test(url)) {
    $('#fav-error').hidden = false;
    $('#fav-url').focus();
    return;
  }
  const brand = brandOf(url);
  const name = $('#fav-name').value.trim() || brand.charAt(0).toUpperCase() + brand.slice(1);
  closeSheet('#fav-sheet');
  if (!bookmarks.add(url, name)) { toast(tl('That site is already in your Favorites')); return; }
  sfx.play('select');
  renderStartContent();
}
$('#fav-save').addEventListener('click', saveFav);
$('#fav-cancel').addEventListener('click', () => closeSheet('#fav-sheet'));
$('#fav-sheet').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveFav(); } });
$('#fav-url').addEventListener('input', () => { $('#fav-error').hidden = true; });

$('#start').addEventListener('click', (e) => {
  if (e.target.closest('#fav-add')) { openFavSheet(); return; }
  const folder = e.target.closest('.fav-folder');
  if (folder) {
    if (folderPop.id === folder.dataset.folder) closeFolderPop();
    else { sfx.play('select'); openFolderPop(folder.dataset.folder, folder); }
    return;
  }
  const el = e.target.closest('[data-url]');
  if (!el) return;
  if (el.dataset.rid) readingList.setRead(el.dataset.rid, true);
  navigate(active(), el.dataset.url);
});

/* Reordering favorites on the new tab by dragging: the tiles make room live, the order is saved on drop */
const favDrag = { el: null, dropped: false };
const favId = (el) => el?.dataset.bm || el?.dataset.folder;
$('#fav-grid').addEventListener('dragstart', (e) => {
  const el = e.target.closest?.('.fav-item:not(.fav-add)');
  if (!el) return;
  favDrag.el = el; favDrag.dropped = false;
  closeFolderPop();
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', el.dataset.url || el.title);
  requestAnimationFrame(() => el.classList.add('dragging'));
  sfx.play('tick');
});
$('#fav-grid').addEventListener('dragover', (e) => {
  if (!favDrag.el) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const over = e.target.closest('.fav-item:not(.fav-add)');
  if (!over || over === favDrag.el) return;
  const r = over.getBoundingClientRect();
  const ref = e.clientX < r.left + r.width / 2 ? over : over.nextElementSibling;
  if (ref === favDrag.el || ref === favDrag.el.nextElementSibling) return;
  const items = $$('.fav-item', $('#fav-grid'));
  const before = new Map(items.map((el) => [el, el.getBoundingClientRect()]));
  $('#fav-grid').insertBefore(favDrag.el, ref);
  if (!reducedMotion.matches) items.forEach((el) => {
    const a = before.get(el), b = el.getBoundingClientRect();
    if (el !== favDrag.el && (a.left !== b.left || a.top !== b.top)) {
      el.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 220, easing: EASE });
    }
  });
  sfx.play('tick');
});
$('#fav-grid').addEventListener('drop', (e) => {
  if (!favDrag.el) return;
  e.preventDefault();
  favDrag.dropped = true;
  const el = favDrag.el;
  const next = el.nextElementSibling;
  const moved = favId(next) ? bookmarks.move(favId(el), favId(next), 'before')
    : bookmarks.move(favId(el), favId(el.previousElementSibling), 'after');
  if (moved) sfx.play('select');
});
$('#fav-grid').addEventListener('dragend', () => {
  const el = favDrag.el;
  favDrag.el = null;
  el?.classList.remove('dragging');
  if (!favDrag.dropped) renderStartContent(); // drag cancelled (Esc or dropped outside): back to the saved order
});

/* ───────────── Window ───────────── */
$('#winctl').addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act) api?.[act]();
});
function setMaximized(max) {
  $('#btn-max').innerHTML = max ? WIN_ICONS.restore : WIN_ICONS.max;
  $('#btn-max').title = max ? tl('Restore') : tl('Maximize');
}
$('#toolbar').addEventListener('dblclick', (e) => {
  if (e.target === e.currentTarget || e.target.id === 'tabs') api?.maximize();
});

/* ───────────── Bindings ───────────── */
$('#btn-sidebar').addEventListener('click', () => toggleSidebar());
$('#back').addEventListener('click', goBack);
$('#fwd').addEventListener('click', goForward);
$('#btn-new').addEventListener('click', () => newTab());
$('#btn-overview').addEventListener('click', () => ($('#overview').classList.contains('show') ? closeOverview() : openOverview()));
$('#ov-done').addEventListener('click', closeOverview);
$('#ov-new').addEventListener('click', () => { closeOverview(); newTab(); });
$('#btn-customize').addEventListener('click', () => toggleCustomize());


function toggleSidebar(force) {
  const was = document.body.classList.contains('sidebar-open');
  const open = document.body.classList.toggle('sidebar-open', force);
  if (open !== was) sfx.play(open ? 'open' : 'close');
  $('#btn-sidebar').classList.toggle('on', open);
  if (open && !was) { // entrance animation of the items only when opening (not on every update)
    $('#sidebar').classList.add('opening');
    clearTimeout(toggleSidebar.t);
    toggleSidebar.t = setTimeout(() => $('#sidebar').classList.remove('opening'), 600);
  }
  // With focus in the menu, clicking a page (another process) fires "focusin" on the <webview> → close
  if (open && !was) {
    $('#sidebar').focus({ preventScroll: true });
    // already on the first item: the arrows work without the mouse (a11y.js)
    if (typeof sidebarFocusFirst === 'function') sidebarFocusFirst();
  }
}

// Clicking outside the sidebar closes it. Panels opened from it don't count as "outside".
const sidebarStays = () => typeof sb !== 'undefined' && sb.view === 'guide'; // but the Style guide, that is looked at together with the page
const leaveSidebar = () => { if (document.body.classList.contains('sidebar-open') && !sidebarStays()) toggleSidebar(false); };
const SIDEBAR_INSIDE = '#note-bar, #note-card, #sidebar, #btn-sidebar, #import-sheet, #profile-pop, #profile-sheet, #ask-sheet, #ext-sheet, #confirm-sheet, #clear-sheet, #sites-sheet, #perm-sheet, #app-sheet, #print-sheet, #quote-sheet, #scrim, #toast';
document.addEventListener('mousedown', (e) => {
  if (!e.target.closest(SIDEBAR_INSIDE)) leaveSidebar();
}, true);
document.addEventListener('focusin', (e) => {
  if (e.target.tagName === 'WEBVIEW') leaveSidebar();
});
// Click inside a page (reported by the main process): also "outside the menu"
/** Marks the tab at index i in the overview; with scroll, brings the card into view. */
function ovSelect(i, scroll = true) {
  const cards = $('#ov-grid').children;
  if (!cards.length) return;
  const prev = ovSel;
  ovSel = Math.max(0, Math.min(i, cards.length - 1));
  if (ovSel !== prev && ovOpen()) sfx.play('tick');
  for (let k = 0; k < cards.length; k++) cards[k].classList.toggle('sel', k === ovSel);
  if (scroll) cards[ovSel].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function overviewKey(e) {
  const grid = $('#ov-grid');
  const cols = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length);
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
  if (step !== undefined) {
    const next = ovSel + step;
    // up/down doesn't leave the grid; sideways moves from one row to the next
    if (next >= 0 && next < tabs.length) ovSelect(next);
    grid.classList.add('kb');
  } else if (e.key === 'Home') { ovSelect(0); grid.classList.add('kb'); }
  else if (e.key === 'End') { ovSelect(tabs.length - 1); grid.classList.add('kb'); }
  else if (e.key === 'Enter' || e.key === ' ') {
    const t = tabs[ovSel];
    sfx.play('select');
    if (t) activate(t.id);
    closeOverview();
  } else return false;
  return true;
}

api?.on('page:mousedown', leaveSidebar);
// A press on the empty bar (a window drag region: the DOM never sees it, the main process reports every press):
// like any click outside, it closes menus and pop-ups, then the address leaves editing (after the menu, which gives the focus back)
function inDragRegion(el) {
  for (; el; el = el.parentElement) {
    const r = getComputedStyle(el).getPropertyValue('app-region');
    if (r === 'drag' || r === 'no-drag') return r === 'drag';
  }
  return false;
}
api?.on('bar:ncdown', ({ x, y }) => {
  const el = document.elementFromPoint(x / devicePixelRatio, y / devicePixelRatio);
  if (!inDragRegion(el)) return; // the DOM got this one itself
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  if (document.activeElement?.closest('#toolbar')) document.activeElement.blur();
});
// right click there: the window's own menu, as Kona glass instead of the system's
api?.on('bar:menu', ({ x, y }) => {
  const max = wasMaximized === true;
  showMenu([
    { label: tl('New tab'), key: 'Ctrl+T', run: () => newTab() },
    { label: tl('New window'), key: 'Ctrl+N', run: () => api?.newWindow() },
    { label: tl('Reopen closed tab'), key: 'Ctrl+Shift+T', run: () => reopenClosedTab(), disabled: !closedTabs.length },
    '-',
    { label: tl('Minimize'), run: () => api?.minimize() },
    { label: max ? tl('Restore') : tl('Maximize'), run: () => api?.maximize() },
    '-',
    { label: tl('Close'), key: 'Alt+F4', run: () => api?.close() },
  ], x / devicePixelRatio, y / devicePixelRatio);
});

// app window (N11): no address bar, tabs, sidebar, favorites or groups
const APP_BLOCKED = new Set(['l', 'd', 'h', 'j', '\\', '|', 'tab', 'pageup', 'pagedown']);
function shortcut(key, shift) {
  const a = active();
  if (APP_MODE) {
    if (key === 'w') { api?.close(); return true; }
    if (key === 't' && shift) return true;
    if (key === 'n' && shift) return true;
    if (APP_BLOCKED.has(key) || (/^[1-9]$/.test(key) && !shift)) return true;
    if (key === ',') { api?.apps.toBrowser(SETTINGS); return true; }
  }
  if (key === 'z') return !shift && undoHighlight(); // only right after highlighting; otherwise the key is the field's or the page's
  if (key === 't' && shift) reopenClosedTab();
  else if (key === 't') newTab();
  else if (key === 'w') {
    const group = typeof pickedTabs === 'function' ? pickedTabs(a) : [a];
    if (group.length > 1) closePicked(group);
    else if (tabs.length === 1 && !a.pinned) api?.close(); else closeTab(activeId);
  }
  else if (key === 'l' && shift) toggleSidebar();
  else if (key === 'l') focusAddress();
  else if (key === 'r' && shift) toggleReader(a);
  else if (key === 'r') a.wv?.reload();
  else if (key === 'd' && shift) addToReadingList();
  else if (key === 'd') toggleBookmark();
  else if (key === 'h' && shift) highlightSelection();
  else if (key === 's' && shift) takeScreenshot();
  else if (key === 'h') openSidebarView('history');
  else if (key === 'j') openSidebarView('downloads');
  else if (key === 'f' || key === 'g' || key === 'f3') {
    if (key === 'f' || !findBar.isOpen()) findBar.open(); else findBar.search(true, !shift);
  }
  else if (key === '=' || key === '+') zoomStep(1);
  else if (key === '-' || key === '_') zoomStep(-1);
  else if (key === '0') zoomReset();
  else if (key === 'zoomin') zoomStep(1);
  else if (key === 'zoomout') zoomStep(-1);
  else if (key === 'back') goBack();
  else if (key === 'f11') api?.toggleFullscreen();
  else if (key === 'forward') a.wv?.goForward();
  else if (['s', 'p', 'u'].includes(key) && !shift) {
    // save, print and view source apply to the active tab's page
    if (!a.wv || !/^https?:/i.test(a.url)) return false;
    const id = a.wv.getWebContentsId();
    if (key === 's') api?.ctxDo(id, 'savePage');
    else if (key === 'p') openPrint(a); // print preview (N13)
    else openInBackground(`view-source:${a.url}`);
  }
  else if (key === 'n' && shift) api?.newPrivateWindow();
  else if (key === 'n') api?.newWindow();
  else if (key === ',') openSettings();
  else if (key === '\\' || key === '|') toggleOverview();
  // Ctrl+1…8: tab 1…8 · Ctrl+9: the last one (as in Chrome)
  else if (/^[1-9]$/.test(key) && !shift) {
    const t = key === '9' ? tabs[tabs.length - 1] : tabs[Number(key) - 1];
    if (t && t !== a) { sfx.play('tick'); activate(t.id); focusIfBlank(); }
  }
  // Ctrl+PgUp/PgDn: previous/next tab · with Shift: moves the tab left/right
  // switching tabs by keyboard plays the tick (like hovering); clicking a tab plays the selection
  else if ((key === 'pageup' || key === 'pagedown') && shift) { sfx.play('tick'); moveTabBy(a, key === 'pageup' ? -1 : 1); }
  else if (key === 'pageup' || key === 'pagedown') {
    const i = tabs.indexOf(a);
    if (tabs.length > 1) sfx.play('tick');
    activate(tabs[(i + (key === 'pageup' ? -1 : 1) + tabs.length) % tabs.length].id);
    focusIfBlank();
  }
  else if (key === 'tab') {
    const i = tabs.indexOf(a);
    if (tabs.length > 1) sfx.play('tick');
    activate(tabs[(i + (shift ? -1 : 1) + tabs.length) % tabs.length].id);
    focusIfBlank();
  } else return false;
  return true;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if ($('#perm-sheet').classList.contains('show')) { answerPerm(false); return; }
    if ($('#import-sheet').classList.contains('show')) { closeImport(); return; }
    for (const id of ['#lic-sheet', '#ss-sheet', '#af-sheet', '#pw-sheet', '#sites-sheet', '#clear-sheet', '#fav-sheet', '#app-sheet']) if ($(id).classList.contains('show')) { closeSheet(id); return; }
    if (closeFolderPop()) return;
    if (findBar.close()) return;
    if (closeProfileLayers()) return;
    if ($('#confirm-sheet').classList.contains('show')) answerConfirm(false);
    else if ($('#ext-sheet').classList.contains('show')) closeSheet('#ext-sheet');
    else if (document.body.classList.contains('sidebar-open') && !ovOpen() && !$('#custom-pop').classList.contains('show')) { if (!sidebarEscape()) toggleSidebar(false); }
    else { closeOverview(); toggleCustomize(false); }
    return;
  }
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyV') { toggleOverview(); e.preventDefault(); return; }
  if (ovOpen() && !e.altKey && !e.ctrlKey && !e.metaKey && !e.target.closest?.('input, textarea, [contenteditable]') && overviewKey(e)) {
    e.preventDefault();
    return;
  }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'i') { api?.devtools(); return; }
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyZ') { toggleSidebar(); e.preventDefault(); return; }
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyC' && document.body.classList.contains('on-start')) {
    toggleCustomize();
    // opened by keyboard: focus starts on the current theme, so the arrows work right away
    if ($('#custom-pop').classList.contains('show')) ($('#seg-theme .on') || $('#custom-pop button')).focus();
    e.preventDefault(); return;
  }
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyN') { toggleNotes(); e.preventDefault(); return; }
  if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.closest?.('input, textarea')) {
    shortcut(e.key === 'ArrowLeft' ? 'back' : 'forward'); e.preventDefault(); return;
  }
  if (e.key === 'F11' && !e.ctrlKey && !e.altKey) { api?.toggleFullscreen(); e.preventDefault(); return; }
  if (e.key === 'F3' && !e.ctrlKey && !e.altKey) { shortcut('f3', e.shiftKey); e.preventDefault(); return; }
  if (!(e.ctrlKey || e.metaKey)) return;
  if (shortcut(e.key.toLowerCase(), e.shiftKey)) e.preventDefault();
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 3) goBack();
  if (e.button === 4) goForward();
});

api?.on('shortcut', ({ key, shift, alt }) => {
  if (alt && key === 'z') toggleSidebar();
  else if (alt && key === 'v') toggleOverview();
  else if (alt && key === 'n') toggleNotes();
  else shortcut(key, shift);
});
api?.on('tab:open', (url) => newTab(url, false));
// Several windows: tab coming from another window (dragged, "move to", Ctrl+N with a link)
let lastAdopted = null; // several tabs arriving together line up after the first one
api?.on('tab:adopt', ({ url, title, restore, clientX, fresh: forNewWindow, follow }) => {
  if (typeof url !== 'string') return;
  // window opened for this tab: the arriving tab replaces the empty new tab
  const a = active();
  const fresh = forNewWindow && tabs.length === 1 && a?.url === START && !a.wv;
  let index = tabs.indexOf(a) + 1;
  if (follow && tabs.includes(lastAdopted)) index = tabs.indexOf(lastAdopted) + 1;
  else if (Number.isFinite(clientX) && typeof tabDropIndex === 'function') index = tabDropIndex(clientX);
  const t = makeTab(url, { title, index });
  if (restore) t.restore = restore;
  if (fresh) replaceTabs(tabs.filter((x) => x !== a));
  lastAdopted = t;
  if (typeof tabArrived === 'function') tabArrived(t, { follow }); // the entrance (windows.js)
  if (follow) { render(); library.onTabsChanged(); return; } // in the background: the first one stays in front
  sfx.play('tabOpen');
  activate(t.id);
});
// the primary window closed: this one takes over (a moment later, so the session it saved on closing arrives here)
api?.on('win:promote', () => setTimeout(() => library.promote(), 300));
// "Switch to tab" coming from another window's address bar
api?.on('tab:select', (id) => { if (tabs.some((t) => t.id === id)) activate(id); });
// when the window closes, the session is saved right away (without waiting for the interval)
addEventListener('pagehide', () => library.flush());
// another window changed something saved: reread
addEventListener('storage', (e) => { if (e.key) library.syncFromStorage(e.key); });
library.onChange((what) => {
  if (what === 'settings') {
    const prices = typeof watchList === 'function' ? watchList() : [];
    reloadSettings();
    applyTheme();
    applyWallpaper();
    applySections();
    render();
    if (typeof pricesSynced === 'function') pricesSynced(prices);
    if (typeof settingsPage !== 'undefined') settingsPage.refresh(); // also when its tab isn't in front: coming back to it doesn't repaint
  } else if (what === 'profiles' && typeof renderProfileUI === 'function') renderProfileUI();
  else if (what === 'language') {
    // everything the scripts drew is redone in the new language (the static HTML was already translated)
    if (typeof makeDateFormats === 'function') makeDateFormats();
    buildCustomize();
    renderStartContent();
    render();
    if (typeof settingsPage !== 'undefined') settingsPage.refresh();
    if (typeof renderSidebar === 'function') renderSidebar();
    if (typeof refreshDownloadsView === 'function') refreshDownloadsView();
    if (typeof updateDlButton === 'function') updateDlButton();
    if (typeof renderProfileUI === 'function') renderProfileUI();
    if (typeof renderMedia === 'function') renderMedia();
    setMaximized(wasMaximized ?? false);
  }
});
api?.on('update:ready', ({ version }) => {
  updateState = { status: 'ready', version }; settingsPage.refresh(); // Settings › About shows "Restart now" too
  toast(tl('Kona {version} is ready to install', { version }), { label: tl('Restart now'), run: () => api.installUpdate() });
});
let wasMaximized = null;
api?.on('win:state', ({ focused, maximized, fullscreen }) => {
  document.body.classList.toggle('blurred', !focused);
  document.body.classList.toggle('win-fullscreen', !!fullscreen);
  if (!fullscreen) document.body.classList.remove('page-fullscreen', 'peek');
  if (!fullscreen && refocusAfterFullscreen) { refocusAfterFullscreen = false; focusIfBlank(); }
  setMaximized(maximized);
  if (wasMaximized !== null && wasMaximized !== maximized) settle(maximized);
  wasMaximized = maximized;
});

/* ───────────── Extensions ───────────── */
const STORE_URL = 'https://chromewebstore.google.com/category/extensions';
let extensions = [];

async function refreshExtensions() {
  if (!api?.extList) return;
  try { extensions = await api.extList(); } catch { extensions = []; }
  $('#sb-ext-count').textContent = extensions.length || '';
  if ($('#ext-sheet').classList.contains('show')) renderExtensions();
}

function renderExtensions() {
  const list = $('#ext-list');
  if (!extensions.length) {
    list.innerHTML = `
      <div class="ext-empty">
        <span class="big">${icon('puzzle')}</span>
        <b>${tl('No extensions installed')}</b>
        <p>${tl('Open the Chrome Web Store and click “Add to Chrome” to add an extension to Kona.')}</p>
      </div>`;
    return;
  }
  list.innerHTML = extensions.map((e, i) => `
    <div class="ext-row" data-id="${e.id}" style="--i:${i}">
      <span class="eicon">${e.icon ? `<img src="${e.icon}" alt="" />` : icon('puzzle')}</span>
      <div class="einfo"><b>${escapeHtml(e.name)}<small>${escapeHtml(e.version)}</small></b><span>${escapeHtml(e.description || '')}</span></div>
      <button class="eremove">${tl('Remove')}</button>
    </div>`).join('');
}

$('#ext-list').addEventListener('click', async (e) => {
  const row = e.target.closest('.ext-row');
  if (!row || !e.target.closest('.eremove')) return;
  row.classList.add('removing');
  const name = extensions.find((x) => x.id === row.dataset.id)?.name;
  try {
    extensions = await api.extRemove(row.dataset.id);
    setTimeout(() => { renderExtensions(); $('#sb-ext-count').textContent = extensions.length || ''; }, 300);
    toast(`“${name}” removed`);
  } catch {
    row.classList.remove('removing');
    toast(tl('Couldn’t remove the extension'));
  }
});

const sheets = () => $$('.sheet.show');
function openSheet(id) {
  toggleCustomize(false);
  if (!$(id).classList.contains('show')) sfx.play('open');
  $('#scrim').classList.add('show');
  $(id).classList.add('show');
}
function closeSheet(id) {
  if ($(id).classList.contains('show')) sfx.play('close');
  $(id).classList.remove('show');
  if (!sheets().length) $('#scrim').classList.remove('show');
}
function openExtensions() {
  renderExtensions();
  openSheet('#ext-sheet');
  refreshExtensions();
}
$('#sb-extensions').addEventListener('click', openExtensions);
$('#ext-close').addEventListener('click', () => closeSheet('#ext-sheet'));
$('#ext-store').addEventListener('click', () => { closeSheet('#ext-sheet'); newTab(STORE_URL, false); });

// Install confirmation coming from the Chrome Web Store
let pendingConfirm = null;
function answerConfirm(ok) {
  if (!pendingConfirm) return;
  api?.extConfirmReply(pendingConfirm.id, ok);
  if (ok) toast(tl('Installing “{name}”…', { name: pendingConfirm.name }));
  pendingConfirm = null;
  closeSheet('#confirm-sheet');
}
api?.on('ext:confirm', (req) => {
  if (pendingConfirm) api.extConfirmReply(pendingConfirm.id, false);
  pendingConfirm = req;
  $('#confirm-icon').innerHTML = req.icon ? `<img src="${req.icon}" alt="" />` : icon('puzzle');
  $('#confirm-title').textContent = tl('Add “{name}” to Kona?', { name: req.name });
  const perms = [];
  if (req.allSites) perms.push(tl('Can read and change your data on all websites.'));
  if (req.permissions.includes('tabs') || req.permissions.includes('history')) perms.push(tl('Can see your browsing history.'));
  if (req.permissions.includes('downloads')) perms.push(tl('Can manage your downloads.'));
  if (!perms.length) perms.push(tl('This extension doesn’t ask for special permissions.'));
  $('#confirm-perms').innerHTML = perms.map((x) => `<li>${escapeHtml(x)}</li>`).join('');
  openSheet('#confirm-sheet');
  $('#confirm-yes').focus();
});
$('#confirm-yes').addEventListener('click', () => answerConfirm(true));
$('#confirm-no').addEventListener('click', () => answerConfirm(false));
$('#scrim').addEventListener('click', () => {
  if ($('#confirm-sheet').classList.contains('show')) answerConfirm(false);
  closeSheet('#ext-sheet');
  closeSheet('#fav-sheet');
  closeSheet('#pw-sheet');
  closeSheet('#af-sheet');
  if ($('#import-sheet').classList.contains('show')) closeImport();
});
api?.on('ext:changed', () => {
  const before = extensions.length;
  refreshExtensions().then(() => {
    if (extensions.length > before) toast(tl('Extension installed'));
  });
});

/* ───────────── Motion: window and reflow ───────────── */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

/** When maximizing/restoring, the content "settles" with a slight zoom and fade. */
function settle(growing) {
  // On native Windows, the system itself already animates maximize/restore
  if (reducedMotion.matches || api?.platform === 'win32') return;
  document.body.animate(
    [{ opacity: 0.35, transform: `scale(${growing ? 0.975 : 1.02})` }, { opacity: 1, transform: 'none' }],
    { duration: 480, easing: EASE },
  );
}

/** FLIP: when the grid changes rows (window resized), the items slide to their new place. */
function flipGrid(container, selector) {
  let last = new Map();
  const snap = () => { last = new Map($$(selector, container).map((el) => [el, el.getBoundingClientRect()])); };
  new ResizeObserver(() => {
    if (!reducedMotion.matches) {
      $$(selector, container).forEach((el) => {
        const a = last.get(el);
        if (!a) return;
        const b = el.getBoundingClientRect();
        if (Math.abs(a.top - b.top) < 2) return; // only when the row changes
        el.animate(
          [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }],
          { duration: 520, easing: EASE },
        );
      });
    }
    snap();
  }).observe(container);
  return snap;
}

/* ───────────── Startup ───────────── */
function reveal() {
  if (document.body.classList.contains('ready')) return;
  performance.mark('kona:ready');
  document.body.classList.add('ready', 'booting');
  setTimeout(() => document.body.classList.remove('booting'), 1200);
}
/** Waits for the window to start presenting real frames before animating
 *  (on WSL, hundreds of ms can pass between "show" and the first frame). */
function revealWhenPresenting() {
  // While the window "wakes up", the GPU is warmed up with everything at 1% opacity (invisible).
  // The opening animation only starts with frames flowing and shaders ready.
  let last = 0; let steady = 0; let warmed = false;
  warmUp().then(() => { warmed = true; });
  const tick = (t) => {
    steady = last && t - last < 40 ? steady + 1 : 0;
    last = t;
    if (steady >= 3 && warmed) reveal(); else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
api?.on('win:shown', revealWhenPresenting);

const WARMED = '#custom-pop, #overview, #ext-sheet, #scrim, #omnibox, #profile-pop';
/** Warms up the GPU: draws the panels and a "ghost" tab (with the same transitions)
 *  nearly invisible for a few frames, so the first real opening doesn't stutter. */
function warmUp() {
  const frames = (n) => new Promise((res) => { const f = () => (--n <= 0 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  return (async () => {
    buildOverview();
    renderExtensions();
    const box = document.createElement('div');
    box.id = 'warm';
    box.setAttribute('aria-hidden', 'true');
    const ghost = createTabEl({ id: -1, url: 'https://kona.invalid', title: '', loading: false });
    ghost.removeAttribute('data-id');
    ghost.className = 'tab active web secure entering';
    box.appendChild(ghost);
    document.body.appendChild(box);
    performance.mark('kona:warm-start');
    document.body.classList.add('warming', 'sidebar-open');
    const opened = $$(WARMED);
    opened.forEach((el) => el.classList.add('show'));
    await frames(3);
    ghost.classList.remove('entering');
    ghost.classList.add('editing');
    await frames(5);
    ghost.classList.add('leaving');
    document.body.classList.add('ov-open'); syncToolbarTone(); // the bar as it is under the overview: solid, its controls no longer glass
    await frames(4);
    opened.forEach((el) => el.classList.remove('show'));
    if (omnibox.items.length) omnibox.el.classList.add('show'); // typed meanwhile: its suggestions stay
    document.body.classList.remove('sidebar-open', 'ov-open'); syncToolbarTone();
    await frames(1);
    document.body.classList.remove('warming');
    performance.mark('kona:warm-end');
    // cleanup continues on its own (transitions back, invisible)
    setTimeout(() => box.remove(), 600);
  })();
}

/** After startup, loads the background tabs one by one: switching tabs becomes instant. */
let profileReadyDone = false;
function prewarmTabs() {
  // with the memory saver on, only the tabs about to be used (the latest and the current one's neighbors);
  // the others load when the person clicks, as in Chrome
  const ai = tabs.indexOf(active());
  const near = new Set([...mru.slice(0, KEEP_RENDERED), tabs[ai - 1]?.id, tabs[ai + 1]?.id]);
  const pending = tabs.filter((t) => !t.wv && !t.suspended && t.url !== START && (!settings.memorySaver || near.has(t.id)));
  const next = () => {
    const t = pending.shift();
    if (!t) return;
    if (!profileReadyDone) { pending.unshift(t); profileReady.finally(() => { profileReadyDone = true; next(); }); return; }
    if (tabs.includes(t)) ensureWebview(t);
    setTimeout(() => requestIdleCallback(next, { timeout: 2000 }), 700);
  };
  // starts after the opening animation ends (≈ 0.9 s after the UI appears)
  const start = () => setTimeout(() => requestIdleCallback(next, { timeout: 1500 }), 1200);
  if (document.body.classList.contains('ready')) start();
  else new MutationObserver((_, mo) => { if (document.body.classList.contains('ready')) { mo.disconnect(); start(); } })
    .observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
setTimeout(reveal, 2500); // safety net, in case the window's notice doesn't arrive
$$('#toolbar > *').forEach((el, i) => el.style.setProperty('--i', i));

hydrateIcons();
setMaximized(false);
const snapFavs = flipGrid($('#fav-grid'), '.fav-item');
$('#start').addEventListener('animationend', snapFavs);
buildCustomize();
refreshCuration();
refreshExtensions();
applyTheme();

syncPrefs();
const profileReady = api?.profileUse(PROFILES.currentProfile().partition, { name: PROFILES.currentProfile().name }) ?? Promise.resolve();
library.boot();

const initial = params.get('state');
if (params.get('wallpaper')) { settings.wallpaper = params.get('wallpaper'); applyWallpaper(); }
if (initial === 'sidebar') toggleSidebar();
if (initial === 'overview') openOverview();
if (initial === 'customize') toggleCustomize(true);
if (initial === 'extensions') { toggleSidebar(); openExtensions(); }
