'use strict';
// Price drop alerts (D12): on a product page, a tag shows up in the address bar;
// its "Notify me when the price drops", or "Track price" in the page's right-click menu, keeps the product
// in settings.priceWatch. The primary window checks the tracked pages every few hours
// (main/features/price-watch.js reads the price) and tells when one gets cheaper: a Windows notification
// and a toast. Visiting the page also updates its price. When a check fails, the lists tell since when.

const PRICE_MAX = 50; // tracked products
const PRICE_EVERY = 6 * 3600e3; // each product is checked at most every 6 h
const PRICE_REDRAW = 1000; // a store that changes page without loading has this long to replace the last product's data,
const PRICE_DOUBT = 3000; // and up to this long while the data is still the last product's
const priceWc = (t) => { try { return t?.wv?.getWebContentsId() ?? -1; } catch { return -1; } };
const priceKey = (url) => { try { const u = new URL(url); u.hash = ''; for (const k of [...u.searchParams.keys()]) if (/^(utm_|(fbclid|gclid|ref(_|_src|_url|errer|rid)?|tag|psc|th)$)/i.test(k)) u.searchParams.delete(k); return u.href; } catch { return url; } };
const watchList = () => (Array.isArray(settings.priceWatch) ? settings.priceWatch : []);
const watched = (url) => watchList().find((w) => w.url === priceKey(url));
function fmtPrice(n, currency) {
  try { return currency ? new Intl.NumberFormat(i18n.locale, { style: 'currency', currency }).format(n) : new Intl.NumberFormat(i18n.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n); } catch { return String(n); }
}

/** After a page loads: is it a product with a price? (only the active tab's tag shows) */
async function detectPrice(t) {
  if (!t.wv || !/^https?:/i.test(t.url) || library.isPrivate() || settings.priceAlerts === false) { forgetPrice(t); return; }
  const url = t.url, moved = t.movedAt || 0, gone = () => t.url !== url || !t.wv || (t.movedAt || 0) !== moved;
  let got, wait = moved + PRICE_REDRAW - Date.now();
  do {
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (gone()) return;
    got = await api?.price?.detect(priceWc(t)).catch?.(() => null);
    if (gone()) return;
    wait = PRICE_REDRAW;
  } while (got?.kept && Date.now() < moved + PRICE_DOUBT);
  // data that came from another page is not this one's; from this same page, it's another size or color
  t.product = got && Number.isFinite(got.price) && !got.other && pageIs(t, url) ? got : null;
  paintPriceBtn(t);
  // a visit to a tracked product updates its price (and tells, if it dropped); without loading, only if the data names it
  const w = t.product && watched(url);
  const seen = w?.written && !got.written ? got.text : got; // read the way it's tracked
  // a written one may still change while the page loads, and under another title the address may lead to another product now
  const sure = !moved && !seen?.written ? true : seen?.title === w?.title || (!moved && !seen?.title);
  if (w && seen && !seen.kept && sure && !(seen.written && t.loading) && sameReading(w, seen)) {
    if (seen.written) w.written = seen.written; // where it is now, for the next checks
    priceSeen(w, seen.price, false);
  }
}
/** Is it the tracked price, read the same way? The published price, the written one or another currency would look like a drop. */
function sameReading(w, got) { return !!w.written === !!got.written && (!w.currency || !got.currency || w.currency === got.currency); }
/** Is the page on screen the one of the tab's address? Not when the address turned into a download or was stopped. */
function pageIs(t, url) { try { return priceKey(t.wv.getURL()) === priceKey(url); } catch { return false; } }
/** The tab went to another page: the price read is no longer its own. `within`: without loading, so the last product's data may linger. */
function forgetPrice(t, within = false) {
  t.movedAt = within ? Date.now() : 0;
  t.product = null;
  paintPriceBtn(t);
}
function paintPriceBtn(t) {
  const el = typeof tabEl === 'function' && tabEl(t);
  const b = el && $('.pricebtn', el);
  if (!b) return;
  b.hidden = !t.product;
  if (!t.product) return;
  const on = !!watched(t.url);
  b.classList.toggle('on', on);
  b.title = on ? tl('Tracking the price · {price}', { price: fmtPrice(t.product.price, t.product.currency) }) : tl('Track this price · {price}', { price: fmtPrice(t.product.price, t.product.currency) });
}

function togglePriceWatch(t) {
  if (!t.product) return;
  const key = priceKey(t.url);
  const w = watched(t.url);
  if (w) {
    settings.priceWatch = watchList().filter((x) => x !== w);
    toast(tl('Stopped tracking the price'));
  } else {
    const now = Date.now();
    settings.priceWatch = [...watchList(), { url: key, title: (t.product.title || t.title || hostOf(t.url)).slice(0, 200), currency: t.product.currency || '', start: t.product.price, price: t.product.price, low: t.product.price, since: now, checked: now, ...(t.product.written && { written: t.product.written }) }].slice(-PRICE_MAX);
    toast(tl('You’ll be notified when the price drops'));
    if (t.product.written) checkWritten(watched(t.url));
  }
  saveSettings();
  tabs.forEach(paintPriceBtn); // the same product may be open in another tab
  priceListsChanged();
  sfx.play('select');
}
/** The lists that show tracked products: the sidebar (and its count) and Settings. */
function priceListsChanged() {
  if (typeof renderSidebar === 'function') renderSidebar();
  repaintPriceRows();
}
/** Settings' list alone: repainting the whole page would erase what is being typed in its fields. Nothing to do until Settings is built. */
function repaintPriceRows() {
  const box = $('#st-prices');
  if (!box) return;
  const at = $$('button', box).indexOf(document.activeElement), { do: act, url } = document.activeElement.dataset;
  box.outerHTML = priceSettingsRows();
  if (at < 0) return;
  const now = $$('#st-prices button');
  (now.find((b) => b.dataset.do === act && b.dataset.url === url) || now[at] || now.at(-1) || $('#st-main [data-toggle="priceAlerts"]'))?.focus({ preventScroll: true });
}
/** Stops tracking a product (from the sidebar). */
function unwatchPrice(url) {
  settings.priceWatch = watchList().filter((w) => w.url !== url);
  saveSettings();
  tabs.filter((t) => priceKey(t.url) === url).forEach(paintPriceBtn);
  priceListsChanged();
  toast(tl('Stopped tracking the price'));
  sfx.play('close');
}
/** "Track price" in the page's right-click menu, with the price read when the page loaded (context-menu.js). */
function priceMenuItems(t) {
  if (!t.product || settings.priceAlerts === false) return [];
  const url = priceKey(t.url);
  return [{ label: tl('Track price · {price}', { price: fmtPrice(t.product.price, t.product.currency) }), checked: !!watched(t.url),
    run: () => { if (priceKey(t.url) === url) togglePriceWatch(t); } }]; // not another page's price, if it changed under the open menu
}
function priceMenu(t, anchor) {
  if (!t.product) return;
  const r = anchor.getBoundingClientRect();
  const w = watched(t.url);
  showMenu([
    { label: `${fmtPrice(t.product.price, t.product.currency)} · ${hostOf(t.url)}`, disabled: true },
    ...(w && w.start !== t.product.price ? [{ label: tl('When you started tracking: {price}', { price: fmtPrice(w.start, w.currency) }), disabled: true }] : []),
    '-',
    { label: tl('Notify me when the price drops'), checked: !!w, run: () => togglePriceWatch(t) },
    { label: tl('Tracked prices…'), run: () => openSidebarView('prices') },
  ], r.left, r.bottom + 6);
}

/** A new price for a tracked product: a drop below the last known price is told once. */
function priceSeen(w, price, background) {
  if (!Number.isFinite(price) || price <= 0) return;
  const before = w.price;
  w.price = price;
  w.checked = Date.now();
  delete w.goodAt; delete w.failed;
  w.low = Math.min(w.low ?? price, price);
  saveSettings();
  priceListsChanged();
  if (price < before - 0.004) {
    const body = `${w.title}: ${fmtPrice(before, w.currency)} → ${fmtPrice(price, w.currency)}`;
    toast(tl('Price dropped · {body}', { body }));
    if (background) api?.price?.notify({ title: tl('Price dropped'), body, url: w.url });
    sfx.play('open');
  }
}

/** A check that read no price: the product keeps its last one, and the date it was read (`goodAt`). Offline, the store has no part in it. */
function priceMissed(w, offline) {
  w.goodAt ??= w.checked || w.since;
  w.checked = Date.now(); // next round
  const first = !offline && !w.failed;
  if (first) w.failed = true;
  saveSettings();
  if (!first) return;
  priceListsChanged();
  sayMissed(w);
}
/** For screen readers, when the warning shows up in a list on screen. */
function sayMissed(w) {
  if ((sidebarOpen() && sb.view === 'prices') || active()?.url === SETTINGS) priceSay.textContent = `${w.title}: ${priceWarning(w)}`;
}
/** Another window saved the settings: what its checks found shows here too. `before`: the list until then. */
function pricesSynced(before) {
  const shown = (list) => JSON.stringify(list, (k, v) => (k === 'checked' ? undefined : v)); // the time of the last try isn't
  if (shown(before) !== shown(watchList())) repaintPriceRows(); // the sidebar repaints on its own
  watchList().filter((w) => w.failed && !before.find((x) => x.url === w.url)?.failed).forEach(sayMissed);
}
/** "Couldn't check since…", for a product whose last check failed; '' for the others. */
function priceWarning(w) {
  return w.failed ? tl('Couldn’t check since {date}', { date: new Date(w.goodAt).toLocaleDateString(i18n.locale, { dateStyle: 'medium' }) }) : '';
}
const priceSay = document.createElement('div');
priceSay.id = 'price-say'; priceSay.className = 'sr-only'; priceSay.setAttribute('aria-live', 'polite');
document.body.append(priceSay);

/**
 * The background check of a written price → what it read, or null. The page as it comes may show another price than the open one
 * (of another size, until its scripts run): it counts only once the two have agreed (`agreed`).
 */
async function checkWritten(w) {
  const got = await api?.price?.check(w.url, w.written, w.title).catch?.(() => null);
  if (got?.offline) return got;
  w = watched(w.url) || w; // saving in another window replaces the list
  if (!got || !Number.isFinite(got.price) || !sameReading(w, got) || (got.title && got.title !== w.title)) return null; // another title: the address may lead to another product now
  if (got.price === w.price && !w.agreed) { w.agreed = true; saveSettings(); }
  return w.agreed ? got : null;
}

/** Background checks: only the primary window (one per profile), one product at a time. */
let priceChecking = false;
async function checkPrices() {
  if (priceChecking || !library.primary || library.isPrivate() || settings.priceAlerts === false) return;
  priceChecking = true;
  try {
    for (const { url } of [...watchList()]) {
      let w = watched(url);
      if (!w || Date.now() - (w.checked || 0) < PRICE_EVERY) continue;
      const last = w.checked;
      const got = w.written ? await checkWritten(w) : await api?.price?.check(w.url).catch?.(() => null);
      w = watched(url); // saving in another window replaces the list
      if (!w || w.checked !== last) { /* removed, or read by a visit, meanwhile */ }
      else if (got && Number.isFinite(got.price) && sameReading(w, got)) priceSeen(w, got.price, true);
      else priceMissed(w, got?.offline);
      await new Promise((r) => setTimeout(r, 4000));
    }
  } finally { priceChecking = false; }
}
setTimeout(checkPrices, 2 * 60e3);
setInterval(checkPrices, 30 * 60e3);
api?.on('price:open', (url) => { if (typeof url === 'string' && /^https?:/.test(url)) { const t = makeTab(url, {}); activate(t.id); sfx.play('tabOpen'); } });

/** Settings › General: the tracked products, each with its price and a way out. */
function priceSettingsRows() {
  const list = watchList();
  const rows = list.length
    ? list.map((w) => `<div class="st-keep-row st-price-row"><span class="st-keep-host"><b>${escapeHtml(w.title)}</b><small>${escapeHtml(hostOf(w.url))} · ${escapeHtml(fmtPrice(w.price, w.currency))}${w.price < w.start ? ` <em>↓ ${escapeHtml(fmtPrice(w.start, w.currency))}</em>` : ''}</small>${w.failed ? `<small>${escapeHtml(priceWarning(w))}</small>` : ''}</span>
        <button class="sb-act" data-do="price-open" data-url="${escapeHtml(w.url)}" title="${tl('Open')}">${icon('external')}</button>
        <button class="sb-act" data-do="price-remove" data-url="${escapeHtml(w.url)}" title="${tl('Remove')}" aria-label="${tl('Remove')} ${escapeHtml(w.title)}">${icon('x')}</button></div>`).join('')
    : `<p class="st-empty">${tl('No products yet. On a product page, right-click and choose Track price, or click the tag in the address bar.')}</p>`;
  return `<div class="st-keep-list" id="st-prices">${rows}</div>`;
}
