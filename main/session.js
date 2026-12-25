// Session recovery after a crash (N6).
//
// Each window reports its tabs all the time; they are kept in session-recovery.json. A
// marker (session.lock) exists while Kona is open and goes away on a proper close: if it's still
// there at startup, Kona closed the wrong way (crash, power loss, Windows
// shutting down), then or before a run with only an installed app, which can't offer the tabs
// and leaves the marker. The UI offers "Restore tabs" (or restores directly, with "Restore tabs" on).
// Also: a tab whose page crashed or stopped responding, and the UI of a window that crashed
// (reloads on its own, with its tabs).
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { onUi, handleUi } = require('./ipc');
const { readJSON, writeJSON, debounced } = require('./data/store');

const lockFile = () => path.join(app.getPath('userData'), 'session.lock');
const dataFile = () => path.join(app.getPath('userData'), 'session-recovery.json');

let crashed = false; // last time it didn't close properly
let recovered = null; // { windows: [...] } from last time (only if it crashed)
let asked = false; // a browser window got to offer them
const live = new Map(); // window id → { primary, set, tabs: [{ url, title, lastSeen }], active }
let order = []; // ids in opening order

/** At startup (before the 1st window): reads the marker and what was open. */
function startSession() {
  try {
    crashed = fs.existsSync(lockFile());
    if (crashed) {
      const d = readJSON(dataFile(), null);
      if (Array.isArray(d?.windows) && d.windows.some((w) => w.tabs?.length)) recovered = d;
    }
  } catch { recovered = null; }
  try { fs.writeFileSync(lockFile(), String(process.pid)); } catch { /* no disk: carry on */ }
}

/** Closed properly: without the marker, the next startup is normal. */
function endSession() {
  if (recovered && !asked) return; // only an installed app was open: the next startup still offers the tabs
  try { fs.rmSync(lockFile(), { force: true }); } catch { /* already gone */ }
}

// Batches consecutive changes (800 ms of quiet), but never waits more than SAVE_MAX_WAIT since the 1st
// pending change: several windows changing nonstop can't postpone the write forever.
const SAVE_DEBOUNCE = 800;
const SAVE_MAX_WAIT = 3000;
const save = debounced(() => {
  // the primary window first (it's the one the next startup uses)
  const all = order.map((id) => live.get(id)).filter(Boolean);
  const windows = [...all.filter((w) => w.primary), ...all.filter((w) => !w.primary)].filter((w) => w.tabs.length || w.primary);
  try { writeJSON(dataFile(), { t: Date.now(), windows }); } catch { /* try again on the next change */ }
}, SAVE_DEBOUNCE, SAVE_MAX_WAIT);

const cleanTabs = (list) => (Array.isArray(list) ? list : [])
  .filter((x) => x && typeof x.url === 'string' && /^(https?|file|kona):/i.test(x.url) && x.url.length < 4000)
  .slice(0, 300)
  .map((x) => ({ url: x.url, title: typeof x.title === 'string' ? x.title.slice(0, 300) : '', lastSeen: x.lastSeen > 0 && x.lastSeen <= Date.now() ? Number(x.lastSeen) : undefined }));

/**
 * opts: { windowOf(webContents) → BrowserWindow, isPrimary(win), partitionOf(win), createWindow({ restoreTabs, partition }) }.
 */
function registerSession(opts) {
  // each window's tabs (the UI sends them on every change; a private window sends an empty list)
  onUi('session:update', (e, snap) => {
    const w = opts.windowOf(e.sender);
    if (!w) return;
    if (!order.includes(w.id)) order.push(w.id);
    const tabs = cleanTabs(snap?.tabs);
    live.set(w.id, {
      primary: opts.isPrimary(w),
      partition: opts.partitionOf?.(w) || null, // the window's profile (O7)
      set: typeof snap?.set === 'string' ? snap.set.slice(0, 40) : 'default',
      tabs,
      active: Math.max(0, Math.min(Number(snap?.active) || 0, tabs.length - 1)),
    });
    save();
  });
  // what the 1st window needs to know at startup
  // (the primary of the asking window's profile comes first: it's the one that window uses)
  const mineFirst = (e) => {
    const w = opts.windowOf(e.sender);
    const p = w && opts.partitionOf?.(w);
    const list = recovered.windows;
    const i = list.findIndex((x) => x.primary && (!x.partition || x.partition === p));
    return i > 0 ? [list[i], ...list.filter((_, j) => j !== i)] : list;
  };
  handleUi('session:recovery', (e) => { asked = true; return crashed && recovered ? { crashed: true, windows: mineFirst(e) } : { crashed }; });
  // "Restore tabs": the other windows from last time reopen, each in its profile; the primary
  // takes the 1st of the list. Another profile's primary reopens its saved tabs on its own.
  handleUi('session:restore', (e) => {
    if (!recovered) return false;
    const w = opts.windowOf(e.sender);
    const p = w && opts.partitionOf?.(w);
    const [first, ...others] = mineFirst(e);
    const rest = first.primary && (!first.partition || first.partition === p) ? others : [first, ...others];
    for (const snap of rest) opts.createWindow(snap.primary && snap.partition && snap.partition !== p ? { partition: snap.partition } : { restoreTabs: snap, partition: snap.partition || undefined });
    recovered = null;
    return true;
  });
  handleUi('session:dismiss', () => { recovered = null; return true; });
}

/** The window closed normally: it leaves the list (only the windows open at the crash come back). */
function windowClosed(id, { quitting = false } = {}) {
  if (quitting) return; // quitting the app: the last snapshot stays (the session already handles "Restore tabs")
  live.delete(id);
  order = order.filter((x) => x !== id);
  save();
}
/** The tabs the window had (to reload the UI that crashed). */
const snapshotOf = (id) => live.get(id) || null;

module.exports = { startSession, endSession, registerSession, windowClosed, snapshotOf };
