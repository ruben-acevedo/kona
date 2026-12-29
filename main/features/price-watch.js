'use strict';
// Price drop alerts (D12, like Safari's): the price of a product page comes from the data stores publish for
// search engines (schema.org Product in JSON-LD, the "product:price" meta tags, itemprop="price"), never from
// the visible text. The list of tracked products lives in the UI (renderer/price-ui.js, per profile); here are
// reading the price of the open page, checking a tracked page in the background (the profile's own session,
// like a visit) and the Windows notification when it drops.
const { webContents, session, Notification, BrowserWindow } = require('electron');
const { handleUi } = require('../ipc');

const WORLD = 1994; // isolated world (notes 1996, Live Text 1997, translation 1998, reader mode 1999, hiding 1995)

/** "1.299,90", "1,299.90", "1299.9", "R$ 49,90" → number (null when it isn't a price). */
function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 && v < 1e8 ? Math.round(v * 100) / 100 : null;
  if (typeof v !== 'string') return null;
  if (/^\s*\d+(\.\d+)?\s*$/.test(v)) return toNumber(Number(v)); // the machine format schema.org asks for
  let s = v.replace(/[^\d.,]/g, '');
  if (!s || !/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? '.' : ',';
    s = s.split(dec === '.' ? ',' : '.').join('').replace(dec, '.');
  } else if (lastComma >= 0) {
    // "49,90" decimal; "1,299" thousands
    s = /,\d{1,2}$/.test(s) && (s.match(/,/g) || []).length === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, ''); // "1.299.000"
  else if (/^\d{1,3}\.\d{3}$/.test(s) && /[^\d.\s]/.test(v)) s = s.replace('.', ''); // "R$ 1.299": thousands, with a currency sign
  return toNumber(Number(s));
}
const currencyOf = (v) => (typeof v === 'string' && /^[A-Z]{3}$/.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : '');

/** The first Product with a price in JSON-LD (objects, arrays, @graph; offers as an object or a list). */
function fromLd(data) {
  const seen = new Set();
  const isProduct = (o) => [].concat(o?.['@type'] || []).some((t) => /^(Product|ProductGroup|IndividualProduct|Car|Book|Vehicle)$/i.test(String(t)));
  const offerPrice = (offers) => {
    for (const o of [].concat(offers || [])) {
      if (!o || typeof o !== 'object') continue;
      const price = toNumber(o.price ?? o.lowPrice ?? o.priceSpecification?.price ?? [].concat(o.priceSpecification || [])[0]?.price);
      if (price) return { price, currency: currencyOf(o.priceCurrency || o.priceSpecification?.priceCurrency || [].concat(o.priceSpecification || [])[0]?.priceCurrency) };
    }
    return null;
  };
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 8 || seen.has(o)) return null;
    seen.add(o);
    if (Array.isArray(o)) { for (const x of o) { const r = walk(x, depth + 1); if (r) return r; } return null; }
    if (isProduct(o)) {
      const p = offerPrice(o.offers) || offerPrice(o.hasVariant?.map?.((v) => v.offers).flat());
      if (p) return { ...p, title: typeof o.name === 'string' ? o.name.slice(0, 200) : '' };
    }
    for (const k of ['@graph', 'mainEntity', 'itemListElement', 'item']) { const r = walk(o[k], depth + 1); if (r) return r; }
    return null;
  };
  return walk(data, 0);
}

/** The price from what a page publishes: { ld: [JSON-LD texts], meta: { key: content } } → { price, currency, title } | null. */
function parsePrice({ ld = [], meta = {} } = {}) {
  for (const text of (Array.isArray(ld) ? ld : []).slice(0, 30)) {
    if (typeof text !== 'string' || text.length > 2_000_000) continue;
    let data;
    try { data = JSON.parse(text.trim().replace(/^<!--|-->$/g, '')); } catch { continue; }
    const r = fromLd(data);
    if (r) return r;
  }
  const m = (k) => (typeof meta?.[k] === 'string' ? meta[k] : '');
  const price = toNumber(m('product:price:amount') || m('og:price:amount') || m('itemprop:price'));
  if (price) return { price, currency: currencyOf(m('product:price:currency') || m('og:price:currency') || m('itemprop:priceCurrency')), title: m('og:title').slice(0, 200) };
  return null;
}

/** The same pieces from a page's HTML (the background check has no DOM). */
function piecesFromHtml(html) {
  const s = String(html || '').slice(0, 5_000_000);
  const ld = [...s.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map((x) => x[1]);
  const meta = {};
  const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find((v) => v != null);
  for (const [tag] of s.matchAll(/<(?:meta|span|div|data|link)\b[^>]*>/gi)) {
    const content = attr(tag, 'content');
    if (content == null) continue;
    const key = attr(tag, 'property') || attr(tag, 'name');
    if (key && !(key.toLowerCase() in meta)) meta[key.toLowerCase()] = decode(content);
    const ip = attr(tag, 'itemprop');
    if (ip && !(`itemprop:${ip}` in meta)) meta[`itemprop:${ip}`] = decode(content);
  }
  return { ld, meta }; // JSON-LD inside <script> isn't HTML-escaped
}
const decode = (v) => v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// What the open page publishes (read in an isolated world: the page's own scripts can't change the answer), and what it
// published when it left the address the data came from: a store that opens products without loading replaces it late, or never
const READ = `(() => {
  const read = () => {
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 30).map((s) => s.textContent);
    const meta = {};
    for (const el of document.querySelectorAll('meta[content], [itemprop][content]')) {
      const key = (el.getAttribute('property') || el.getAttribute('name') || '').toLowerCase();
      if (key && !(key in meta)) meta[key] = el.getAttribute('content');
      const ip = el.getAttribute('itemprop');
      if (ip && !(('itemprop:' + ip) in meta)) meta['itemprop:' + ip] = el.getAttribute('content');
    }
    return { ld, meta, title: document.title, path: location.pathname };
  };
  const data = (p) => JSON.stringify([p.ld, ['og:title', 'product:price:amount', 'og:price:amount', 'itemprop:price'].map((k) => p.meta[k])]);
  if (!globalThis.konaPrice) {
    const kept = globalThis.konaPrice = {};
    globalThis.navigation?.addEventListener('navigate', (e) => { // before the address changes
      const now = read();
      if (!kept.page || data(kept.page) !== data(now)) kept.page = now;
      if (e.navigationType === 'replace' && now.path === kept.page.path) kept.page.path = new URL(e.destination.url).pathname; // the same page tidying its address
    });
  }
  return { ...read(), before: globalThis.konaPrice.page };
})()`;

/** The price of the open page. `kept`: the same data as before the address changed; `other`: and the page isn't the one it came from. */
function parseOpen(now) {
  const got = parsePrice(now), was = got && now.before && parsePrice(now.before);
  if (!was || was.price !== got.price || was.title !== got.title || was.currency !== got.currency) return got;
  const name = (p) => String(p.title || '').replace(/^\(\d+\+?\)\s*/, ''); // "(1) Blender": a counter
  return { ...got, kept: true, other: now.path !== now.before.path || name(now) !== name(now.before) };
}

function registerPriceWatch({ partitionFor }) {
  const tab = (id) => { const wc = webContents.fromId(Number(id)); return wc && !wc.isDestroyed() && wc.getType() === 'webview' ? wc : null; };
  handleUi('price:detect', async (_e, id) => {
    const wc = tab(id);
    if (!wc || !/^https?:/i.test(wc.getURL())) return null;
    try { return parseOpen(await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: READ }])); } catch { return null; }
  });
  /** Background check of a tracked page: a normal visit through the profile's session, HTML only. */
  handleUi('price:check', async (e, url) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 2000) return null;
    const p = partitionFor(e.sender);
    if (!p || !/^persist:/.test(p)) return null; // never from private windows
    try {
      const res = await session.fromPartition(p).fetch(process.env.KONA_PRICE_URL ? process.env.KONA_PRICE_URL + encodeURIComponent(url) : url, {
        signal: AbortSignal.timeout(15000), headers: { Accept: 'text/html,application/xhtml+xml' },
      });
      if (!res.ok || !/html/i.test(res.headers.get('content-type') || 'text/html')) return null;
      return parsePrice(piecesFromHtml(await res.text()));
    } catch { return null; }
  });
  /** Windows notification of a drop; clicking it opens the page in the window that asked. */
  handleUi('price:notify', (e, { title, body, url } = {}) => {
    if (!Notification.isSupported?.() || typeof url !== 'string' || !/^https?:/i.test(url)) return false;
    const n = new Notification({ title: String(title || '').slice(0, 120), body: String(body || '').slice(0, 300), silent: false });
    const host = e.sender;
    n.on('click', () => {
      const w = BrowserWindow.fromWebContents(host);
      if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); host.send('price:open', url); }
    });
    n.show();
    return true;
  });
}

module.exports = { registerPriceWatch, parsePrice, parseOpen, piecesFromHtml, toNumber };
