// Downloads: follows each download (progress, pause, resume, cancel) and serves the sidebar
// list (open the file, show in folder, file type icon, drag out).
// The list itself lives in the UI, per profile. For safety, open/show/drag only work for
// files Kona itself downloaded (remembered in downloads-known.json, in the data folder; in private, only in memory).
const { app, shell, nativeImage, dialog, BrowserWindow } = require('electron');
const { onUi, handleUi } = require('../ipc');
const path = require('path');
const fs = require('fs');
const { readJSON, writeJSON } = require('../data/store');

const live = new Map(); // id → DownloadItem in progress
const held = new Map(); // id → risky download waiting for "Keep" or "Discard" (N14)
const owner = new Map(); // id → partition of whoever downloaded it (profile or private window)
let seq = 0;
// A download's notices and actions only apply to the windows of the profile (or private window) that owns it
let windowsFor = () => [];
const sendTo = (id, channel, data) => { for (const w of windowsFor(owner.get(id))) w.webContents.send(channel, data); };
const ownedBy = (e, id) => owner.has(id) && windowsFor(owner.get(id)).includes(BrowserWindow.fromWebContents(e.sender));
let sessionFor = () => null; // window webContents → its profile session (O7), or its private one

/* ───────────── Files downloaded by Kona ───────────── */
let known = null;
const knownFile = () => path.join(app.getPath('userData'), 'downloads-known.json');
function knownSet() {
  if (!known) {
    const saved = readJSON(knownFile(), []);
    known = new Set(Array.isArray(saved) ? saved : []);
  }
  return known;
}
const privateFiles = new Set(); // downloaded in a private window: known until Kona closes, never written
function remember(file, priv) {
  if (priv) { privateFiles.add(file); return; }
  const list = [...knownSet()].filter((f) => f !== file).concat(file).slice(-500);
  known = new Set(list);
  try { writeJSON(knownFile(), list); } catch { /* no disk: remembered until closing */ }
}
const isKnown = (file) => typeof file === 'string' && (knownSet().has(file) || privateFiles.has(file)) && fs.existsSync(file);

/* ───────────── Following a download ───────────── */
function info(id, item) {
  const file = item.getSavePath();
  return {
    id,
    name: path.basename(file || item.getFilename()),
    url: item.getURL(),
    path: file || null,
    received: item.getReceivedBytes(),
    total: item.getTotalBytes(),
    paused: item.isPaused(),
    canResume: item.canResume(),
    state: item.getState(),
    start: Math.round(item.getStartTime() * 1000) || Date.now(),
  };
}

/* ───────────── Risky downloads (N14) ─────────────
   Types that can run programs (the same family Chrome treats as dangerous) and any
   file that came unencrypted (http, from outside the machine itself). Without Google's
   reputation service, Kona always warns: the file waits in a separate folder until the person chooses. Windows'
   antivirus already scans every download when it's saved (Chromium asks for it); if it blocks, the notice is different. */
const RISKY = new Set(['exe', 'msi', 'msix', 'msixbundle', 'appx', 'appxbundle', 'msp', 'mst', 'bat', 'cmd', 'com', 'scr', 'pif',
  'ps1', 'psm1', 'psd1', 'vbs', 'vbe', 'vb', 'js', 'jse', 'wsf', 'wsh', 'wsc', 'ws', 'hta', 'jar', 'reg', 'lnk', 'url', 'scf',
  'cpl', 'msc', 'dll', 'sys', 'inf', 'application', 'appref-ms', 'gadget', 'iso', 'img', 'vhd', 'vhdx', 'xll', 'settingcontent-ms']);
const isLocal = (host) => /^(localhost|127(\.\d+){3}|\[::1\])$/i.test(host);
/** 'file' (a type that can run programs), 'insecure' (came unencrypted) or null. */
function riskOf(name, urlChain = []) {
  const insecure = urlChain.some((u) => { try { const x = new URL(u); return x.protocol === 'http:' && !isLocal(x.hostname); } catch { return false; } });
  if (insecure) return 'insecure';
  const ext = path.extname(String(name || '')).slice(1).toLowerCase();
  return RISKY.has(ext) ? 'file' : null;
}
const holdingDir = () => path.join(app.getPath('userData'), 'Downloads-holding');
/** Where the risky file waits for the decision (one folder per download: the file name doesn't change). */
function holdingPath(name) {
  const dir = path.join(holdingDir(), require('crypto').randomBytes(6).toString('hex'));
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, path.basename(String(name || 'download')));
}
function uniquePath(dir, name) {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let file = path.join(dir, name);
  for (let i = 1; fs.existsSync(file); i++) file = path.join(dir, `${base} (${i})${ext}`);
  return file;
}
/** "Came from the internet" (Mark of the Web): Windows warns and SmartScreen checks when opening. */
function markOfTheWeb(file, url) {
  if (process.platform !== 'win32') return;
  try {
    if (fs.existsSync(`${file}:Zone.Identifier`)) return;
    fs.writeFileSync(`${file}:Zone.Identifier`, `[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=${String(url || '').replace(/[\r\n]/g, '')}\r\n`);
  } catch { /* disk without alternate streams (FAT/exFAT): carry on without the mark */ }
}

/** Called by the session policy (session-policy.js) for each download that starts. */
function track(item, { partition, priv = false, danger = null, finalDir = null, ask = false } = {}) {
  if (closed.has(partition)) { item.cancel(); return; }
  const id = ++seq;
  live.set(id, item);
  owner.set(id, partition);
  const send = (channel, data) => sendTo(id, channel, data);
  if (danger) held.set(id, { file: null, finalDir: finalDir || app.getPath('downloads'), ask, url: item.getURL(), danger, priv });
  send('download:start', { ...info(id, item), priv, danger });
  let last = 0;
  let cut = false;
  item.on('updated', (_e, state) => {
    // Chromium gave up trying, without a "done" of its own: the UI shows it as failed and the item waits for Retry to continue it
    cut = state === 'interrupted';
    if (cut) { send('download:done', { ...info(id, item), state }); return; }
    const now = Date.now();
    if (now - last < 200 && !item.isPaused()) return; // at most 5 notices per second
    last = now;
    send('download:progress', info(id, item));
  });
  item.once('done', (_e, state) => {
    live.delete(id);
    const file = item.getSavePath();
    const h = held.get(id);
    // fully downloaded, but the file isn't there: Windows' antivirus blocked it
    if (state === 'interrupted' && item.getTotalBytes() > 0 && item.getReceivedBytes() === item.getTotalBytes() && file && !fs.existsSync(file)) state = 'blocked';
    if (state === 'completed' && h && file) {
      h.file = file;
      h.info = { ...info(id, item), danger: h.danger };
      send('download:done', { ...h.info, state: 'dangerous' });
      return;
    }
    held.delete(id);
    if (state === 'completed' && file) remember(file, priv);
    if (!(cut && state === 'cancelled')) send('download:done', { ...info(id, item), state }); // already reported as failed
    owner.delete(id);
  });
}

/** A failed download whose file isn't the one it left: the server refused it and there was none, or the person deleted
 *  the file and another took its name. Continuing it would write over that file, and cancelling it would delete it.
 *  shortcut: the file is told apart by its size only, compare its content if two of the same size ever get mixed up. */
function lostItsFile(item) {
  if (item.getState() !== 'interrupted') return false;
  try { return fs.statSync(item.getSavePath()).size !== item.getReceivedBytes(); } catch { return true; }
}

const closed = new Set(); // sessions of private windows that closed: a request still waiting for its answer may start late
/** The private window closed: its downloads stop (nowhere is left to follow or cancel them) and undecided files go. */
function dropDownloads(partition) {
  closed.add(partition);
  for (const [id, item] of live) if (owner.get(id) === partition && !lostItsFile(item)) item.cancel();
  for (const [id, h] of held) {
    if (owner.get(id) !== partition) continue;
    if (h.file) fs.rm(path.dirname(h.file), { recursive: true, force: true }, () => {});
    held.delete(id);
    owner.delete(id);
  }
}

/* ───────────── Icons (from Windows, per file type) ───────────── */
const iconCache = new Map();
const OWN_ICON = /\.(exe|ico|lnk|url|msi|appx|msix)$/i; // these have their own icon per file
async function iconFor(file) {
  const key = OWN_ICON.test(file) ? file : path.extname(file).toLowerCase() || file;
  if (!iconCache.has(key)) {
    try { iconCache.set(key, await app.getFileIcon(file, { size: 'normal' })); } catch { iconCache.set(key, null); }
  }
  return iconCache.get(key);
}
let fallbackIcon = null;
const appIcon = () => (fallbackIcon ||= nativeImage.createFromPath(require('../paths').asset('icon-256.png')).resize({ width: 32 }));

function registerDownloads(opts) {
  windowsFor = opts.windowsFor;
  // risky files left without a decision when Kona closed: discarded
  fs.rm(holdingDir(), { recursive: true, force: true }, () => {});
  // failed downloads can't continue after closing Kona: their unfinished files would pass for complete ones
  app.on('will-quit', () => {
    for (const item of live.values()) if (item.getState() === 'interrupted' && !lostItsFile(item)) try { fs.rmSync(item.getSavePath(), { force: true }); } catch { /* in use */ }
  });
  // "Keep": the file goes to the downloads folder (or wherever the person chooses), with the internet mark
  handleUi('download:keep', async (e, id) => {
    id = Number(id);
    if (!ownedBy(e, id)) return null;
    const h = held.get(id);
    if (!h?.file || !fs.existsSync(h.file)) return null;
    let dest = uniquePath(h.finalDir, path.basename(h.file));
    if (h.ask) {
      const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: dest });
      if (r.canceled || !r.filePath) return null;
      dest = r.filePath;
    }
    try { fs.renameSync(h.file, dest); } catch {
      fs.copyFileSync(h.file, dest); // another disk: copy (the mark is redone below)
      fs.rmSync(h.file, { force: true });
    }
    fs.rm(path.dirname(h.file), { recursive: true, force: true }, () => {});
    markOfTheWeb(dest, h.url);
    remember(dest, h.priv);
    held.delete(id);
    sendTo(id, 'download:done', { ...h.info, name: path.basename(dest), path: dest, state: 'completed', kept: true });
    owner.delete(id);
    return dest;
  });
  // "Discard": deletes the file
  handleUi('download:discard', (e, id) => {
    id = Number(id);
    const h = held.get(id);
    if (!h || !ownedBy(e, id)) return false;
    if (h.file) fs.rm(path.dirname(h.file), { recursive: true, force: true }, () => {});
    held.delete(id);
    sendTo(id, 'download:done', { ...(h.info || { id }), path: null, state: 'cancelled', discarded: true });
    owner.delete(id);
    return true;
  });
  sessionFor = opts.sessionFor;
  // by its id, or by its key in the list (dl-<id>-<start>): a window opened after the download stopped only has the key
  const byId = (e, id) => {
    const [, n, start] = /^dl-(\d+)-(\d+)$/.exec(id) || [null, id];
    const item = ownedBy(e, Number(n)) ? live.get(Number(n)) : null;
    if (!item || (start && info(n, item).start !== Number(start))) return null;
    if (!lostItsFile(item)) return item;
    for (const m of [live, held, owner]) m.delete(Number(n)); // nothing to continue: Retry starts another, with a free name
    return null;
  };
  handleUi('download:pause', (e, id) => { byId(e, id)?.pause(); return true; });
  handleUi('download:resume', (e, id) => { const it = byId(e, id); if (it?.canResume()) it.resume(); return !!it; }); // true: it's still here, so Retry doesn't start another
  handleUi('download:cancel', (e, id) => {
    const it = byId(e, id);
    if (typeof id !== 'string' || it?.getState() === 'interrupted') it?.cancel(); // by key, it's leaving the list: only one that stopped
    return true;
  });
  handleUi('download:retry', (e, url, priv) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
    const ses = sessionFor(e.sender, priv === true);
    ses?.downloadURL(url);
    return !!ses;
  });
  handleUi('download:open', async (_e, file) => (isKnown(file) ? (await shell.openPath(file)) === '' : false));
  handleUi('download:show', (_e, file) => { if (isKnown(file)) shell.showItemInFolder(file); });
  handleUi('download:exists', (_e, files) => (Array.isArray(files) ? files.slice(0, 200).map(isKnown) : []));
  handleUi('download:icon', async (_e, file) => {
    if (!isKnown(file)) return null;
    const img = await iconFor(file);
    return img && !img.isEmpty() ? img.toDataURL() : null;
  });
  // Drag from the list to the desktop, Explorer or another program
  onUi('download:drag', async (e, file) => {
    if (!isKnown(file)) return;
    const img = await iconFor(file);
    e.sender.startDrag({ file, icon: img && !img.isEmpty() ? img : appIcon() });
  });
}

module.exports = { track, registerDownloads, dropDownloads, riskOf, holdingPath, uniquePath };
