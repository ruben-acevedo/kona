'use strict';
// Page tools, like Chrome: find in page (Ctrl+F), per-site zoom (Ctrl+ / Ctrl− /
// Ctrl+0 / Ctrl+mouse wheel; shows in the address bar when it isn't the default) and reopening the
// last closed tab (Ctrl+Shift+T).

/* ───────────── Find in page ───────────── */
const findBar = {
  el: $('#find-bar'),
  input: $('#fb-input'),
  tab: null,
  open() {
    const t = active();
    if (!t?.wv) { toast(tl('Open a page to search in it')); return; }
    if (this.tab && this.tab !== t) this.close(false);
    this.tab = t;
    this.el.classList.add('show');
    this.input.focus();
    this.input.select();
    if (this.input.value) this.search(false);
    sfx.play('open');
  },
  isOpen() { return this.el.classList.contains('show'); },
  close(refocus = true) {
    if (!this.isOpen()) return false;
    this.el.classList.remove('show');
    try { this.tab?.wv?.stopFindInPage('keepSelection'); } catch { /* tab already closed */ }
    if (refocus) this.tab?.wv?.focus();
    this.tab = null;
    this.setCount(null);
    sfx.play('close');
    return true;
  },
  search(next, forward = true) {
    const t = this.tab;
    const q = this.input.value;
    if (!t?.wv) return;
    if (!q) { t.wv.stopFindInPage('clearSelection'); this.setCount(null); return; }
    t.wv.findInPage(q, { forward, findNext: next });
  },
  setCount(r) {
    const c = $('#fb-count');
    this.el.classList.toggle('none', !!r && r.matches === 0);
    c.textContent = !r ? '' : r.matches ? tl('{i} of {n}', { i: r.activeMatchOrdinal, n: r.matches }) : tl('No results');
  },
  /** Called when a tab's webview is created. */
  watch(t, wv) {
    wv.addEventListener('found-in-page', (e) => { if (this.tab === t && this.isOpen()) this.setCount(e.result); });
    wv.addEventListener('did-navigate', () => { if (this.tab === t) this.close(false); });
  },
};
findBar.input.addEventListener('input', () => findBar.search(false));
findBar.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === 'F3') { e.preventDefault(); findBar.search(true, !e.shiftKey); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); findBar.close(); }
});
$('#fb-prev').addEventListener('click', () => findBar.search(true, false));
$('#fb-next').addEventListener('click', () => findBar.search(true, true));
$('#fb-close').addEventListener('click', () => findBar.close());
hydrateIcons(findBar.el);

/* ───────────── Zoom por site ───────────── */
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const zoomHost = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname : null; } catch { return null; } };
function zoomFor(url) {
  const h = zoomHost(url);
  return (h && siteChoice('zoom', h, settings.siteZoom?.[h])) || settings.zoom || 1;
}
/** Applies the site's saved zoom (or the default) to the tab's webview. */
function applyZoom(t) {
  try { t.wv?.setZoomFactor(zoomFor(t.url)); } catch { /* webview not ready yet */ }
}
function setSiteZoom(t, factor) {
  const h = zoomHost(t.url);
  if (!h || !t.wv) return;
  factor = Math.min(5, Math.max(0.25, Math.round(factor * 100) / 100));
  if (!keepPrivateChoice('zoom', h, factor)) {
    settings.siteZoom ||= {};
    if (Math.abs(factor - (settings.zoom || 1)) < 0.001) delete settings.siteZoom[h];
    else settings.siteZoom[h] = factor;
    saveSettings();
  }
  for (const o of tabs) if (zoomHost(o.url) === h) applyZoom(o); // every tab of the same site, as in Chrome
  render();
  toast(tl('Zoom {n}%', { n: Math.round(factor * 100) }));
}
function zoomStep(dir) {
  const t = active();
  if (!zoomHost(t?.url) || !t.wv) return;
  const cur = zoomFor(t.url);
  const next = dir > 0 ? ZOOM_STEPS.find((z) => z > cur + 0.001) : [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.001);
  if (next) setSiteZoom(t, next);
}
const zoomReset = () => { const t = active(); if (t) setSiteZoom(t, settings.zoom || 1); };

/* ───────────── Reopen closed tab ───────────── */
const closedTabs = [];
function rememberClosed(t, index) {
  if (library.isPrivate() || isInternal(t.url) || !t.url) return;
  closedTabs.push({ url: t.url, title: t.title, index });
  if (closedTabs.length > 25) closedTabs.shift();
}
function reopenClosedTab() {
  const c = closedTabs.pop();
  if (!c) { toast(tl('No recently closed tabs')); return; }
  const t = makeTab(c.url, { title: c.title, index: Math.min(c.index, tabs.length) });
  sfx.play('tabOpen');
  activate(t.id);
}
/** Reopens one entry of the list (the menu of the "+" button). */
function reopenClosedAt(i) {
  const [c] = closedTabs.splice(i, 1);
  if (!c) return;
  const t = makeTab(c.url, { title: c.title, index: Math.min(c.index, tabs.length) });
  sfx.play('tabOpen');
  activate(t.id);
}
/** Menu of the recently closed tabs, newest first (holding or right-clicking the "+"). */
function closedTabsMenu(x, y) {
  const items = closedTabs.map((c, i) => ({ label: c.title || hostOf(c.url) || c.url, run: () => reopenClosedAt(i) })).reverse();
  showMenu(items.length
    ? [{ label: tl('Recently closed'), disabled: true }, ...items, '-', { label: tl('Reopen closed tab'), key: 'Ctrl+Shift+T', run: () => reopenClosedTab() }]
    : [{ label: tl('No recently closed tabs'), disabled: true }], x, y);
}
(() => {
  const btn = document.getElementById('btn-new');
  if (!btn) return;
  let timer = null, held = false;
  const at = () => { const r = btn.getBoundingClientRect(); return [r.left, r.bottom + 6]; };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    held = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      held = true; btn.classList.add('held'); closedTabsMenu(...at());
      // as on macOS: still holding, sliding to an item and releasing opens it
      document.addEventListener('pointerup', (u) => {
        const sel = '#ctx-menu .ctx-item:not(.disabled)';
        const item = u.target.closest?.(sel) || document.elementFromPoint(u.clientX, u.clientY)?.closest(sel);
        if (item) item.click();
      }, { once: true, capture: true });
    }, 450);
  });
  const cancel = () => { clearTimeout(timer); btn.classList.remove('held'); };
  btn.addEventListener('pointerup', cancel);
  btn.addEventListener('pointerleave', cancel);
  // a hold opened the menu: the click that comes with the release doesn't open a new tab too
  btn.addEventListener('click', (e) => { if (held) { held = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  btn.addEventListener('contextmenu', (e) => { e.preventDefault(); closedTabsMenu(...at()); });
})();
// switching groups, profiles or entering private mode: the list belongs to that set of tabs
library.onChange((what) => { if (what === 'sets' || what === 'profile') closedTabs.length = 0; });

/* ───────────── Sound on tabs ───────────── */
api?.on('tab:audio', ({ id, audible }) => {
  const t = tabs.find((x) => { try { return x.wv?.getWebContentsId() === id; } catch { return false; } });
  if (!t) return;
  t.audible = audible;
  render();
});
/** Mutes/unmutes the tab's sound (🔊 on the tab, tab menu). */
function toggleMute(t) {
  if (!t?.wv) return;
  t.muted = !t.muted;
  try { t.wv.setAudioMuted(t.muted); } catch { /* webview fechando */ }
  sfx.play('tick');
  render();
}

/* ───────────── Full screen (F11): the bar appears when the mouse goes to the top ───────────── */
const peekZone = document.createElement('div');
peekZone.id = 'peek-zone';
document.body.appendChild(peekZone);
let peekTimer = null;
const peek = (on) => {
  clearTimeout(peekTimer);
  if (on) document.body.classList.add('peek');
  else peekTimer = setTimeout(() => {
    // stays while the address is being edited or a menu is open
    if (document.activeElement?.closest?.('#toolbar') || ctx?.open) return;
    document.body.classList.remove('peek');
  }, 450);
};
peekZone.addEventListener('mouseenter', () => peek(true));
// the bar slides under the mouse (without "entering" it): leaving the top strip also hides it,
// unless the mouse is over the bar (then its mouseenter cancels the timer)
peekZone.addEventListener('mouseleave', () => peek(false));
document.addEventListener('mousemove', (e) => { if (document.body.classList.contains('peek') && e.target.closest?.('#toolbar')) peek(true); });
api?.on('page:mousedown', () => { if (document.body.classList.contains('peek')) { clearTimeout(peekTimer); document.body.classList.remove('peek'); } });
$('#toolbar').addEventListener('mouseenter', () => { if (document.body.classList.contains('win-fullscreen')) peek(true); });
$('#toolbar').addEventListener('mouseleave', () => peek(false));
$('#toolbar').addEventListener('focusin', () => { if (document.body.classList.contains('win-fullscreen')) peek(true); });
$('#toolbar').addEventListener('focusout', () => peek(false));

/* ───────────── Blocked pop-ups (like Chrome) ───────────── */
const popupHost = (o) => { try { return new URL(o).host; } catch { return o; } };
api?.on('popup:blocked', ({ id, url, origin, site }) => {
  const t = tabs.find((x) => { try { return x.wv?.getWebContentsId() === id; } catch { return false; } });
  if (!t) return;
  t.blockedPopups ||= [];
  t.blockedPopupsOrigin = origin;
  t.blockedPopupsSite = site;
  if (!t.blockedPopups.includes(url)) t.blockedPopups.push(url);
  if (t.blockedPopups.length === 1 && t === active()) toast(tl('Pop-up blocked'));
  render();
});
function popupMenu(t, x, y) {
  const list = t.blockedPopups || [];
  const host = popupHost(t.blockedPopupsOrigin || '');
  showMenu([
    { label: tl('Pop-ups blocked on {host}', { host }), disabled: true },
    '-',
    ...list.slice(-8).map((u) => ({ label: u.replace(/^https?:\/\//, '').slice(0, 60), run: () => { t.blockedPopups = t.blockedPopups.filter((x) => x !== u); newTab(u, false); } })),
    '-',
    { label: tl('Always allow pop-ups from {host}', { host: t.blockedPopupsSite || host }), run: () => {
      setSiteRule(t.blockedPopupsSite, 'popups', 'allow');
      t.blockedPopups = null; render();
      toast(tl('Pop-ups allowed on {host}', { host: t.blockedPopupsSite || host }));
    } },
    { label: tl('Site settings…'), run: () => toggleSitePop(t, $('.lock', tabEl(t)), true) },
  ], x, y);
}
