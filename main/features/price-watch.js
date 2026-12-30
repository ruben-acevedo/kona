'use strict';
// Price drop alerts (D12, like Safari's): the price of a product page comes from the data stores publish for
// search engines (schema.org Product in JSON-LD, the "product:price" meta tags, itemprop="price"); in a store that
// publishes none, from the text of the page (preload/written-price-page.js). The list of tracked products lives in the
// UI (renderer/price-ui.js, per profile); here are reading the price of the open page, checking a tracked page in the
// background (the profile's own session, like a visit) and the Windows notification when it drops.
const { webContents, session, Notification, BrowserWindow } = require('electron');
const fs = require('fs');
const { handleUi } = require('../ipc');

const WORLD = 1994; // isolated world (notes 1996, Live Text 1997, translation 1998, reader mode 1999, hiding 1995)
const REACH = 'https://ruben-acevedo.github.io/kona/'; // Kona's own website, asked only when a store doesn't answer, or an http: one has no price: is there internet?
// shortcut: where github.io is blocked, a store that doesn't answer is taken for being offline; ask a second address if that is reported
const PAGE = fs.readFileSync(require('../paths').preload('written-price-page.js'), 'utf8');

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

/** The Products with a price in JSON-LD (objects, arrays, @graph; offers as an object or a list). */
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
  const products = [];
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 8 || seen.has(o)) return;
    seen.add(o);
    if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
    if (isProduct(o)) {
      const p = offerPrice(o.offers) || offerPrice(o.hasVariant?.map?.((v) => v.offers).flat());
      if (p) { products.push({ ...p, title: typeof o.name === 'string' ? o.name.slice(0, 200) : '' }); return; }
    }
    for (const k of ['@graph', 'mainEntity']) walk(o[k], depth + 1); // not itemListElement: a list of products isn't a product page
  };
  walk(data, 0);
  return products;
}

/** The price written on the page, when all the texts found in its place say the same → { price, currency, title, written: that place } | null. */
function parseWritten(found) {
  const read = (Array.isArray(found?.prices) ? found.prices : []).map((v) => ({ price: toNumber(String(v)), currency: /R\$|BRL/i.test(v) ? 'BRL' : /€|EUR/i.test(v) ? 'EUR' : 'USD' }));
  const [first] = read;
  if (!first?.price || read.some((r) => r.price !== first.price || r.currency !== first.currency)) return null;
  return { ...first, title: String(found.title || ''), written: found.path };
}

/** The Products of all the JSON-LD texts of a page. */
function productsOf(ld) {
  return (Array.isArray(ld) ? ld : []).slice(0, 30).flatMap((text) => {
    if (typeof text !== 'string' || text.length > 2_000_000) return [];
    try { return fromLd(JSON.parse(text.trim().replace(/^<!--|-->$/g, ''))); } catch { return []; }
  });
}

/** The price from what a page publishes: { ld: [JSON-LD texts], meta: { key: content } } → { price, currency, title } | null. */
function parsePrice({ ld = [], meta = {} } = {}) {
  const [first] = productsOf(ld);
  if (first) return first;
  const m = (k) => (typeof meta?.[k] === 'string' ? meta[k] : '');
  const price = toNumber(m('product:price:amount') || m('og:price:amount') || m('itemprop:price'));
  if (price) return { price, currency: currencyOf(m('product:price:currency') || m('og:price:currency') || m('itemprop:priceCurrency')), title: m('og:title').slice(0, 200) };
  return null;
}

/** Does the page publish the prices of several products, none of them the one it's about? `found`: the price written on it, if any. */
function isList({ ld, meta, items = [], title = '', heading = '' }, found) {
  const clean = (v) => decode(String(v || '')).toLowerCase().replace(/\s+/g, ' ').trim();
  const products = productsOf(ld);
  if (!products.length && (meta?.['product:price:amount'] || meta?.['og:price:amount'])) return false; // of the page itself
  const all = products.length ? products : items.map((i) => ({ price: toNumber(i.price), title: i.title })).filter((i) => i.price);
  if (new Set(all.map((p) => `${clean(p.title)}|${p.price}`)).size < 2) return false;
  if (!products.length && found?.price === all[0].price) return false;
  const [name, ...others] = [...new Set(all.map((p) => clean(p.title)))], page = [title, heading].map(clean);
  if (!name) return !products.length;
  if (page.some((s) => s.includes(name))) return false;
  // the page's name in the product's: "T-Shirt" and its "T-Shirt - S" and "T-Shirt - M", or "Watch 6" and a "Samsung Watch 6" with its accessories
  const sizeOf = (s) => (n) => n.startsWith(s) && /^\s*[-–—,(/|:]/.test(n.slice(s.length));
  if (page.some((s) => s && ([name, ...others].every(sizeOf(s)) || (products.length && name.includes(s) && !others.some((n) => n.includes(s)))))) return false;
  // a shortened name: it must fit the page better than the others do ("Raspberry Pi 4" and "Raspberry Pi 5" in "Raspberry Pi" are a list)
  const fit = (n) => { let k = 0; while (k < n.length && page.some((s) => s.includes(n.slice(0, k + 1)))) k++; return k; };
  const own = fit(name);
  return own < 12 || others.some((n) => fit(n) >= own);
}

/** A page's text in the encoding it says it's in (its headers, then its first lines). */
function textOf(bytes, type) {
  const said = /charset\s*=\s*["']?([\w-]+)/i, head = new TextDecoder('latin1').decode(bytes.slice(0, 2048));
  try { return new TextDecoder((said.exec(type || '') || said.exec(head))?.[1] || 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); } // an unknown name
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
  const text = (re) => decode((re.exec(s)?.[1] || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  return { ld, meta, title: text(/<title[^>]*>([^<]*)/i), heading: text(/<h1\b[^>]*>([\s\S]{0,2000}?)<\/h1>/i) }; // JSON-LD inside <script> isn't HTML-escaped
}
const decode = (v) => v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// What the open page publishes and the price written on it (read in an isolated world: the page's own scripts can't change
// the answer), and the same when it left the address the data came from: a store that opens products without loading
// replaces it late, or never
const READ = `${PAGE}
(() => {
  const read = () => {
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 30).map((s) => s.textContent);
    const meta = {};
    for (const el of document.querySelectorAll('meta[content], [itemprop][content]')) {
      const key = (el.getAttribute('property') || el.getAttribute('name') || '').toLowerCase();
      if (key && !(key in meta)) meta[key] = el.getAttribute('content');
      const ip = el.getAttribute('itemprop');
      if (ip && !(('itemprop:' + ip) in meta)) meta['itemprop:' + ip] = el.getAttribute('content');
    }
    let written = null;
    try { written = __konaWrittenPrice(document); } catch { /* a page that can't be read: nothing to offer */ }
    const items = [...document.querySelectorAll('[itemprop="price"][content]')].slice(0, 200).map((el) => {
      const name = el.closest('[itemtype*="Product"]')?.querySelector('[itemprop="name"]');
      return { price: el.getAttribute('content'), title: name?.getAttribute('content') || name?.textContent || '' };
    });
    return { ld, meta, items, written, heading: document.querySelector('h1')?.textContent, title: document.title, path: location.pathname };
  };
  const data = (p) => JSON.stringify([p.ld, ['og:title', 'product:price:amount', 'og:price:amount', 'itemprop:price'].map((k) => p.meta[k]), p.written && [p.written.prices, p.written.title]]);
  if (!globalThis.konaPrice) {
    const kept = globalThis.konaPrice = {};
    globalThis.navigation?.addEventListener('navigate', (e) => { // before the address changes
      if (e.hashChange) return;
      // a store tidying its address while the page scrolls: what was read last is enough
      const now = e.navigationType === 'replace' && new URL(e.destination.url).pathname === location.pathname && kept.last?.path === location.pathname ? kept.last : read();
      if (!kept.page || data(kept.page) !== data(now)) kept.page = now;
      if (e.navigationType === 'replace' && now.path === kept.page.path) kept.page.path = new URL(e.destination.url).pathname; // the same page tidying its address
    });
  }
  return { ...(globalThis.konaPrice.last = read()), before: globalThis.konaPrice.page };
})()`;

/** The price of the open page: the published one first. `kept`: the same as before the address changed; `other`: and the page isn't the one it came from. */
function parseOpen(now) {
  const read = (parse) => {
    const got = parse(now), was = got && now.before && parse(now.before);
    // a written price may be drawn after its title: the same one is doubted even under a new title
    if (!was || was.price !== got.price || was.currency !== got.currency || (was.title !== got.title && !got.written)) return got;
    const name = (p) => String(p.title || '').replace(/^\(\d+\+?\)\s*/, ''); // "(1) Blender": a counter
    return { ...got, kept: true, other: was.title === got.title && (now.path !== now.before.path || name(now) !== name(now.before)) };
  };
  const written = read((p) => parseWritten(p.written)), stated = isList(now, written) ? null : read(parsePrice);
  if (stated && !stated.other) return { ...stated, text: written }; // `text`: for a product tracked before its store published the price
  // published data left behind by another product: what is written now, once it had its time to change
  return written && !written.other && stated ? { ...written, kept: true } : written || stated;
}

function registerPriceWatch({ partitionFor }) {
  const tab = (id) => { const wc = webContents.fromId(Number(id)); return wc && !wc.isDestroyed() && wc.getType() === 'webview' ? wc : null; };
  handleUi('price:detect', async (_e, id) => {
    const wc = tab(id);
    if (!wc || !/^https?:/i.test(wc.getURL())) return null;
    try { return parseOpen(await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: READ }])); } catch { return null; }
  });
  const online = (ses) => ses.fetch(REACH, { method: 'HEAD', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(() => true, () => false);
  /** Background check of a tracked page: a normal visit through the profile's session, HTML only → the price, null (couldn't check) or { offline: true }. `written`: the price was read from the text, in that place; `title`: the product's. */
  handleUi('price:check', async (e, url, written, title) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 2000) return null;
    const p = partitionFor(e.sender);
    if (!p || !/^persist:/.test(p)) return null; // never from private windows
    const ses = session.fromPartition(p);
    const read = async () => {
      const res = await ses.fetch(process.env.KONA_PRICE_URL ? process.env.KONA_PRICE_URL + encodeURIComponent(url) : url, {
        signal: AbortSignal.timeout(15000), headers: { Accept: 'text/html,application/xhtml+xml' },
      });
      if (!res.ok || !/html/i.test(res.headers.get('content-type') || 'text/html')) return null;
      const html = textOf(await res.arrayBuffer(), res.headers.get('content-type'));
      if (!Array.isArray(written)) { const page = piecesFromHtml(html); return isList(page) ? null : parsePrice(page); }
      // the UI has a DOM to parse it with (no scripts, nothing loads), out of its own code's reach
      const args = [html.slice(0, 5_000_000), written, url, String(title || '')].map((v) => JSON.stringify(v));
      return parseWritten(await e.sender.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${PAGE}\n__konaWrittenPrice(new DOMParser().parseFromString(${args[0]}, 'text/html'), ${args[1]}, ${args[2]}, ${args[3]})` }]));
    };
    const got = await read().catch(() => undefined);
    // no answer, or one that a Wi-Fi's sign-in page may have given in place of an http: store
    const doubt = got === undefined || (!got && /^http:/i.test(url));
    if (doubt && !(await online(ses))) return { offline: true };
    return (got === undefined ? await read().catch(() => null) : got) || null; // the internet may have come back between the two: the store is asked once more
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

module.exports = { registerPriceWatch, parsePrice, parseWritten, parseOpen, piecesFromHtml, toNumber };
