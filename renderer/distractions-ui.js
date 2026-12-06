'use strict';
// Hide distracting items (D10 / Z7): a bar while picking ("Click the items you want to hide · Done"),
// the list of hidden items per site (settings.hiddenItems: { host: [selector] }) and applying it on each visit.
// The picker itself is in the page (main/features/distractions.js + preload/distractions-page.js).

const HIDE_MAX = 60;
const hideHost = (t) => { try { const u = new URL(t?.url || ''); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch { return ''; } };
const hiddenFor = (t) => { const h = hideHost(t); return (h && settings.hiddenItems?.[h]) || []; };
const hideWc = (t) => { try { return t?.wv?.getWebContentsId() ?? -1; } catch { return -1; } };

const hiding = { tab: null, count: 0, bar: null };

/** On each page load: the site's hidden items stay hidden (before they paint, when possible). */
function applyHidden(t) {
  const list = hiddenFor(t);
  if (list.length) api?.hide?.apply(hideWc(t), list);
}

function hideBar() {
  if (hiding.bar) return hiding.bar;
  const bar = document.createElement('div');
  bar.id = 'hide-bar';
  bar.className = 'glass';
  bar.setAttribute('role', 'toolbar');
  bar.innerHTML = `<span class="hb-ic">${icon('eyeOff')}</span><span class="hb-text"></span>
    <button class="hb-undo" type="button">${tl('Undo')}</button><button class="hb-done" type="button">${tl('Done')}</button>`;
  bar.querySelector('.hb-done').addEventListener('click', () => stopHiding());
  bar.querySelector('.hb-undo').addEventListener('click', async () => {
    const t = hiding.tab;
    if (!t) return;
    const sel = await api?.hide?.undo(hideWc(t));
    if (sel) unhideOne(t, sel);
  });
  document.body.appendChild(bar);
  hiding.bar = bar;
  return bar;
}
function paintHideBar() {
  const bar = hideBar();
  bar.querySelector('.hb-text').textContent = hiding.count
    ? tln(hiding.count, '{n} item hidden · click more, or Esc to finish', '{n} items hidden · click more, or Esc to finish')
    : tl('Click the items you want to hide on this page');
  bar.querySelector('.hb-undo').hidden = !hiding.count;
}

async function startHiding(t = active()) {
  if (!t?.wv || !hideHost(t)) { toast(tl('Only web pages')); return; }
  if (hiding.tab) await stopHiding(false);
  const ok = await api?.hide?.start(hideWc(t));
  if (!ok) { toast(tl('This page can’t be changed')); return; }
  hiding.tab = t;
  hiding.count = 0;
  paintHideBar();
  requestAnimationFrame(() => hiding.bar?.classList.add('show'));
  document.body.classList.add('hiding-items');
  t.wv.focus();
  sfx.play('open');
}
async function stopHiding(sound = true) {
  const t = hiding.tab;
  if (!t) return;
  hiding.tab = null;
  document.body.classList.remove('hiding-items');
  hiding.bar?.classList.remove('show');
  await api?.hide?.stop(hideWc(t));
  if (sound) sfx.play('close');
  if (hiding.count) toast(tl('Hidden on {host}. They stay hidden on your next visits.', { host: hideHost(t) }));
}
/** "Show hidden items": the site's list is forgotten and the page reloads to show them again. */
function showHiddenItems(t = active()) {
  const h = hideHost(t);
  if (!h || !settings.hiddenItems?.[h]) return;
  delete settings.hiddenItems[h];
  saveSettings();
  api?.hide?.apply(hideWc(t), []);
  t.wv?.reload();
  sfx.play('select');
}
/** Page menu items: hide, and show again when the site has some hidden. */
function hideMenuItems(t) {
  if (!hideHost(t) || !t.wv) return [];
  const n = hiddenFor(t).length;
  return [
    { label: tl('Hide distracting items…'), run: () => startHiding(t) },
    ...(n ? [{ label: tl('Show hidden items ({n})', { n }), run: () => showHiddenItems(t) }] : []),
  ];
}

api?.on('hide:picked', ({ id, selectors }) => {
  const t = tabs.find((x) => hideWc(x) === id);
  if (!t || !Array.isArray(selectors)) return;
  const h = hideHost(t);
  // private windows: hidden on this page only (the list would tell which sites were visited)
  if (!library.isPrivate()) {
    settings.hiddenItems = settings.hiddenItems || {};
    settings.hiddenItems[h] = [...new Set([...(settings.hiddenItems[h] || []), ...selectors.filter((s) => typeof s === 'string')])].slice(-HIDE_MAX);
    saveSettings();
  }
  hiding.count += selectors.length;
  if (hiding.tab === t) paintHideBar();
  sfx.play('close'); // the snap
});
/** One item back (Ctrl+Z on the page, or Undo on the bar). */
function unhideOne(t, selector) {
  const h = hideHost(t);
  if (settings.hiddenItems?.[h]) {
    settings.hiddenItems[h] = settings.hiddenItems[h].filter((s) => s !== selector);
    if (!settings.hiddenItems[h].length) delete settings.hiddenItems[h];
    saveSettings();
  }
  api?.hide?.apply(hideWc(t), hiddenFor(t));
  hiding.count = Math.max(0, hiding.count - 1);
  if (hiding.tab === t) paintHideBar();
  sfx.play('tick');
}
api?.on('hide:undo', ({ id, selector }) => { const t = tabs.find((x) => hideWc(x) === id); if (t) unhideOne(t, selector); });
api?.on('hide:done', ({ id }) => { if (hiding.tab && hideWc(hiding.tab) === id) stopHiding(); });
