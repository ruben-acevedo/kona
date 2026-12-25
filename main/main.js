const { app, BrowserWindow, nativeTheme, nativeImage, Menu, session, shell, components, ipcMain, webContents, screen, protocol } = require('electron');
const path = require('path');
const paths = require('./paths');
const fs = require('fs');
const { installChromeWebStore, uninstallExtension } = require('electron-chrome-web-store');
require('./security/crx-verify').wrapFetch(); // extension packages only install with valid signatures (A6)
const { createPolicy, siteKeyOf, siteOf } = require('./security/session-policy');
const { onUi, handleUi } = require('./ipc');
const { startUpdater } = require('./updater');
const { registerImporter } = require('./data/importer');
const { isProfilePartition: isPartition, partitionFileName, readJSON, writeJSON } = require('./data/store');
const { registerDownloads, dropDownloads } = require('./features/downloads');
const { registerContextMenu, watchPage } = require('./features/context-menu');
const extensionsApi = require('./features/extensions');
const { registerPasswords, forgetProfile: forgetPasswords } = require('./data/passwords');
const { registerAutofill, importAddresses, forgetProfile: forgetAutofill } = require('./data/autofill');
const { watchReader, registerReader } = require('./features/reader');
const { watchTranslate, registerTranslate } = require('./features/translate');
const { registerLiveText } = require('./features/live-text');
const { registerNotes, watchNotes } = require('./features/notes');
const { registerSmartAnswers } = require('./features/smart-answers');
const { registerDistractions } = require('./features/distractions');
const { registerPipSnap } = require('./features/pip-snap');
const { registerPriceWatch } = require('./features/price-watch');
const siteIcons = require('./features/site-icons');
const { installShare, registerShare, shareEndedFrom } = require('./features/screen-share');
const { watchMedia, registerMedia } = require('./features/media');
const apps = require('./features/apps');
const printing = require('./features/print');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');

// Every page and UI process runs in Chromium's sandbox, as in Chrome
app.enableSandbox();

// App icon (generated from assets/icon.svg by scripts/icons.js). Its own identity on Windows
// makes the taskbar group and show Kona as an app, not as "Electron".
const APP_ICON = paths.asset(process.platform === 'win32' ? 'icon.ico' : 'icon-512.png');
if (process.platform === 'win32') app.setAppUserModelId('com.ruben-acevedo.kona');

// Alternative data folder (useful for tests that shouldn't touch the real profile)
if (process.env.KONA_USER_DATA) {
  app.setPath('userData', process.env.KONA_USER_DATA);
  sweepTestProfiles(process.env.KONA_USER_DATA);
}

// Test profiles in the temp folder are never removed by the scripts that make them (~250 MB each),
// and Chromium still holds their files at quit on Windows, so each test start sweeps the stale ones.
function sweepTestProfiles(current) {
  const tmp = app.getPath('temp');
  if (path.dirname(path.resolve(current)) !== path.resolve(tmp)) return; // only throwaway profiles
  const cutoff = Date.now() - 24 * 3600e3;
  fs.promises.readdir(tmp).then((names) => Promise.all(names
    .filter((n) => n.startsWith('kona-') && path.resolve(tmp, n) !== path.resolve(current))
    .map(async (n) => {
      const p = path.join(tmp, n);
      if ((await fs.promises.stat(p)).mtimeMs < cutoff) await fs.promises.rm(p, { recursive: true, force: true });
    }).map((job) => job.catch(() => {})))) // locked or vanished: next run tries again
    .catch(() => {});
}

// Language (N5): the UI language also applies to Chromium's pages (error, PDF, date) and to the
// language sites receive. Must be set before the app is ready.
const i18nMain = require('./i18n');
app.commandLine.appendSwitch('lang', ((l) => (l === 'en' ? 'en-US' : l))(i18nMain.startupLanguage()));

// Kona's own schemes, before the app is ready. Electron only keeps the last call: the extensions library made
// one for "crx" when it was loaded above, so that one is repeated here beside the ad blocker's stand-ins.
protocol.registerSchemesAsPrivileged([{ scheme: 'crx', privileges: { bypassCSP: true } }, require('./security/adblock').STUB, siteIcons.SCHEME]);

// Single instance: opening Kona again (or a link from another program, when it is the default
// browser) opens a tab in the existing window. The lock is per data folder, so tests
// (KONA_USER_DATA) don't collide with an open Kona.
if (!app.requestSingleInstanceLock()) app.exit(0);

// Session recovery after a crash (N6): "open" marker + tabs of every window
const recovery = require('./session');
if (app.hasSingleInstanceLock()) recovery.startSession();
app.on('will-quit', () => recovery.endSession());

/** Addresses and files passed on the command line ("Kona.exe -- <link>", as Windows calls it). */
function targetsFrom(argv) {
  const sep = argv.indexOf('--');
  const args = sep >= 0 ? argv.slice(sep + 1) : argv.slice(1).filter((a) => !a.startsWith('-'));
  const out = [];
  for (const a of args) {
    if (/^https?:\/\//i.test(a)) out.push(a);
    else if (/\.(html?|xhtml|svg|pdf)$/i.test(a) && fs.existsSync(a)) out.push(pathToFileURL(path.resolve(a)).href);
  }
  return out;
}
const pendingTargets = targetsFrom(process.argv);
const uiReady = new WeakSet(); // windows whose UI scripts have run: what is sent before that is lost
function openTargets(list) {
  const w = normalWins()[0]; // never a private window: what other programs open belongs to the normal session
  if (!w || !uiReady.has(w)) { pendingTargets.push(...list); return; }
  for (const url of list) w.webContents.send('tab:external', url);
}
/** Brings a normal window to the front with these addresses; with only app or private windows open, opens one. */
function showBrowser(targets = []) {
  const w = normalWins()[0];
  if (w) {
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
  } else if (app.isReady()) createWindow({ maximize: true });
  openTargets(targets);
}
const NEW_WINDOW_ARG = '--new-window';
app.on('second-instance', (_e, argv) => {
  // shortcut of an installed app (N11): opens its window (or brings it to the front)
  const appId = apps.appIdFrom(argv);
  if (appId) { launchApp(appId); return; }
  // "New window" from the taskbar jump list
  if (argv.includes(NEW_WINDOW_ARG)) { if (app.isReady()) newWindowFrom(focusedWin()); return; }
  showBrowser(targetsFrom(argv));
});

// Smooth scrolling on pages, as on macOS
app.commandLine.appendSwitch('enable-smooth-scrolling');

// Windows: after Alt+Tab away from a fullscreen video, the occluded window sometimes never repaints its
// <webview> again (audio plays, picture frozen until a resize). Not tracking occlusion keeps it painting.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// Dark mode by default; the UI adjusts later to the saved preference.
// KONA_THEME=light|dark|system forces a theme (useful for screenshots).
nativeTheme.themeSource = process.env.KONA_THEME || 'dark';
const bgColor = () => (nativeTheme.shouldUseDarkColors ? '#161618' : '#f2f2f7');

// Each profile has its own Chromium session (cookies, sign-ins, cache, extensions).
// The first profile uses the original session, to keep the data that already existed.
const DEFAULT_PARTITION = 'persist:kona';
// Private mode: in-memory session (no "persist:"), nothing goes to disk
const isPrivatePartition = (p) => typeof p === 'string' && /^kona-private-[a-f0-9]{12}$/.test(p);
// Each window has its own profile (O7, as in Chrome). This is only the last one used: the profile of
// whoever hasn't said theirs yet (e.g. the 1st window before its UI loads).
let lastPartition = DEFAULT_PARTITION;

// Browser identity: without "Electron/x" and "Kona/x" the user agent matches Chromium's.
// Important: this changes the DEFAULT user agent. Replacing the session user agent (setUserAgent)
// makes Chromium stop sending client hints (Sec-CH-UA) — Google treats "Chrome without
// client hints" as a bot and shows the "I'm not a robot" check.
app.userAgentFallback = app.userAgentFallback.replace(/\s(Electron|kona)\/\S+/gi, '');
/* ───────────── Windows ─────────────
   Kona can have several windows (Ctrl+N, dragging a tab out). The first is the "primary":
   it keeps the session and the tab groups. If it closes while others are open, the oldest takes over. */
const windows = []; // in opening order
const appWins = new Map(); // installed app windows (N11) → app id; kept out of the session and the groups
let lastFocused = null;
// which window was used last (opened or focused): among overlapping windows, that one is in front
const frontSeq = new WeakMap();
let frontCount = 0;
const alive = (w) => w && !w.isDestroyed();
/* Profiles per window (O7): each window (and app window) has its profile's partition. The "primary"
   (keeps the tabs and shows the groups) is one per profile: its 1st open window. */
const winPart = new Map(); // BrowserWindow → profile partition
const winInfo = new Map(); // BrowserWindow → { name, badge } (taskbar title and icon)
const primaryOf = new Map(); // partition → its primary BrowserWindow
const partOfWin = (w) => winPart.get(w) || lastPartition;
/** The profile of the caller: the UI window or the tab (webview) inside it. */
function partitionFor(wc) {
  if (!wc || wc.isDestroyed?.()) return null;
  const host = wc.hostWebContents || wc;
  const w = BrowserWindow.fromWebContents(host);
  return w ? partOfWin(w) : null;
}
/** The normal (not private) browser windows, the last used first. */
const normalWins = () => windows.filter((w) => alive(w) && !privateWins.has(w)).sort((a, b) => frontSeq.get(b) - frontSeq.get(a));
/** A normal browser window of that profile (the last used). */
const winOfPartition = (p) => normalWins().find((w) => partOfWin(w) === p) || null;
/** Makes `win` its profile's primary, if the profile doesn't have a live one yet. */
function claimPrimary(win) {
  const p = partOfWin(win);
  if (!alive(primaryOf.get(p))) primaryOf.set(p, win);
  return primaryOf.get(p) === win;
}
/**
 * Title and icon of each window: with more than one profile open, the profile name in the title (shown in Alt+Tab)
 * and the profile avatar over the Kona icon on the taskbar. With a single profile, nothing changes.
 */
function updateIdentities() {
  const open = windows.filter(alive);
  const many = new Set(open.map(partOfWin)).size > 1;
  for (const w of open) {
    const info = winInfo.get(w);
    w.webContents.send('win:identity', { profile: many && info?.name ? info.name : '' }); // goes into the window title
    if (process.platform !== 'win32') continue;
    const img = many && info?.badge ? nativeImage.createFromDataURL(info.badge) : null;
    w.setOverlayIcon(img && !img.isEmpty() ? img : null, many && info?.name ? info.name : '');
  }
}
/** The window in use (the last one that had focus). */
const focusedWin = () => (alive(lastFocused) ? lastFocused : windows.find(alive)) || null;
/** The UI window hosting a tab (or the one in use, if it can't be told). */
const winFor = (wc) => {
  const host = wc && !wc.isDestroyed() ? (wc.hostWebContents || wc) : null;
  const w = host && BrowserWindow.fromWebContents(host);
  return (w && (windows.includes(w) || appWins.has(w)) ? w : null) || focusedWin();
};
const isUiContents = (wc) => windows.some((w) => alive(w) && w.webContents === wc) || [...appWins.keys()].some((w) => alive(w) && w.webContents === wc);
/** Notifies every window (downloads, passwords, extensions…), app windows included. */
const broadcast = (channel, data) => { for (const w of [...windows, ...appWins.keys()]) if (alive(w)) w.webContents.send(channel, data); };

/**
 * opts: { adopt (tab coming from another window), bounds, maximize }.
 * Without opts it is the app's startup window (maximized, as always).
 */
function createWindow(opts = {}) {
  const appRec = opts.app || null; // installed app window (N11)
  const first = !windows.length && !appRec;
  const win = new BrowserWindow({
    width: opts.bounds?.width || (appRec ? 1180 : 1360),
    height: opts.bounds?.height || (appRec ? 800 : 860),
    ...(opts.bounds && opts.bounds.x != null ? { x: opts.bounds.x, y: opts.bounds.y } : {}),
    minWidth: 760,
    minHeight: 480,
    frame: false,
    show: false,
    icon: appRec ? nativeImage.createFromPath(apps.iconPaths(appRec.id).png) : APP_ICON,
    title: appRec ? appRec.name : 'Kona',
    backgroundColor: bgColor(),
    webPreferences: {
      preload: paths.preload('preload.js'),
      webviewTag: true,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  if (process.platform === 'win32') {
    // the bar is a drag region: Windows keeps its presses, the page never gets the mousedown. WM_PARENTNOTIFY still
    // reports every left/right press with its point (client pixels); the UI keeps the ones that fell on a drag region
    win.hookWindowMessage(0x0210, (wp, lp) => {
      const m = wp.readUInt16LE(0);
      if (m === 0x0201 || m === 0x0204) win.webContents.send('bar:ncdown', { x: lp.readInt16LE(0), y: lp.readInt16LE(2) });
    });
    // right click there: Kona's menu instead of the system one
    win.on('system-context-menu', (e, p) => { e.preventDefault(); win.webContents.send('bar:menu', p); }); // p: client pixels (measured), not screen as documented
  }
  if (appRec) {
    appWins.set(win, appRec.id);
    winPart.set(win, appRec.partition);
    // its own taskbar identity: app icon, grouped separately and pinnable (the shortcut uses the same id)
    if (process.platform === 'win32') {
      win.setAppDetails({
        appId: apps.appUserModelId(appRec.id), appIconPath: apps.iconPaths(appRec.id).ico, appIconIndex: 0,
        relaunchCommand: `"${process.execPath}" ${apps.launchArgs(appRec.id)}`, relaunchDisplayName: appRec.name,
      });
    }
    win.on('closed', () => appWins.delete(win));
  } else {
    windows.push(win);
    winPart.set(win, opts.partition && isPartition(opts.partition) ? opts.partition : lastPartition);
    if (opts.private) { privateWins.add(win); openPrivateSession(win); } else claimPrimary(win); // a private window never keeps the session
    lastFocused = win;
    frontSeq.set(win, ++frontCount);
    win.on('focus', () => { lastFocused = win; frontSeq.set(win, ++frontCount); });
  }
  // The UI never leaves index.html nor opens windows of its own
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const winId = win.id;
  win.on('closed', () => {
    if (appRec) return;
    windows.splice(windows.indexOf(win), 1);
    recovery.windowClosed(winId, { quitting: !windows.length });
    if (lastFocused === win) lastFocused = null;
    // the profile's primary closed: the oldest of its other windows starts keeping the session
    const part = partOfWin(win);
    if (privatePartOf.has(win)) wipePrivateSession(privatePartOf.get(win)).catch(() => {});
    winPart.delete(win);
    winInfo.delete(win);
    if (primaryOf.get(part) === win) {
      primaryOf.delete(part);
      const next = windows.find((w) => alive(w) && partOfWin(w) === part && !privateWins.has(w));
      if (next) { primaryOf.set(part, next); next.webContents.send('win:promote'); }
    }
    updateIdentities();
  });
  // side mouse buttons (back/forward)
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward' || cmd === 'browser-forward') win.webContents.send('shortcut', { key: cmd === 'browser-backward' ? 'back' : 'forward' });
  });

  const query = { state: first ? process.env.KONA_STATE || '' : '' };
  query.syslang = app.getPreferredSystemLanguages?.()[0] || app.getLocale(); // "automatic" language
  if (!first) query.nowelcome = '1'; // first-run offers only in the 1st window
  if (!appRec) {
    if (primaryOf.get(partOfWin(win)) !== win) query.role = 'secondary';
    if (opts.partition) query.partition = partOfWin(win); // the window's profile (without it, the last one used)
    if (opts.private) query.private = privatePartOf.get(win);
  }
  if (appRec) Object.assign(query, { app: appRec.id, partition: appRec.partition, url: opts.appUrl || appRec.startUrl, scope: appRec.scope, name: appRec.name, apptheme: appRec.themeColor || '' });
  if (process.env.KONA_THEME) query.theme = process.env.KONA_THEME;
  if (process.env.KONA_WALLPAPER) query.wallpaper = process.env.KONA_WALLPAPER;
  // automated tests (own data folder) don't get the first-run offers, unless they ask for them
  if (process.env.KONA_USER_DATA && !process.env.KONA_WELCOME) query.nowelcome = '1';
  win.loadFile(paths.renderer('index.html'), { query });
  // The window is often on screen before its UI listens: told too early, the UI would keep the bar hidden until its
  // 2.5 s safety net. Once per load: each notice runs the warm-up
  let untold = false;
  const tellShown = () => { if (untold && win.isVisible()) { untold = false; win.webContents.send('win:shown'); } };
  win.webContents.on('dom-ready', () => {
    uiReady.add(win);
    untold = true;
    tellShown();
    // the addresses waiting for a normal window. Not on "load", which waits for the background photos to download
    if (!appRec && !opts.private) setTimeout(() => openTargets(pendingTargets.splice(0)), 400);
  });
  win.once('ready-to-show', () => {
    // the startup window is always maximized (restoring goes back to 1360×860); other windows follow
    // the one they came from (Ctrl+N) or open where the tab was dropped
    if ((first || opts.maximize) && !appRec) win.maximize();
    win.show();
    tellShown();
  });
  // window reopened after a crash: its tabs come back
  if (opts.restoreTabs) win.webContents.once('did-finish-load', () => win.webContents.send('session:restore-tabs', opts.restoreTabs));
  // the window's UI crashed: reload it and give back the tabs it had
  win.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit' || win.isDestroyed()) return;
    uiReady.delete(win);
    const snap = recovery.snapshotOf(win.id);
    if (snap) win.webContents.once('did-finish-load', () => win.webContents.send('session:restore-tabs', snap));
    win.webContents.reload();
  });
  // the window was opened to receive this tab: it replaces the empty new tab
  if (opts.adopt) win.webContents.once('did-finish-load', () => win.webContents.send('tab:adopt', { ...opts.adopt, fresh: true }));

  const sendState = () =>
    win.webContents.send('win:state', { maximized: win.isMaximized(), focused: win.isFocused(), fullscreen: win.isFullScreen() });
  ['maximize', 'unmaximize', 'focus', 'blur', 'enter-full-screen', 'leave-full-screen'].forEach((ev) => win.on(ev, sendState));
  win.webContents.on('did-finish-load', sendState);
  if (first) win.webContents.once('did-finish-load', () => captureUaHints(win.webContents));

  // KONA_SCREENSHOT=file.png saves a screenshot of the window and quits (useful to review the design)
  const shot = first && process.env.KONA_SCREENSHOT;
  if (shot) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(shot, img.toPNG());
        app.quit();
      }, Number(process.env.KONA_SHOT_DELAY || 2500));
    });
  }
  return win;
}

/** Ctrl+N (or Ctrl+Shift+N, private): new window the size of the current one, slightly offset (or maximized, if the current one is). */
function newWindowFrom(src, adopt, priv = false) {
  const b = alive(src) ? src.getNormalBounds() : null;
  return createWindow({ adopt, private: priv, partition: alive(src) ? partOfWin(src) : undefined, maximize: !!src?.isMaximized(), bounds: b && { x: b.x + 30, y: b.y + 30, width: b.width, height: b.height } });
}

/* ───────────── Installed apps (N11) ───────────── */
/** Opens the app window (or brings the existing one to the front; with url, it goes there). */
async function openAppWindow(rec, url) {
  const open = [...appWins].find(([w, id]) => alive(w) && id === rec.id)?.[0];
  if (open) {
    if (open.isMinimized()) open.restore();
    open.show(); open.focus();
    if (url && url !== rec.startUrl) open.webContents.send('app:navigate', url);
    return open;
  }
  await prepareSession(rec.partition).catch(() => {});
  return createWindow({ app: rec, appUrl: url || rec.startUrl });
}
function launchApp(id) {
  const rec = apps.get(id);
  if (rec) openAppWindow(rec);
  else showBrowser(); // app uninstalled: the old shortcut opens Kona
}
/** An address leaving the app (link in a new window, "Open in Kona"): goes to a browser window. */
function openInBrowser(url) {
  const ok = /^https?:\/\//i.test(url) || url === 'kona://settings';
  showBrowser(ok ? [url] : []);
}
printing.register();
apps.register({
  openAppWindow, openInBrowser, broadcast,
  appWindows: (id) => [...appWins].filter(([w, x]) => alive(w) && x === id).map(([w]) => w),
});

/* ───────────── Extensions (Chrome Web Store) ───────────── */
const browserSession = (partition = lastPartition) => session.fromPartition(partition);
const extApi = (ses) => ses.extensions || ses; // newer Electron exposes session.extensions

/* ───────────── Client hints on navigations ─────────────
   Chrome sends Sec-CH-UA / -Mobile / -Platform on every HTTPS request, including the main
   navigation. Electron doesn't add them to navigations (only to subrequests made by the page).
   To Google, a "Chrome" whose page arrives without these hints looks like a bot → "I'm not a robot" check.
   The values come from Chromium itself (navigator.userAgentData), so they match what pages see. */
let uaHints = null;

async function captureUaHints(wc) {
  const d = await wc.executeJavaScript(
    'navigator.userAgentData ? { brands: navigator.userAgentData.brands, mobile: navigator.userAgentData.mobile, platform: navigator.userAgentData.platform } : null',
  ).catch(() => null);
  if (!d) return;
  uaHints = {
    'sec-ch-ua': d.brands.map((b) => `"${b.brand}";v="${b.version}"`).join(', '),
    'sec-ch-ua-mobile': d.mobile ? '?1' : '?0',
    'sec-ch-ua-platform': `"${d.platform}"`,
  };
}

// Client hints, third-party cookies, GPC, permissions and downloads (see session-policy.js)
const policy = createPolicy({
  win: () => focusedWin(),
  winFor,
  uaHints: () => uaHints,
  parentOf: (p) => privateParent.get(p) || lastPartition,
  isPrivate: (p) => isPrivatePartition(p),
});
const privateParent = new Map(); // private window → profile it was opened from (settings come from it)

/* ───────────── Secure DNS ─────────────
   Encrypted DNS (DoH) through Quad9: the internet provider doesn't see the sites visited, and Quad9
   blocks known malware and phishing domains. That covers part of what Safe Browsing does
   in Chrome. "automatic" mode falls back to the system DNS if Quad9 doesn't answer.
   Off: the same default as Chrome (uses DoH only if the system DNS offers it). */
// Chromium has a single DNS for the whole of Kona (not per profile): the setting is global (O7), kept
// in kona-global.json. The 1st time, it comes from what the first profile had.
const globalFile = path.join(app.getPath('userData'), 'kona-global.json');
const globalPrefs = readJSON(globalFile, {});
const secureDnsOn = () => (typeof globalPrefs.secureDns === 'boolean' ? globalPrefs.secureDns : policy.prefsFor(DEFAULT_PARTITION).secureDns !== false);
handleUi('dns:get', () => secureDnsOn());
handleUi('dns:set', (_e, on) => {
  globalPrefs.secureDns = !!on;
  try { writeJSON(globalFile, globalPrefs); } catch { /* no space: valid until closing */ }
  applySecureDns();
  broadcast('dns:changed', globalPrefs.secureDns);
  return globalPrefs.secureDns;
});
let dnsState = null;
function applySecureDns() {
  if (!app.isReady()) return;
  const on = secureDnsOn();
  if (on === dnsState) return;
  dnsState = on;
  app.configureHostResolver(on
    ? { secureDnsMode: 'automatic', secureDnsServers: ['https://dns.quad9.net/dns-query'] }
    : { secureDnsMode: 'automatic', secureDnsServers: [] });
}
// Every tab session: the policy above + a preload that makes window.chrome match Chrome's
// (without it Google sign-in rejects Kona as an "insecure browser"; see page-preload.js)
const installSession = (ses, partition) => {
  policy.install(ses, partition);
  ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-preload.js') });
  ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-passwords.js') }); // password manager
  ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-autofill.js') }); // addresses and cards
  ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-share.js') }); // screen sharing
  ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-media.js') }); // media control
  ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-tint.js') }); // the toolbar's color
  installShare(ses); // Kona's screen/window/tab picker
};

const pendingConfirms = new Map();
let confirmSeq = 0;

/** Resolves "__MSG_x__" names using the extension's locale files. */
function localize(ext, text) {
  const m = /^__MSG_(.+)__$/.exec(text || '');
  if (!m) return text || '';
  const key = m[1].toLowerCase();
  const locales = [app.getLocale().replace('-', '_'), app.getLocale().split('-')[0], ext.manifest.default_locale, 'en'];
  for (const loc of locales.filter(Boolean)) {
    try {
      const msgs = JSON.parse(fs.readFileSync(path.join(ext.path, '_locales', loc, 'messages.json'), 'utf8'));
      const hit = Object.entries(msgs).find(([k]) => k.toLowerCase() === key);
      if (hit) return hit[1].message;
    } catch { /* try the next locale */ }
  }
  return text;
}

function iconFor(ext) {
  const icons = ext.manifest.icons || {};
  const sizes = Object.keys(icons).map(Number).sort((a, b) => b - a);
  const size = sizes.find((s) => s <= 128) ?? sizes[0];
  if (!size) return null;
  const img = nativeImage.createFromPath(path.join(ext.path, icons[size]));
  return img.isEmpty() ? null : img.resize({ width: 48, quality: 'best' }).toDataURL();
}

function listExtensions(partition) {
  const api = extApi(browserSession(partition));
  return api.getAllExtensions().map((ext) => ({
    id: ext.id,
    name: localize(ext, ext.name),
    version: ext.version,
    description: localize(ext, ext.manifest.description),
    icon: iconFor(ext),
    options: ext.manifest.options_ui?.page || ext.manifest.options_page || null, // options page
  })).sort((a, b) => a.name.localeCompare(b.name));
}

const extensionsPathFor = (partition) => (partition === DEFAULT_PARTITION
  ? path.join(app.getPath('userData'), 'Extensions')
  : path.join(app.getPath('userData'), 'Extensions-perfis', partitionFileName(partition)));

// Before installing an extension, ask for confirmation in a sheet of the UI itself
async function beforeInstall(details) {
  const mainWin = focusedWin();
  if (!mainWin) return { action: 'deny' };
  const id = ++confirmSeq;
  const m = details.manifest || {};
  const hosts = [...(m.host_permissions || []), ...((m.content_scripts || []).flatMap((c) => c.matches || []))];
  mainWin.webContents.send('ext:confirm', {
    id,
    name: details.localizedName,
    icon: details.icon && !details.icon.isEmpty() ? details.icon.resize({ width: 64 }).toDataURL() : null,
    allSites: hosts.some((h) => h === '<all_urls>' || h.startsWith('*://*/') || h.startsWith('http://*/') || h.startsWith('https://*/')),
    permissions: m.permissions || [],
  });
  const ok = await new Promise((resolve) => pendingConfirms.set(id, resolve));
  return { action: ok ? 'allow' : 'deny' };
}

/** Prepares a profile's session (once): client hints, Chrome Web Store and its extensions. */
const prepared = new Map();
function prepareSession(partition) {
  if (!prepared.has(partition)) {
    prepared.set(partition, (async () => {
      const ses = browserSession(partition);
      installSession(ses, partition);
      extensionsApi.attach(ses, partition); // chrome.tabs/action/contextMenus APIs and popups (before loading the extensions)
      await installChromeWebStore({ session: ses, extensionsPath: extensionsPathFor(partition), beforeInstall });
      const notify = () => broadcast('ext:changed', partition);
      const api = extApi(ses);
      api.on?.('extension-loaded', notify);
      api.on?.('extension-unloaded', notify);
    })());
  }
  return prepared.get(partition);
}

const setupExtensions = () => prepareSession(DEFAULT_PARTITION);

/* ───────────── Default browser (Windows) ─────────────
   The installer registers Kona as a browser (installer/uninstall.nsh). Windows doesn't let
   any app make itself the default: Kona opens Settings right on its page, and the person
   confirms there. "registered" is false in development Kona (no installer): no notice. */
const regValue = (key, name) => new Promise((resolve) => {
  execFile('reg.exe', ['query', key, '/v', name], { windowsHide: true }, (err, out) => {
    if (err) return resolve(null);
    const m = new RegExp(`${name}\\s+REG_\\w+\\s+(.*)`, 'i').exec(out);
    resolve(m ? m[1].trim() : null);
  });
});
handleUi('default:status', async () => {
  if (process.platform !== 'win32') return { registered: false, isDefault: false };
  const registered = !!(await regValue('HKLM\\Software\\RegisteredApplications', 'Kona')
    || await regValue('HKCU\\Software\\RegisteredApplications', 'Kona'));
  // Recent Windows 11 writes the choice to UserChoiceLatest\ProgId and leaves the old UserChoice
  // outdated; earlier versions only use UserChoice. The first one that exists wins.
  const base = 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https';
  const progId = (await regValue(`${base}\\UserChoiceLatest\\ProgId`, 'ProgId'))
    || (await regValue(`${base}\\UserChoiceLatest`, 'ProgId'))
    || (await regValue(`${base}\\UserChoice`, 'ProgId'));
  // confirmation through Windows' own API (AssocQueryString): the app that opens https links
  const handler = app.getApplicationNameForProtocol('https://');
  return { registered, isDefault: progId === 'KonaHTML' || /^kona$/i.test(handler), progId, handler };
});
handleUi('default:set', async () => {
  await shell.openExternal('ms-settings:defaultapps?registeredAppMachine=Kona').catch(() => shell.openExternal('ms-settings:defaultapps'));
  return true;
});

// Downloads: controls, open, icons and drag (the list lives in the UI)
// windows of a profile (including those in private mode, which also show its list) or
// the window owning a private session
const windowsFor = (p) => [...windows, ...appWins.keys()].filter((w) => alive(w) && (isPrivatePartition(p) ? privatePartOf.get(w) === p : partOfWin(w) === p));
registerDownloads({ windowsFor, sessionFor: (wc, priv) => {
  if (!priv) return browserSession(partitionFor(wc) || lastPartition);
  const p = privatePartOf.get(BrowserWindow.fromWebContents(wc));
  return p ? session.fromPartition(p) : null; // never the profile's: it would carry its cookies
} });

// Password manager (save, fill, generate, import/export), per profile
registerPasswords({ win: focusedWin, broadcast, partitionFor });

// Addresses and cards (fill and save), per profile
registerAutofill({ broadcast, partitionFor });
handleUi('import:addresses', (e, list) => importAddresses(list, partitionFor(e.sender) || lastPartition));

// Reader mode (like Safari's)
registerReader();
registerTranslate();
registerLiveText();
registerNotes();
registerSmartAnswers(); // address bar answers: Wikipedia and weather (D2)
registerDistractions(); // hide distracting items (D10)
registerPipSnap(); // picture in picture snaps to the screen edges (D11)
registerPriceWatch({ partitionFor }); // price drop alerts (D12)

// Screen sharing: Kona's picker and "Stop sharing"
registerShare({ winFor, broadcast });
ipcMain.on('share:ended-page', (e) => { if (e.sender.getType() === 'webview') shareEndedFrom(e.sender.id); });

// Session recovery (N6): tabs of each window, "Restore tabs" after a crash
recovery.registerSession({
  windowOf: (wc) => { const w = BrowserWindow.fromWebContents(wc); return windows.includes(w) ? w : null; },
  isPrimary: (w) => primaryOf.get(partOfWin(w)) === w,
  partitionOf: (w) => partOfWin(w),
  createWindow: (o) => createWindow(o),
});
// Page that stopped responding: "Close page" ends its process
handleUi('tab:kill', (e, wcId) => {
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.hostWebContents !== e.sender) return false;
  wc.forcefullyCrashRenderer();
  return true;
});

// Global media control: the UI's ♪ panel (tabs of every window)
registerMedia({ broadcast, winFor });

// Full extensions: buttons, popups, chrome.tabs and items in the right-click menu
extensionsApi.registerExtensions({ win: focusedWin, winFor, winOfPartition });

// Context menu (right click): actions on pages and on UI fields
registerContextMenu({ win: focusedWin, askNextDownload: (url) => policy.askNext(url) });

// Import from another browser: everything goes into the profile in use
registerImporter(handleUi, {
  sessionFor: (wc) => browserSession(partitionFor(wc) || lastPartition),
  extensionsPathFor: (wc) => extensionsPathFor(partitionFor(wc) || lastPartition),
});

/* ───────────── Profiles ───────────── */
/**
 * The window says which profile it has (when opening and when switching in place). info: { name, badge } for
 * the taskbar title and icon. Switching in place only happens with the window on its own (see
 * profiles-ui.js), so it becomes the new profile's primary.
 */
handleUi('profile:use', async (e, partition, info) => {
  if (!isPartition(partition)) return false;
  await prepareSession(partition);
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && windows.includes(w)) {
    const old = winPart.get(w);
    if (old !== partition) {
      if (primaryOf.get(old) === w) primaryOf.delete(old);
      winPart.set(w, partition);
      claimPrimary(w);
    }
    lastPartition = partition;
    setIdentity(w, info);
  }
  broadcast('ext:changed', partition);
  return true;
});
function setIdentity(w, info) {
  const name = typeof info?.name === 'string' ? info.name.slice(0, 60) : '';
  const badge = typeof info?.badge === 'string' && info.badge.startsWith('data:image/png;base64,') && info.badge.length < 200000 ? info.badge : null;
  winInfo.set(w, { name, badge });
  updateIdentities();
}
// name and avatar of the window's profile (the avatar becomes an image after loading; changes when the profile is edited)
onUi('profile:identity', (e, info) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && windows.includes(w)) setIdentity(w, info);
});
/** Another profile: brings its window to the front, or opens a new window for it (O7). */
handleUi('profile:open-window', async (e, partition) => {
  if (!isPartition(partition)) return false;
  const open = winOfPartition(partition);
  if (open) {
    if (open.isMinimized()) open.restore();
    open.show(); open.focus();
    return 'focused';
  }
  await prepareSession(partition);
  const src = BrowserWindow.fromWebContents(e.sender);
  const b = alive(src) ? src.getNormalBounds() : null;
  createWindow({ partition, maximize: !!src?.isMaximized(), bounds: b && { x: b.x + 30, y: b.y + 30, width: b.width, height: b.height } });
  return 'opened';
});

// Deleting a profile really deletes its data: cookies, sign-ins, cache, storage and extensions
handleUi('profile:forget', async (_e, partition) => {
  if (!isPartition(partition) || windows.some((w) => alive(w) && partOfWin(w) === partition)) return false;
  const ses = browserSession(partition);
  const api = extApi(ses);
  for (const ext of api.getAllExtensions()) api.removeExtension(ext.id);
  await ses.clearStorageData();
  await ses.clearCache();
  fs.rmSync(extensionsPathFor(partition), { recursive: true, force: true });
  forgetPasswords(partition);
  forgetAutofill(partition);
  apps.forgetProfile(partition);
  policy.forgetPrefs(partition);
  prepared.delete(partition);
  return true;
});

/* ───────────── Browsing data ───────────── */
handleUi('data:clear', async (_e, partition, { cookies = false, cache = false } = {}) => {
  if (!isPartition(partition)) return false;
  const ses = browserSession(partition);
  if (cookies) await ses.clearStorageData(); // cookies, localStorage, IndexedDB, service workers…
  if (cache) await ses.clearCache();
  return true;
});

/* ───────────── Private mode ───────────── */
const privatePartOf = new WeakMap(); // window in private mode → its private session
function openPrivateSession(w) {
  const partition = `kona-private-${require('crypto').randomBytes(6).toString('hex')}`;
  privatePartOf.set(w, partition);
  privateParent.set(partition, partOfWin(w));
  installSession(session.fromPartition(partition), partition); // no extensions, like Chrome's incognito mode
  return partition;
}
async function wipePrivateSession(partition) {
  dropDownloads(partition);
  const ses = session.fromPartition(partition);
  await ses.clearStorageData();
  await ses.clearCache();
  await siteIcons.forgetPrivateIcons(partition);
}
handleUi('private:open', (e) => openPrivateSession(BrowserWindow.fromWebContents(e.sender)));
handleUi('private:close', async (_e, partition) => {
  if (!isPrivatePartition(partition)) return false;
  await wipePrivateSession(partition);
  return true;
});

/* ───────────── Search suggestions (Google) ───────────── */
// Done here (not in the UI) because of CORS. Uses the profile session, as Chrome does.
// Suggestion endpoints (OpenSearch format: [query, [suggestions]]) of each search engine
const SUGGEST = {
  google: (q, hl) => `https://suggestqueries.google.com/complete/search?client=firefox&ie=UTF-8&oe=UTF-8&hl=${hl}&q=${q}`,
  duckduckgo: (q) => `https://duckduckgo.com/ac/?type=list&q=${q}`,
  bing: (q) => `https://api.bing.com/osjson.aspx?query=${q}`,
  ecosia: (q) => `https://ac.ecosia.org/autocomplete?type=list&q=${q}`,
  brave: (q) => `https://search.brave.com/api/suggest?q=${q}`,
};
handleUi('suggest', async (_e, q, partition, engine = 'google') => {
  if (typeof q !== 'string' || !q.trim() || q.length > 200 || !SUGGEST[engine]) return [];
  const hl = encodeURIComponent(app.getLocale());
  const url = process.env.KONA_SUGGEST_URL
    ? `${process.env.KONA_SUGGEST_URL}?client=firefox&q=${encodeURIComponent(q)}`
    : SUGGEST[engine](encodeURIComponent(q), hl);
  try {
    // Suggestions go through their own session, in memory only and without cookies. Requested through the
    // profile session, the burst of requests while typing created the first Google cookie of a new profile,
    // and the next search (with that cookie) hit the "I'm not a robot" check. It's also more
    // private: suggestions aren't tied to the signed-in Google account.
    const ses = session.fromPartition('kona-suggest');
    const res = await ses.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(2500) });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.[1]) ? data[1].filter((x) => typeof x === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
});

onUi('ext:confirm-reply', (_e, { id, ok }) => {
  pendingConfirms.get(id)?.(!!ok);
  pendingConfirms.delete(id);
});
handleUi('ext:list', (e) => listExtensions(partitionFor(e.sender) || lastPartition));
handleUi('ext:remove', async (e, id) => {
  const P = partitionFor(e.sender) || lastPartition;
  await uninstallExtension(id, { session: browserSession(P), extensionsPath: extensionsPathFor(P) });
  return listExtensions(P);
});

/* ───────────── Window ───────────── */
onUi('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());
onUi('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
onUi('win:maximize', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  w.isMaximized() ? w.unmaximize() : w.maximize();
});
onUi('theme:set', (e, value) => {
  if (!['light', 'dark', 'system'].includes(value)) return;
  nativeTheme.themeSource = value;
  BrowserWindow.fromWebContents(e.sender)?.setBackgroundColor(bgColor());
});
// Several windows: new window (Ctrl+N, "open link in new window") and moving tabs between windows
handleUi('win:new', (e, url) => {
  const adopt = typeof url === 'string' && /^https?:\/\//i.test(url) ? { url, title: '' } : null;
  newWindowFrom(BrowserWindow.fromWebContents(e.sender), adopt);
  return true;
});
handleUi('win:new-private', (e) => { newWindowFrom(BrowserWindow.fromWebContents(e.sender), null, true); return true; });
handleUi('win:count', () => windows.filter(alive).length);
onUi('lang:set', (_e, lang) => i18nMain.setLanguage(lang));
// windows in private mode don't receive tabs from other windows (nor show up in "Move to…")
const privateWins = new WeakSet();
onUi('win:private', (e, on) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) { if (on) privateWins.add(w); else privateWins.delete(w); }
});
handleUi('win:role', (e) => { const w = BrowserWindow.fromWebContents(e.sender); return { primary: !!w && primaryOf.get(partOfWin(w)) === w }; });
/** The other windows (for "Move to…"): title of each one's active tab. */
handleUi('win:others', async (e) => {
  const me = BrowserWindow.fromWebContents(e.sender);
  const out = [];
  for (const w of windows) {
    // tabs only move between windows of the same profile (O7)
    if (!alive(w) || w === me || privateWins.has(w) || partOfWin(w) !== partOfWin(me)) continue;
    const title = await w.webContents.executeJavaScript('typeof active === "function" ? active()?.title || "" : ""').catch(() => '');
    out.push({ id: w.id, title: String(title).slice(0, 80) });
  }
  return out;
});
// Address bar: tabs of the other windows ("Switch to tab"); private windows are left out
handleUi('win:tabs', async (e) => {
  const me = BrowserWindow.fromWebContents(e.sender);
  if (privateWins.has(me)) return [];
  const out = [];
  for (const w of windows) {
    if (!alive(w) || w === me || privateWins.has(w) || partOfWin(w) !== partOfWin(me)) continue;
    const list = await w.webContents.executeJavaScript('typeof tabs === "object" ? tabs.map((t) => ({ id: t.id, url: t.url, title: t.title })) : []').catch(() => []);
    for (const t of Array.isArray(list) ? list.slice(0, 200) : []) {
      if (typeof t?.url === 'string' && /^https?:/.test(t.url)) out.push({ winId: w.id, id: Number(t.id), url: t.url.slice(0, 2000), title: String(t.title || '').slice(0, 300) });
    }
  }
  return out;
});
handleUi('win:focus-tab', (_e, winId, tabId) => {
  const w = windows.find((x) => alive(x) && x.id === Number(winId));
  if (!w) return false;
  if (w.isMinimized()) w.restore();
  w.show();
  w.focus();
  w.webContents.send('tab:select', Number(tabId));
  return true;
});

// History of the tabs moving between windows, until the new tab is born (token → { index, entries })
const pendingRestores = new Map();
const attachQueues = new WeakMap();
const attachQueue = (contents) => { if (!attachQueues.has(contents)) attachQueues.set(contents, []); return attachQueues.get(contents); };
/**
 * Moves a tab to another window. The <webview> doesn't change windows: the tab is reborn there, with its
 * back/forward history. to: { window: id } | { point: {x, y} } | { cursor: true } (where the tab was dropped) | { newWindow: true }.
 * Returns true if the tab was accepted (the source window then closes its own).
 */
/* ───────────── Memory saver (O1) ─────────────
   The UI suspends idle tabs: keeps the tab's history (back/forward), closes the page and,
   when coming back, the tab is reborn with its history (the same path as tab:move). */
const guestOf = (e, wcId) => {
  const wc = Number.isInteger(wcId) && webContents.fromId(wcId);
  return wc && !wc.isDestroyed() && wc.hostWebContents === e.sender ? wc : null;
};
/** Tab memory (KB, from its process) and whether it must stay alive (camera/microphone, notifications). */
handleUi('tab:suspend-info', (e, wcId, partition) => {
  const wc = guestOf(e, wcId);
  if (!wc) return null;
  const pid = wc.getOSProcessId();
  const m = app.getAppMetrics().find((x) => x.pid === pid);
  return { kb: m?.memory?.workingSetSize || 0, keep: policy.keepAliveReason(wc, typeof partition === 'string' ? partition : partitionFor(e.sender)) };
});
/** Keeps the tab's history (no expiry: the tab can stay suspended for hours) and returns the token. */
handleUi('tab:stash', (e, wcId) => {
  const wc = guestOf(e, wcId);
  if (!wc) return null;
  const entries = wc.navigationHistory.getAllEntries();
  if (!entries.length) return null;
  const token = require('crypto').randomBytes(8).toString('hex');
  pendingRestores.set(token, { index: wc.navigationHistory.getActiveIndex(), entries });
  return token;
});
onUi('tab:stash-drop', (_e, token) => { if (typeof token === 'string') pendingRestores.delete(token); });
/** Windows memory (KB): the saver suspends earlier when little is left. */
handleUi('sys:memory', () => { const m = process.getSystemMemoryInfo(); return { total: m.total, free: m.free }; });

/** The window whose tab strip is under a screen point (same profile, not the source; private tabs don't leave their window). */
const STRIP_ZONE = 64; // px from the top of the window: the bar with the tabs
const winHas = (w, pt, height) => { const b = w.getBounds(); return pt.x >= b.x && pt.x < b.x + b.width && pt.y >= b.y && pt.y < b.y + (height ?? b.height); };
/** The Kona window drawn in front at a screen point: the last one used or raised (a drag raises the others, raise below). */
const frontAt = (pt) => windows.filter((w) => alive(w) && !w.isMinimized() && winHas(w, pt)).sort((a, b) => (frontSeq.get(b) || 0) - (frontSeq.get(a) || 0))[0] || null;
function dropTargetAt(pt, src, zone = STRIP_ZONE) {
  // the window in front at that point decides (AD4): a bar covered by another Kona window doesn't take the tab
  const top = frontAt(pt);
  if (!top || top === src || privateWins.has(top) || privateWins.has(src) || partOfWin(top) !== partOfWin(src) || !winHas(top, pt, zone)) return null;
  return top;
}
/* The dragged tab's label between windows (AD4): once the cursor leaves the source window its UI can't draw the label,
   so a small see-through window that ignores the mouse carries it. Over the source window, or over a bar that takes
   the tab, that window's own label shows instead. */
function dragLabel({ title, count, icon, dark }) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https: http: kona-icon:">
<style>html,body{margin:0;background:transparent;overflow:hidden;font:13px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
div{position:absolute;left:0;top:0;box-sizing:border-box;display:inline-flex;align-items:center;gap:8px;max-width:240px;height:36px;padding:0 14px;border-radius:999px;
background:${dark ? 'rgba(44,44,48,.94)' : 'rgba(250,250,252,.96)'};color:${dark ? '#f5f5f7' : '#1d1d1f'};border:.5px solid ${dark ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.14)'}}
img{width:16px;height:16px;border-radius:4px;flex:none}span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
b{flex:none;min-width:20px;height:20px;padding:0 6px;box-sizing:border-box;border-radius:999px;background:#0a84ff;color:#fff;font-size:11.5px;display:grid;place-items:center}</style>
<div>${icon ? `<img src="${esc(icon)}" alt="">` : ''}<span>${esc(title)}</span>${count > 1 ? `<b>${count}</b>` : ''}</div>`;
  const w = new BrowserWindow({ width: 244, height: 40, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true,
    hasShadow: false, alwaysOnTop: true, webPreferences: { sandbox: true, javascript: false } });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setIgnoreMouseEvents(true);
  w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return w;
}
/* While a tab is dragged outside its window, the window under the cursor shows where it would go in (D13):
   main follows the cursor (the source window stops seeing the mouse once it leaves) and tells that window. */
let dragWatch = null;
const WM_CANCELMODE = 0x001F; // the system takes the mouse away (Alt+Tab, Win key…)
/** Brings a window to the front without giving it the keyboard (the dragging window keeps the mouse). */
const raise = (w) => { w.setAlwaysOnTop(true); w.setAlwaysOnTop(false); frontSeq.set(w, ++frontCount); };
let srcBack = null; // a drag that ended without moving the tab: its window comes back in front, unless a drop follows
function stopDragWatch() {
  if (!dragWatch) return;
  clearInterval(dragWatch.timer);
  dragWatch.hooked.forEach((x) => alive(x) && x.unhookWindowMessage(WM_CANCELMODE));
  if (dragWatch.raised.length) {
    const src = dragWatch.src;
    clearTimeout(srcBack);
    srcBack = setTimeout(() => { srcBack = null; if (alive(src)) raise(src); }, 300); // tab:move comes right after the UI ends the watch
  }
  if (alive(dragWatch.last)) dragWatch.last.webContents.send('tab:drag-over', null);
  if (alive(dragWatch.label)) dragWatch.label.destroy();
  dragWatch = null;
}
onUi('tab:drag-watch', (e, info) => {
  stopDragWatch();
  const src = BrowserWindow.fromWebContents(e.sender);
  if (!src || !info || typeof info !== 'object') return;
  const tab = { title: typeof info.title === 'string' ? info.title.slice(0, 300) : '', url: typeof info.url === 'string' ? info.url.slice(0, 2000) : '', count: Math.min(50, Math.max(1, Number(info.count) || 1)) };
  const icon = typeof info.icon === 'string' && /^(https?:\/\/|data:image\/|kona-icon:)/.test(info.icon) && info.icon.length < 200000 ? info.icon : '';
  // pressing the tab brought its window to the front, over the others: they come up again (without the keyboard),
  // so the tab can be dropped on any of them (AD4)
  const raised = windows.filter((x) => alive(x) && x !== src && !x.isMinimized() && !privateWins.has(x) && partOfWin(x) === partOfWin(src));
  raised.forEach(raise);
  const w = { last: null, src, timer: null, label: dragLabel({ ...tab, icon, dark: !!info.dark }), shown: false, raised };
  // Alt+Tab mid-drag takes the mouse from the dragging window for good (the release never reaches it, nor any page):
  // the drag is called off there, so the tab goes back and the label doesn't hang on the screen
  w.hooked = process.platform === 'win32' ? [src] : [];
  w.hooked.forEach((x) => x.hookWindowMessage(WM_CANCELMODE, () => { if (dragWatch === w && alive(src)) { w.raised = []; src.webContents.send('tab:drag-cancel'); } })); // the window Alt+Tab chose stays in front
  w.timer = setInterval(() => {
    if (!alive(src)) { stopDragWatch(); return; }
    const pt = screen.getCursorScreenPoint();
    const target = dropTargetAt(pt, src);
    const show = !target && frontAt(pt) !== src; // over the source window, its own UI draws the label
    if (alive(w.label) && show) w.label.setBounds({ x: Math.round(pt.x - 24), y: Math.round(pt.y - 18), width: 244, height: 40 }); // the same place under the cursor as the UI's label
    if (alive(w.label) && show !== w.shown) { if (show) w.label.showInactive(); else w.label.hide(); w.shown = show; }
    if (w.last && w.last !== target && alive(w.last)) w.last.webContents.send('tab:drag-over', null);
    w.last = target;
    if (target) { const b = target.getBounds(); target.webContents.send('tab:drag-over', { x: pt.x - b.x, y: pt.y - b.y, ...tab }); }
  }, 8); // as often as the system timer goes (~16 ms on Windows): the label keeps up with the hand
  dragWatch = w;
});
const movableUrl = (url) => typeof url === 'string' && (TAB_SCHEMES.has(schemeOf(url)) || /^kona:\/\/\w+$/.test(url));
/** What the receiving window needs to recreate a tab: address, title and a token for its history. */
function adoptFrom(sender, { wcId, url, title }) {
  const adopt = { url, title: typeof title === 'string' ? title.slice(0, 300) : '' };
  const wc = Number.isInteger(wcId) && webContents.fromId(wcId);
  if (wc && !wc.isDestroyed() && wc.hostWebContents === sender) {
    const entries = wc.navigationHistory.getAllEntries();
    if (entries.length) {
      const token = require('crypto').randomBytes(8).toString('hex');
      pendingRestores.set(token, { index: wc.navigationHistory.getActiveIndex(), entries });
      setTimeout(() => pendingRestores.delete(token), 30000);
      adopt.restore = token;
    }
  }
  return adopt;
}
handleUi('tab:move', (e, { wcId, url, title, to, more } = {}) => {
  stopDragWatch();
  clearTimeout(srcBack); srcBack = null; // the tab goes somewhere: the window it lands in comes to the front
  const src = BrowserWindow.fromWebContents(e.sender);
  if (!src || !movableUrl(url)) return false;
  const adopt = adoptFrom(e.sender, { wcId, url, title });
  // several selected tabs (D9) go along, after the first one and in the background
  const rest = (Array.isArray(more) ? more.slice(0, 50) : []).filter((m) => m && movableUrl(m.url))
    .map((m) => ({ ...adoptFrom(e.sender, m), follow: true }));
  const sendRest = (w) => rest.forEach((a) => w.webContents.send('tab:adopt', a));
  let target = null;
  // a real drag: the cursor as Electron sees it, the same measure as getBounds (the page's screenX drifts with display scaling and several screens)
  const pt = to?.cursor ? screen.getCursorScreenPoint() : to?.point;
  const samePart = (w) => partOfWin(w) === partOfWin(src); // tabs only between windows of the same profile (O7)
  if (Number.isInteger(to?.window)) target = windows.find((w) => alive(w) && w.id === to.window && w !== src && !privateWins.has(w) && samePart(w));
  else if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
    // dropped on another window's tab strip → goes to it; anywhere else → new window
    target = dropTargetAt(pt, src);
    if (target) adopt.clientX = pt.x - target.getBounds().x;
  }
  if (target) {
    target.webContents.send('tab:adopt', adopt);
    sendRest(target);
    target.focus();
  } else if (pt) {
    if (to.allowNew === false) return false; // the window's only tab, dropped outside: nothing to do
    const b = src.getNormalBounds();
    const width = Math.min(b.width, 1360), height = Math.min(b.height, 860);
    // the new window appears with the tab under the mouse
    const w = createWindow({ adopt, partition: partOfWin(src), bounds: { x: Math.round(pt.x - 140), y: Math.round(pt.y - 22), width, height } });
    if (rest.length) w.webContents.once('did-finish-load', () => sendRest(w));
  } else if (to?.newWindow) {
    const w = newWindowFrom(src, adopt);
    if (rest.length) w.webContents.once('did-finish-load', () => sendRest(w));
  } else return false;
  return true;
});
// Pinned tabs: a link to another site opens in a new tab (the pinned one stays on its site)
const pinnedTabs = new Set(); // webContents.id
onUi('tab:pinned', (e, wcId, on) => {
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.hostWebContents !== e.sender) return;
  if (on) pinnedTabs.add(wc.id); else pinnedTabs.delete(wc.id);
});
/** "Site" of a web address: its registrable domain, by the same rule as per-site settings (session-policy). */
const webSiteOf = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? siteOf(u.hostname) : null; } catch { return null; } };

// F11: window full screen (Kona's bar appears when the mouse goes to the top)
onUi('win:fullscreen', (e) => { const w = BrowserWindow.fromWebContents(e.sender); w?.setFullScreen(!w.isFullScreen()); });
onUi('win:devtools', (e) => e.sender.openDevTools({ mode: 'detach' }));

// Tab contents (webviews): popups become new tabs and shortcuts go up to the UI
// Addresses a tab may load when created (typed ones may be file: and data:)
const TAB_SCHEMES = new Set(['http:', 'https:', 'about:', 'file:', 'data:', 'chrome-extension:', 'view-source:']);
const schemeOf = (u) => { try { return new URL(u).protocol; } catch { return ''; } };

app.on('web-contents-created', (_e, contents) => {
  // Webviews can only be born from the UI and always isolated: no Node, no own preload, in the sandbox
  if (contents.getType() === 'window') {
    contents.on('will-attach-webview', (e, prefs, params) => {
      delete prefs.preload;
      prefs.nodeIntegration = false;
      prefs.nodeIntegrationInSubFrames = false;
      prefs.contextIsolation = true;
      prefs.sandbox = true;
      prefs.webSecurity = true;
      prefs.allowRunningInsecureContent = false;
      prefs.plugins = true; // only the built-in PDF viewer (Electron doesn't load third-party plugins)
      if (!isUiContents(contents) || !TAB_SCHEMES.has(schemeOf(params.src))) { e.preventDefault(); return; }
      // tab coming from another window: born without an address and receives the whole history (see tab:move)
      const token = /^about:blank#kona-restore-(\w+)$/.exec(params.src)?.[1];
      const history = token && pendingRestores.get(token);
      if (history) {
        pendingRestores.delete(token);
        params.src = '';
        attachQueue(contents).push(history);
      }
    });
    // the tab coming from another window: the history comes back before the first navigation
    contents.on('did-attach-webview', (_e, guest) => {
      const history = attachQueue(contents).shift();
      if (!history) return;
      guest.navigationHistory.restore(history).catch(() => {
        const entry = history.entries[history.index];
        if (entry && !guest.isDestroyed()) guest.loadURL(entry.url).catch(() => {});
      });
    });
  }
  if (contents.getType() !== 'webview') return;
  // the print preview (N13) is a local PDF: not a tab (no extensions, menus or pop-ups)
  if (contents.session === session.fromPartition(printing.PREVIEW_PARTITION)) {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (e) => e.preventDefault());
    return;
  }
  watchPage(contents); // right click → Kona's menu
  contents.on('will-navigate', (e) => {
    if (!pinnedTabs.has(contents.id) || !e.isMainFrame || e.isSameDocument) return;
    const from = webSiteOf(contents.getURL()), to = webSiteOf(e.url);
    if (!from || !to || from === to) return;
    e.preventDefault();
    contents.hostWebContents?.send('tab:open', e.url);
  });
  contents.once('destroyed', () => pinnedTabs.delete(contents.id));
  watchReader(contents); // reader mode: is the page an article?
  watchTranslate(contents); // translation: the language the page declares
  watchNotes(contents); // highlights: the floating bar over a selection, the card of a clicked highlight
  watchMedia(contents); // media control: what plays in this tab
  // page that crashed or stopped responding: the UI shows the notice in the tab
  contents.on('render-process-gone', (_e, d) => {
    if (d.reason !== 'clean-exit') contents.hostWebContents?.send('tab:crashed', { id: contents.id, reason: d.reason });
  });
  contents.on('unresponsive', () => contents.hostWebContents?.send('tab:responsive', { id: contents.id, ok: false }));
  contents.on('responsive', () => contents.hostWebContents?.send('tab:responsive', { id: contents.id, ok: true }));
  // sound: the tab shows 🔊 while playing (and allows muting)
  contents.on('audio-state-changed', (e) => contents.hostWebContents?.send('tab:audio', { id: contents.id, audible: !!e.audible }));
  extensionsApi.trackTab(contents); // the tab exists for extensions (chrome.tabs)
  // Ctrl + mouse wheel: site zoom (Kona keeps it per site, like Chrome)
  contents.on('zoom-changed', (_e, dir) => contents.hostWebContents?.send('shortcut', { key: dir === 'in' ? 'zoomin' : 'zoomout' }));
  // Doesn't reveal local network IPs through WebRTC (video calls keep working)
  contents.setWebRTCIPHandlingPolicy('default_public_interface_only');
  // Pop-up blocking, like Chrome: only opens (as a tab) what comes right after a click or key press
  // by the person in that tab; the rest is blocked and the UI shows the notice in the address bar.
  let lastInput = 0;
  contents.setWindowOpenHandler(({ url, disposition, features }) => {
    // a page can't open local files or odd schemes
    if (!(['http:', 'https:'].includes(schemeOf(url)) || url === 'about:blank')) return { action: 'deny' };
    const origin = (() => { try { return new URL(contents.getURL()).origin; } catch { return ''; } })();
    // per-site settings (N17): "allow" always opens; "block" blocks even what comes from a click
    // (clicked links with target=_blank keep opening as a tab, even with "block")
    const rule = policy.ruleForContents(contents, contents.getURL(), 'popups');
    const isPopup = disposition === 'new-window' || url === 'about:blank' || /\b(width|height|popup)\b/i.test(features || '');
    const recent = Date.now() - lastInput <= 5000;
    if (rule === 'allow' ? false : rule === 'block' ? (isPopup || !recent) : !recent) {
      contents.hostWebContents?.send('popup:blocked', { id: contents.id, url, origin, site: siteKeyOf(contents.getURL()) });
      return { action: 'deny' };
    }
    // A real pop-up (window with a size, or blank for the page to fill — Meet's presentation
    // controls, other sites' "Sign in with Google/Microsoft"): a pop-up window tied to the
    // page that opened it, as in Chrome. Turning it into a tab would break that link (it opened a blank tab).
    if (isPopup) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true, icon: APP_ICON, backgroundColor: '#ffffff', show: true,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true },
        },
      };
    }
    contents.hostWebContents?.send('tab:open', url); // "open in new tab" (target=_blank): a Kona tab
    return { action: 'deny' };
  });
  // the pop-up window: no menu; whatever it opens becomes a Kona tab; closes along with the tab that opened it
  contents.on('did-create-window', (popup) => {
    popup.setMenu(null);
    popup.webContents.setWindowOpenHandler(({ url }) => {
      if (['http:', 'https:'].includes(schemeOf(url))) winFor(contents)?.webContents.send('tab:open', url);
      return { action: 'deny' };
    });
    const closeWithOpener = () => { if (!popup.isDestroyed()) popup.close(); };
    contents.once('destroyed', closeWithOpener);
    popup.once('closed', () => contents.removeListener('destroyed', closeWithOpener));
  });
  // Clicks inside pages don't reach the UI's DOM: notify so open menus close
  contents.on('before-mouse-event', (_event, mouse) => {
    if (mouse.type === 'mouseDown') { lastInput = Date.now(); contents.hostWebContents?.send('page:mousedown'); }
  });
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    lastInput = Date.now();
    // Alt+← / Alt+→: back and forward (as in Chrome)
    if (input.alt && !input.control && !input.meta && (input.key === 'ArrowLeft' || input.key === 'ArrowRight')) {
      event.preventDefault();
      contents.hostWebContents?.send('shortcut', { key: input.key === 'ArrowLeft' ? 'back' : 'forward' });
      return;
    }
    // F11: window full screen
    if (input.key === 'F11' && !input.control && !input.alt) {
      event.preventDefault();
      contents.hostWebContents?.send('shortcut', { key: 'f11' });
      return;
    }
    // F3 / Shift+F3: next/previous match of find in page
    if (input.key === 'F3' && !input.control && !input.alt) {
      event.preventDefault();
      contents.hostWebContents?.send('shortcut', { key: 'f3', shift: input.shift });
      return;
    }
    // Ctrl+Shift+I: the page's developer tools
    if (input.control && input.shift && input.key.toLowerCase() === 'i') {
      event.preventDefault();
      contents.openDevTools();
      return;
    }
    // Alt+Z (sidebar), Alt+V (overview) and Alt+N (notes) also work with focus inside a page
    if (input.alt && !input.control && !input.meta && ['KeyZ', 'KeyV', 'KeyN'].includes(input.code)) {
      event.preventDefault();
      contents.hostWebContents?.send('shortcut', { key: input.code.slice(3).toLowerCase(), alt: true });
      return;
    }
    if (!(input.control || input.meta)) return;
    const key = input.key.toLowerCase();
    if (['t', 'w', 'l', 'r', 'd', 'h', 'j', 'n', 's', 'p', 'u', 'f', 'g', '=', '+', '-', '_', '0', 'tab', ',', '\\', '|',
      '1', '2', '3', '4', '5', '6', '7', '8', '9', 'pageup', 'pagedown'].includes(key)) {
      event.preventDefault();
      contents.hostWebContents?.send('shortcut', { key, shift: input.shift });
    }
  });
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  // extension icons on the bar (crx://extension-icon/...) served to the UI
  extensionsApi.ElectronChromeExtensions.handleCRXProtocol(session.defaultSession);
  // favorites' icons fetched once, without cookies, then from disk (kona-icon:); an open private window's, through its session
  siteIcons.registerSiteIcons((p) => isPrivatePartition(p) && windowsFor(p).length > 0);
  // Widevine (castLabs' Electron): protected video from Netflix, Spotify, Prime Video, Disney+.
  // Doesn't hold up startup: the 1st time the component is downloaded from Google in the background.
  components?.whenReady?.().catch((err) => console.error('Widevine unavailable:', err?.message || err));
  try {
    await setupExtensions();
  } catch (err) {
    console.error('Failed to set up extensions:', err);
  }
  applySecureDns();
  // opened from an app shortcut (N11): only its window; without a valid app, normal Kona
  const appId = apps.appIdFrom(process.argv);
  if (appId && apps.get(appId)) await openAppWindow(apps.get(appId));
  else createWindow();
  startUpdater(focusedWin);
  // right-click on the taskbar icon: "New window" (dev runs electron.exe, which needs the app folder first)
  if (process.platform === 'win32') {
    app.setUserTasks([{ program: process.execPath, arguments: `${process.defaultApp ? `"${app.getAppPath()}" ` : ''}${NEW_WINDOW_ARG}`,
      iconPath: process.execPath, iconIndex: 0, title: i18nMain.tl('New window'), description: i18nMain.tl('New window') }]);
  }
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
