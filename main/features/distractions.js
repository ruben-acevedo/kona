'use strict';
// Hide distracting items (D10 / Z7, like Safari's): the picker lives in the page (preload/distractions-page.js,
// isolated world 1995, injected only when asked); here are the calls into it and the CSS that keeps the
// items hidden on later visits. The list per site is kept by the UI (renderer/distractions-ui.js), in the profile.
const { webContents } = require('electron');
const fs = require('fs');
const { handleUi } = require('../ipc');

const WORLD = 1995; // notes 1996, Live Text 1997, translation 1998, reader mode 1999
const PAGE = fs.readFileSync(require('../paths').preload('distractions-page.js'), 'utf8');
const MAX = 60; // selectors per site

async function page(wc, code) {
  const ready = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: 'typeof window.__konaHide === "object"' }]);
  if (!ready) await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${PAGE}\n;0` }]);
  return wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }], true);
}

/** Only plain selectors: nothing that could close the rule and add others (or load anything). */
const safeSelector = (s) => typeof s === 'string' && s.length > 0 && s.length <= 300 && !/[{}<;@]|\/\*|url\(|\\[0-9a-f]{1,6}\s?[{};]/i.test(s);
const cleanList = (list) => [...new Set((Array.isArray(list) ? list : []).filter(safeSelector))].slice(0, MAX);
/** The style that keeps them hidden. */
const cssFor = (list) => list.map((s) => `${s} { display: none !important; }`).join('\n');

const inserted = new Map(); // webContents.id → key of the inserted style
const picking = new Set(); // webContents.id of the pages in picking mode

function registerDistractions() {
  const tab = (id) => { const wc = webContents.fromId(Number(id)); return wc && !wc.isDestroyed() && wc.getType() === 'webview' ? wc : null; };
  const tell = (wc, channel, data) => wc.hostWebContents?.send(channel, { id: wc.id, ...data });
  const end = (wc) => { picking.delete(wc.id); page(wc, '__konaHide.stop()').catch(() => {}); };

  handleUi('hide:start', async (_e, id) => {
    const wc = tab(id);
    if (!wc || !/^https?:/i.test(wc.getURL())) return false;
    try { await page(wc, '__konaHide.start()'); } catch { return false; }
    if (picking.has(wc.id)) return true;
    picking.add(wc.id);
    // each click on the page may have hidden something: the UI keeps it for the site
    const onMouse = async (_ev, m) => {
      if (!picking.has(wc.id) || m.type !== 'mouseUp' || m.button !== 'left') return;
      await new Promise((r) => setTimeout(r, 30));
      const got = cleanList(await page(wc, '__konaHide.take()').catch(() => []));
      if (got.length) tell(wc, 'hide:picked', { selectors: got });
    };
    // Esc ends; Ctrl+Z brings back the last one
    const onKey = async (ev, input) => {
      if (!picking.has(wc.id) || input.type !== 'keyDown') return;
      if (input.key === 'Escape') { ev.preventDefault(); end(wc); tell(wc, 'hide:done', {}); }
      else if ((input.control || input.meta) && input.key.toLowerCase() === 'z') {
        ev.preventDefault();
        const sel = await page(wc, '__konaHide.back()').catch(() => null);
        if (safeSelector(sel)) tell(wc, 'hide:undo', { selector: sel });
      }
    };
    const stopWatching = () => {
      picking.delete(wc.id);
      wc.off('before-mouse-event', onMouse); wc.off('before-input-event', onKey); wc.off('did-start-navigation', onNav);
    };
    // another page: picking ends there (the layer went with the old page)
    const onNav = (ev) => { if (ev.isMainFrame && !ev.isSameDocument) { stopWatching(); tell(wc, 'hide:done', {}); } };
    wc.on('before-mouse-event', onMouse);
    wc.on('before-input-event', onKey);
    wc.on('did-start-navigation', onNav);
    const check = setInterval(() => { if (wc.isDestroyed() || !picking.has(wc.id)) { clearInterval(check); if (!wc.isDestroyed()) stopWatching(); } }, 500);
    return true;
  });
  handleUi('hide:undo', async (_e, id) => {
    const wc = tab(id);
    if (!wc || !picking.has(wc.id)) return null;
    const sel = await page(wc, '__konaHide.back()').catch(() => null);
    return safeSelector(sel) ? sel : null;
  });
  handleUi('hide:stop', async (_e, id) => {
    const wc = tab(id);
    if (!wc) return false;
    end(wc);
    return true;
  });
  /** Applies the site's list (empty list: removes the style; the page needs a reload to show what the snap hid). */
  handleUi('hide:apply', async (_e, id, list) => {
    const wc = tab(id);
    if (!wc) return 0;
    const clean = cleanList(list);
    const old = inserted.get(wc.id);
    if (old) { inserted.delete(wc.id); await wc.removeInsertedCSS(old).catch(() => {}); }
    if (!clean.length) return 0;
    try { inserted.set(wc.id, await wc.insertCSS(cssFor(clean), { cssOrigin: 'user' })); } catch { return 0; }
    if (!inserted.has(`w${wc.id}`)) { inserted.set(`w${wc.id}`, true); wc.once('destroyed', () => { inserted.delete(wc.id); inserted.delete(`w${wc.id}`); }); }
    // a new page doesn't keep the style of the old one
    return clean.length;
  });
}

module.exports = { registerDistractions, safeSelector, cleanList, cssFor };
