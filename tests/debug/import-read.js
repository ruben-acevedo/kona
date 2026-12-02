// G2: what import finds in the browsers on this machine (read-only; changes nothing).
const { app } = require('electron');
const { sources, read } = require('../../main/data/importer.js');
console.log('R start');
app.whenReady().then(() => {
  console.log('R ready');
  const list = sources();
  console.log('R sources:', JSON.stringify(list.map(({ id, browser, profile }) => ({ id, browser, profile }))));
  for (const s of list) {
    const t0 = Date.now();
    const r = read(s.id);
    const folders = (l) => l.filter((b) => b.folder).map((b) => `${b.title}(${b.children.length})`);
    console.log('R', s.id, `· ${Date.now() - t0} ms`);
    console.log('R   bookmarks:', r.bookmarkCount, '· top level:', r.bookmarks.length, '· folders:', folders(r.bookmarks).join(', '));
    console.log('R   history:', r.history.visits.length, 'sites ·', r.history.searches.length, 'searches · most recent:', new Date(r.history.visits[0]?.t || 0).toISOString());
    console.log('R   extensions:', r.extensions.map((e) => `${e.name}${e.enabled ? '' : ' (disabled)'}${e.icon ? '' : ' [no icon]'}`).join(' | '));
    // addresses: only how many and which fields came back (without showing the data)
    console.log('R   addresses:', r.addresses.length, r.addresses.length ? `· fields: ${Object.keys(r.addresses[0]).filter((k) => r.addresses[0][k]).join(', ')}` : '');
    if (r.errors.length) console.log('R   errors:', r.errors.join('; '));
  }
  app.exit(0);
});
