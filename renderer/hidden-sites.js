'use strict';
// Hidden sites: left out of search results, subdomains included, from the right-click menu of a result or from
// Settings › General. The list is the profile's (settings.hiddenSites); what a private window hides is kept here
// until it closes. What hides them in the page: main/features/hidden-sites.js + preload/page-results.js.

let privateHiddenSites = []; // of this private window
const hiddenSites = () => [...new Set([...(settings.hiddenSites || []), ...privateHiddenSites])].sort();

/** → whether it was saved (saveSettings tells when it wasn't). */
function setHiddenSites(profile, own) {
  const before = settings.hiddenSites;
  if (profile !== before) { settings.hiddenSites = profile; if (!saveSettings()) { settings.hiddenSites = before; return false; } }
  if (own !== privateHiddenSites) { privateHiddenSites = own; api?.setPrivateHiddenSites(library.partition(), own); }
  settingsPage.refresh();
  return true;
}
function addHiddenSite(site) {
  if (hiddenSites().includes(site)) return true;
  if (library.isPrivate()) return setHiddenSites(settings.hiddenSites, [...privateHiddenSites, site]);
  return setHiddenSites([...(settings.hiddenSites || []), site], privateHiddenSites);
}
/** The site shows in the results again. */
function showSite(site) {
  const without = (list) => (list?.includes(site) ? list.filter((s) => s !== site) : list);
  if (!setHiddenSites(without(settings.hiddenSites), without(privateHiddenSites))) return;
  queueMicrotask(() => toast(tl('{site} shows in your search results again', { site }))); // after the click on "Undo", which closes its notice
}
/** From the menu of a result. */
function hideSite(site) {
  if (!addHiddenSite(site)) return;
  sfx.play('close');
  toast(tl('{site} is hidden from your search results', { site }), { label: tl('Undo'), run: () => { showSite(site); sfx.play('select'); } });
}

/** Settings › General, next to the search options: the field to add a site and the list. */
function hiddenSitesRows() {
  const list = hiddenSites().map((s) => `<div class="st-keep-row"><span class="st-keep-host">${escapeHtml(s)}</span><button class="sb-act" data-do="hidden-remove" data-site="${escapeHtml(s)}" title="${tl('Remove')}" aria-label="${tl('Remove')} ${escapeHtml(s)}">${icon('x')}</button></div>`).join('');
  return stRow(tl('Sites hidden from search results'), tl('They don’t show up when you search on Google, and you can still open them. Right-click a result to hide its site.'),
    `<div class="st-keep"><input class="pf-input st-keep-input" id="hidden-site" placeholder="${tl('Site, e.g. pinterest.com')}" spellcheck="false" aria-label="${tl('Site to hide from search results')}" /><button class="btn-secondary" data-do="hidden-add">${tl('Add')}</button></div>`)
    + `<div class="st-keep-list" id="hidden-list">${list || `<p class="st-empty">${tl('No sites yet.')}</p>`}</div>`;
}
async function submitHiddenSite() {
  const site = await api?.siteFromText($('#hidden-site').value);
  if (site) {
    const typed = $('#hidden-site').value;
    $('#hidden-site').value = ''; // before the list repaints, which keeps what is in the field
    if (addHiddenSite(site)) toast(tl('{site} is hidden from your search results', { site }));
    else $('#hidden-site').value = typed;
  } else toast(tl('Type a site’s address, like pinterest.com'));
  requestAnimationFrame(() => $('#hidden-site')?.focus());
}
