// Highlights and notes on pages (like Safari's): the passages a person marked are painted again each time the
// page opens. The list itself lives in the profile, in Kona's UI (renderer/notes-ui.js); here are only the
// calls into the page (preload/notes-page.js, in an isolated world) and the highlight colors.
const { webContents } = require('electron');
const fs = require('fs');
const { handleUi } = require('../ipc');

const WORLD = 1996; // isolated world for notes (Live Text uses 1997, translation 1998, reader mode 1999)
const PAGE = fs.readFileSync(require('../paths').preload('notes-page.js'), 'utf8');
const COLORS = { yellow: '255, 214, 10', green: '48, 209, 88', blue: '100, 180, 255', pink: '255, 110, 170', purple: '191, 130, 255' };
const CSS = Object.entries(COLORS).map(([name, rgb]) => `::highlight(kona-note-${name}) { background-color: rgba(${rgb}, .42); }`).join('\n')
  + '\n::highlight(kona-note-written) { text-decoration: underline dotted; text-underline-offset: 3px; }'; // has something written

const styled = new Map(); // tab → the inserted style's key

async function page(wc, code) {
  const ready = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: 'typeof window.__konaNotes === "object"' }]);
  if (!ready) await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${PAGE}\n;0` }]);
  return wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }], true);
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
/** What the page needs of each note, and nothing else. */
const forPage = (items) => (Array.isArray(items) ? items : []).slice(0, 500)
  .filter((n) => n && typeof n.id === 'string' && typeof n.text === 'string' && n.text)
  .map((n) => ({ id: str(n.id, 40), text: str(n.text, 5000), before: str(n.before, 64), after: str(n.after, 64), color: COLORS[n.color] ? n.color : 'yellow', note: !!n.note }));

const scaled = (r, zoom) => (r && [r.x, r.y, r.w, r.h].every(Number.isFinite) ? { x: r.x * zoom, y: r.y * zoom, w: r.w * zoom, h: r.h * zoom } : null);

/**
 * After each click on a page, the UI is told what it was: text left selected (the floating bar goes over it),
 * a highlight (its card opens) or neither (both close). Scrolling closes them too.
 */
const undoable = new WeakSet(); // pages where a highlight was just made
function watchNotes(contents) {
  let timer = null, open = false;
  // Ctrl+Z right after highlighting takes the highlight back; once the person types, it's the page's own undo again
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !undoable.has(contents)) return;
    if ((input.control || input.meta) && !input.shift && !input.alt && input.key.toLowerCase() === 'z') {
      event.preventDefault();
      contents.hostWebContents?.send('shortcut', { key: 'z' });
    } else if (!input.control && !input.meta && (input.key.length === 1 || ['Backspace', 'Delete', 'Enter'].includes(input.key))) undoable.delete(contents);
  });
  contents.on('did-navigate', () => undoable.delete(contents));
  const tell = (msg) => { open = !!(msg.sel || msg.hit); contents.hostWebContents?.send('notes:page', { id: contents.id, ...msg }); };
  contents.on('before-mouse-event', (_e, m) => {
    if (m.type === 'mouseWheel') { if (open) tell({}); return; }
    if (m.type !== 'mouseUp' || m.button !== 'left' || !/^https?:/i.test(contents.getURL())) return;
    clearTimeout(timer);
    timer = setTimeout(async () => { // the selection settles just after the button goes up
      if (contents.isDestroyed()) return;
      const got = await page(contents, '__konaNotes.pick()').catch(() => null);
      tell({ sel: scaled(got?.sel, contents.getZoomFactor() || 1), hit: typeof got?.hit === 'string' ? got.hit : null, on: typeof got?.on === 'string' ? got.on : null });
    }, 60);
  });
  contents.once('destroyed', () => clearTimeout(timer));
}

function registerNotes() {
  const tab = (id) => { const wc = webContents.fromId(Number(id)); return wc && !wc.isDestroyed() && wc.getType() === 'webview' ? wc : null; };
  const safe = (fn, fallback) => async (_e, id, ...args) => { const wc = tab(id); if (!wc) return fallback; try { return await fn(wc, ...args); } catch { return fallback; } };
  handleUi('notes:capture', safe(async (wc) => { const got = await page(wc, '__konaNotes.capture()'); if (got) undoable.add(wc); return got; }, null));
  handleUi('notes:paint', safe(async (wc, items) => {
    const list = forPage(items);
    const old = styled.get(wc.id);
    if (old) await wc.removeInsertedCSS(old).catch(() => {});
    if (!list.length && !old) return []; // nothing to paint and nothing painted: the page stays untouched
    styled.set(wc.id, await wc.insertCSS(CSS));
    if (!styled.has(`w${wc.id}`)) { styled.set(`w${wc.id}`, true); wc.once('destroyed', () => { styled.delete(wc.id); styled.delete(`w${wc.id}`); }); }
    return page(wc, `__konaNotes.paint(${JSON.stringify(list)})`);
  }, []));
  handleUi('notes:at', safe((wc, x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const zoom = wc.getZoomFactor() || 1;
    return page(wc, `__konaNotes.at(${Math.round(x / zoom)}, ${Math.round(y / zoom)})`);
  }, null));
  handleUi('notes:rect', safe(async (wc, noteId) => scaled(await page(wc, `__konaNotes.rect(${JSON.stringify(str(noteId, 40))})`), wc.getZoomFactor() || 1), null));
  handleUi('notes:show', safe((wc, noteId) => page(wc, `__konaNotes.show(${JSON.stringify(str(noteId, 40))})`), false));
}

module.exports = { registerNotes, watchNotes, forPage, COLORS };
