// Policies applied to each session (profile or private): client hints, third-party cookies,
// Global Privacy Control, site permissions and downloads. Settings come from the UI (prefs:set).
const { app, dialog, shell, session, webContents } = require('electron');
const { onUi, handleUi } = require('../ipc');
const { isProfilePartition, readJSON, writeJSON, debounced } = require('../data/store');
const downloads = require('../features/downloads');
const safe = require('./safe-browsing');
const adblock = require('./adblock');
const { createForget } = require('./forget-sites');
const farbling = require('./farbling');
const { createHiddenSites } = require('../features/hidden-sites');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');
const { getDomain } = require('tldts-experimental');

/**
 * "Windows 11 23H2 (build 22631.4602)", for "Report a problem" (O4). Windows 11 still
 * presents itself as 10.0: what tells them apart is the build (22000 onwards). The display version (23H2)
 * and the revision come from the registry; without them, only the build remains.
 */
let osCache = null;
function osInfo() {
  if (osCache) return osCache;
  osCache = new Promise((resolve) => {
    if (process.platform !== 'win32') { resolve(`${os.type()} ${os.release()}`); return; }
    const build = Number(os.release().split('.')[2]) || 0;
    const name = build >= 22000 ? 'Windows 11' : 'Windows 10';
    execFile('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'], { windowsHide: true, timeout: 3000 }, (err, out) => {
      const val = (k) => (String(out || '').match(new RegExp(`^\\s*${k}\\s+REG_\\w+\\s+(.+)$`, 'm')) || [])[1]?.trim();
      const display = !err && val('DisplayVersion');
      const ubr = !err && val('UBR'); // revision, in hexadecimal (0x1202)
      const rev = ubr ? `.${parseInt(ubr, 16)}` : '';
      resolve(`${name}${display ? ` ${display}` : ''} (build ${build}${rev})`);
    });
  });
  return osCache;
}

// the defaults of the settings applied here: the same file the UI uses
const { DEFAULTS, MAIN_KEYS } = require('../../renderer/settings-schema.js');
const DEFAULT_PREFS = Object.fromEntries(MAIN_KEYS.map((k) => [k, DEFAULTS[k]]));
const PERM_KINDS = Object.keys(DEFAULT_PREFS.permissions);
const prefsByPartition = new Map();

function sanitize(p = {}) {
  const ok = (v, list, def) => (list.includes(v) ? v : def);
  const perms = {};
  for (const k of PERM_KINDS) perms[k] = ok(p.permissions?.[k], ['ask', 'allow', 'block'], 'ask');
  const sites = {};
  for (const [origin, d] of Object.entries(p.sites || {})) {
    if (!/^https?:\/\/[^/]+$/.test(origin)) continue;
    sites[origin] = {};
    for (const k of PERM_KINDS) if (d?.[k] === 'allow' || d?.[k] === 'block') sites[origin][k] = d[k];
  }
  return {
    siteRules: sanitizeRules(p.siteRules),
    hiddenSites: sanitizeSites(p.hiddenSites),
    cookies: ok(p.cookies, ['allow', 'block-third-party', 'block-all'], DEFAULT_PREFS.cookies),
    gpc: p.gpc !== false,
    clearOnExit: !!p.clearOnExit,
    permissions: perms,
    sites,
    downloadDir: typeof p.downloadDir === 'string' && path.isAbsolute(p.downloadDir) ? p.downloadDir : null,
    downloadAsk: !!p.downloadAsk,
    httpsFirst: p.httpsFirst !== false,
    secureDns: p.secureDns !== false,
    safeBrowsing: p.safeBrowsing !== false,
    adblock: p.adblock !== false,
    fingerprinting: p.fingerprinting !== false,
  };
}

const RULE_VALUES = { js: ['allow', 'block'], popups: ['allow', 'block'], cookies: ['allow', 'block'], ads: ['allow'], forget: ['on'] };
const SITE = /^[a-z0-9._-]{1,253}$|^\[[0-9a-f:.]+\]$/i;
const sanitizeSites = (list) => (Array.isArray(list) ? list : []).filter((s) => typeof s === 'string' && SITE.test(s)).slice(0, 5000).map((s) => s.toLowerCase());
function sanitizeRules(rules) {
  const out = {};
  if (!rules || typeof rules !== 'object') return out;
  for (const [site, d] of Object.entries(rules).slice(0, 5000)) {
    if (!SITE.test(site) || !d || typeof d !== 'object') continue;
    const r = {};
    for (const [k, vals] of Object.entries(RULE_VALUES)) if (vals.includes(d[k])) r[k] = d[k];
    if (Object.keys(r).length) out[site.toLowerCase()] = r;
  }
  return out;
}

/* ───────────── Third parties ─────────────
   "Site" = registrable domain (eTLD+1), by the public suffix list. Hosting suffixes (github.io, vercel.app) count:
   each subdomain there is its own site. The list is stored as hashes; a rare false match splits a site in two
   rather than joining two. */
const SUFFIXES = { allowPrivateDomains: true, extractHostname: false };
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
function siteOf(host) {
  if (!host || /^[\d.]+$/.test(host) || host.includes(':')) return host;
  return getDomain(host, SUFFIXES) || host; // no domain: a single word, or a suffix alone
}
/** The site of the page in the tab (the "top" one), for a network request. */
function topSiteOf(details) {
  if (details.resourceType === 'mainFrame') return siteOf(hostOf(details.url));
  let top = '';
  try { top = details.webContents?.getURL() || ''; } catch { /* tab already closed */ }
  return siteOf(hostOf(top || details.referrer || ''));
}
function isThirdParty(details) {
  if (details.resourceType === 'mainFrame') return false;
  const a = siteOf(hostOf(details.url));
  const b = topSiteOf(details);
  return !!a && !!b && a !== b;
}
/** The site (per-site settings key) of an http(s) address. */
const siteKeyOf = (url) => (/^https?:/i.test(url || '') ? siteOf(hostOf(url)).toLowerCase() : '');
const originOf = (u) => { try { const x = new URL(u); return `${x.protocol}//${x.host}`; } catch { return ''; } };

/* ───────────── Permissions ───────────── */
// always allowed (harmless and expected): full screen, copy, pointer lock in games
// 'display-capture' (screen sharing): consent is Kona's picker (screen-share.js), which
// asks every time and only hands over what the person chooses.
const ALWAYS = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock', 'display-capture']);
const SIMPLE = { geolocation: 'location', notifications: 'notifications', 'clipboard-read': 'clipboard', openExternal: 'apps' };
function kindsFor(permission, details = {}) {
  if (permission === 'media') {
    const t = details.mediaTypes || [];
    const k = [];
    if (t.includes('video')) k.push('camera');
    if (t.includes('audio')) k.push('microphone');
    return k.length ? k : ['camera', 'microphone'];
  }
  return SIMPLE[permission] ? [SIMPLE[permission]] : null; // the rest (MIDI, USB, serial…) is denied
}
const decide = (p, origin, kind) => p.sites[origin]?.[kind] || p.permissions[kind] || 'ask';

/* ───────────── HTTPS first ─────────────
   Like Chrome's "Always use secure connections": http:// navigations become https://.
   If HTTPS fails (no HTTPS, invalid certificate) or the site redirects back to
   http://, the host is allowed over HTTP until Kona closes and the page loads over HTTP. */
const httpOk = new Set();
const pendingUpgrade = new Map(); // host → { url: original http URL, timer }
const UPGRADE_TIMEOUT = 4000; // no HTTPS answer within this time → load over HTTP
function fallbackToHttp(host, wc) {
  const p = pendingUpgrade.get(host);
  if (!p) return;
  clearTimeout(p.timer);
  pendingUpgrade.delete(host);
  httpOk.add(host);
  try { if (wc && !wc.isDestroyed()) wc.loadURL(p.url); } catch { /* tab already closed */ }
}
const clearUpgrade = (host) => { clearTimeout(pendingUpgrade.get(host)?.timer); pendingUpgrade.delete(host); };
const isLocalHost = (h) => !h.includes('.') || /^[\d.]+$/.test(h) || h.startsWith('[')
  || /\.(localhost|local|lan|internal|home\.arpa|test)$/i.test(h);

function createPolicy(ctx) {
  // ctx: { win(), winFor(webContents), uaHints(), parentOf(privatePartition), isPrivate(p), onPrefs(partition) }
  // private window: the settings of the profile it was opened from (O7)
  const prefsFor = (partition) => prefsByPartition.get(ctx.isPrivate(partition) ? ctx.parentOf(partition) : partition)
    || prefsByPartition.get('persist:kona') || DEFAULT_PREFS;

  /** Where the person wants downloads: { dir, ask (each time) }. */
  function downloadsFor(partition) {
    const { downloadDir, downloadAsk } = prefsFor(partition);
    return { dir: downloadDir && fs.existsSync(downloadDir) ? downloadDir : app.getPath('downloads'), ask: !!downloadAsk };
  }

  // Per-site settings. In private windows, what is changed there only applies to that session
  // (kept here in memory, on top of the profile's) and goes away when it closes.
  const privateRules = new Map(); // private partition → { site: { js, popups, cookies } }
  const partitionOfSession = new WeakMap();
  app.whenReady().then(() => safe.start()); // scam and malware lists: load the saved ones and update
  app.whenReady().then(() => adblock.start()); // ad and tracker lists: same
  onUi('siterules:private', (_e, partition, rules) => {
    if (!ctx.isPrivate(partition)) return;
    privateRules.set(partition, sanitizeRules(rules));
  });
  function ruleFor(partition, site, kind) {
    if (!site) return null;
    return privateRules.get(partition)?.[site]?.[kind] || prefsFor(partition).siteRules?.[site]?.[kind] || null;
  }
  /** The site's choice for a kind of content (tab): 'allow' | 'block' | null (the default). */
  function ruleForContents(wc, url, kind) {
    const partition = partitionOfSession.get(wc.session);
    return partition ? ruleFor(partition, siteKeyOf(url), kind) : null;
  }
  // cookies of a request: the choice for the request's site comes first; "allow" on the site open in the
  // tab also lets through third-party ones inside it (embedded sign-in that breaks with blocking)
  function cookiesBlocked(partition, p, details) {
    const own = ruleFor(partition, siteOf(hostOf(details.url)).toLowerCase(), 'cookies');
    if (own === 'block') return true;
    if (own === 'allow') return false;
    const top = ruleFor(partition, (topSiteOf(details) || '').toLowerCase(), 'cookies');
    if (top === 'block') return true;
    if (top === 'allow') return false;
    return p.cookies === 'block-all' || (p.cookies === 'block-third-party' && isThirdParty(details));
  }

  // Permission request: ask in the UI and wait for the answer
  const pending = new Map();
  let seq = 0;
  function askUser(req, wc) {
    const win = ctx.winFor(wc);
    if (!win) return Promise.resolve(false);
    const id = ++seq;
    win.webContents.send('perm:ask', { id, ...req });
    return new Promise((resolve) => {
      pending.set(id, resolve);
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve(false); } }, 120000);
    });
  }
  onUi('perm:reply', (_e, { id, allow }) => { pending.get(id)?.(!!allow); pending.delete(id); });

  // Downloads: free name in the chosen folder; the rest lives in downloads.js.
  // "Save … as" (context menu) asks for the folder even with automatic saving on.
  const askUrls = new Set();
  const askNext = (url) => { askUrls.add(url); setTimeout(() => askUrls.delete(url), 30000); };

  function storageAccessOk(partition, p, topUrl, reqUrl) {
    const own = ruleFor(partition, siteKeyOf(reqUrl), 'cookies');
    const top = ruleFor(partition, siteKeyOf(topUrl), 'cookies');
    if (own === 'block' || top === 'block') return false;
    return own === 'allow' || top === 'allow' || p.cookies === 'allow';
  }

  // Ad and tracker blocking: on in the profile and not allowed on the site open in the tab
  const adsOn = (partition, site) => prefsFor(partition).adblock && ruleFor(partition, (site || '').toLowerCase(), 'ads') !== 'allow';
  adblock.init((wc, tabUrl) => {
    const partition = partitionOfSession.get(wc.session);
    return !!partition && adsOn(partition, siteKeyOf(tabUrl));
  });
  // fingerprinting protection: on unless turned off, or the site's "Ads and trackers" is allowed (as Brave's Shields)
  farbling.init((wc, tabUrl) => {
    const partition = partitionOfSession.get(wc.session);
    const site = siteKeyOf(tabUrl);
    return partition && site && prefsFor(partition).fingerprinting && ruleFor(partition, site, 'ads') !== 'allow' ? { partition, site } : null;
  });

  // sites hidden from search results: the profile's, and what a private window hid until it closes
  const privateHidden = new Map(); // private partition → [site]
  const hiddenSites = createHiddenSites({ siteOf, hiddenSitesFor: (wc) => {
    const partition = partitionOfSession.get(wc.session);
    return [...prefsFor(partition).hiddenSites, ...(privateHidden.get(partition) || [])];
  } });
  onUi('hiddensites:private', (_e, partition, sites) => {
    if (!ctx.isPrivate(partition)) return;
    privateHidden.set(partition, sanitizeSites(sites));
    hiddenSites.changed();
  });
  handleUi('site:typed', (_e, text) => hiddenSites.siteFromText(text));

  function install(ses, partition) {
    partitionOfSession.set(ses, partition);
    // Spell checker: Windows' languages (Settings → Language), in the same order
    try {
      const avail = ses.availableSpellCheckerLanguages || [];
      const want = app.getPreferredSystemLanguages()
        .map((l) => avail.find((a) => a.toLowerCase() === l.toLowerCase()) || avail.find((a) => a.toLowerCase().split('-')[0] === l.toLowerCase().split('-')[0]))
        .filter((l, i, a) => l && a.indexOf(l) === i);
      if (want.length) ses.setSpellCheckerLanguages(want);
    } catch { /* no spell checker: carry on without */ }
    adblock.attach(ses);
    farbling.attach(ses);
    hiddenSites.attach(ses);
    // A single interceptor per session (Electron keeps the last one): ad blocking, scam protection
    // and, then, HTTPS first. Scams and HTTPS only look at pages and frames, to keep it light.
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, callback) => {
      const pr = prefsFor(partition);
      const frame = details.resourceType === 'mainFrame' || details.resourceType === 'subFrame';
      // ads and trackers: cancelled, swapped for a harmless stand-in or (pages too) stripped of tracking parameters
      if (adsOn(partition, topSiteOf(details))) {
        const r = adblock.block(details);
        if (r) { callback(r); return; }
      }
      if (!frame) { callback({}); return; }
      if (pr.safeBrowsing && !safeAllowed(partition, details.url)) {
        const threat = safe.check(details.url);
        if (threat) {
          callback({ cancel: true });
          if (details.resourceType === 'mainFrame') tellBlocked(details.webContents, details.url, threat);
          return;
        }
      }
      if (details.resourceType !== 'mainFrame' || !details.url.startsWith('http:') || !pr.httpsFirst) { callback({}); return; }
      let u;
      try { u = new URL(details.url); } catch { callback({}); return; }
      const host = u.hostname;
      if (u.port || isLocalHost(host) || httpOk.has(host)) { callback({}); return; }
      // this host's https just sent back to http: the site doesn't work over HTTPS
      if (pendingUpgrade.has(host)) { clearUpgrade(host); httpOk.add(host); callback({}); return; }
      const wc = details.webContents;
      pendingUpgrade.set(host, { url: details.url, timer: setTimeout(() => fallbackToHttp(host, wc), UPGRADE_TIMEOUT) });
      u.protocol = 'https:';
      callback({ redirectURL: u.href });
    });
    ses.webRequest.onResponseStarted({ urls: ['https://*/*'] }, (details) => {
      if (details.resourceType !== 'mainFrame' || details.statusCode >= 300 && details.statusCode < 400) return;
      try { clearUpgrade(new URL(details.url).hostname); } catch { /* invalid URL */ }
    });
    ses.webRequest.onErrorOccurred({ urls: ['https://*/*'] }, (details) => {
      if (details.resourceType !== 'mainFrame' || details.error === 'net::ERR_ABORTED') return;
      try { fallbackToHttp(new URL(details.url).hostname, details.webContents); } catch { /* invalid URL */ }
    });
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const h = details.requestHeaders;
      const p = prefsFor(partition);
      const hints = ctx.uaHints();
      if (hints && details.url.startsWith('https://')) {
        const have = new Set(Object.keys(h).map((k) => k.toLowerCase()));
        for (const [k, v] of Object.entries(hints)) if (!have.has(k)) h[k] = v;
      }
      if (p.gpc) h['Sec-GPC'] = '1';
      if (cookiesBlocked(partition, p, details)) {
        for (const k of Object.keys(h)) if (k.toLowerCase() === 'cookie') delete h[k];
      }
      callback({ requestHeaders: h });
    });
    // Cookies set over HTTP (the vast majority of tracking cookies)
    // + JavaScript blocked on a site (N17): the page and its frames get the web's own
    // security rule (CSP) that forbids every script, including the ones written inside the page
    ses.webRequest.onHeadersReceived((details, callback) => {
      const p = prefsFor(partition);
      const rh = { ...details.responseHeaders };
      let changed = false;
      if (cookiesBlocked(partition, p, details)) {
        for (const k of Object.keys(rh)) if (k.toLowerCase() === 'set-cookie') { delete rh[k]; changed = true; }
      }
      const frame = details.resourceType === 'mainFrame' || details.resourceType === 'subFrame';
      if (frame && ruleFor(partition, (topSiteOf(details) || '').toLowerCase(), 'js') === 'block') {
        const key = Object.keys(rh).find((k) => k.toLowerCase() === 'content-security-policy') || 'Content-Security-Policy';
        rh[key] = [...[].concat(rh[key] || []), "script-src 'none'"];
        changed = true;
        if (details.resourceType === 'mainFrame') {
          const wc = details.webContents;
          try { wc?.hostWebContents?.send('site:jsblocked', { id: wc.id, url: details.url }); } catch { /* tab already closed */ }
        }
      }
      const extra = frame && adsOn(partition, topSiteOf(details)) && adblock.csp(details);
      if (extra) {
        const key = Object.keys(rh).find((k) => k.toLowerCase() === 'content-security-policy') || 'Content-Security-Policy';
        rh[key] = [...[].concat(rh[key] || []), extra];
        changed = true;
      }
      callback(changed ? { responseHeaders: rh } : {});
    });

    ses.setPermissionRequestHandler(async (wc, permission, callback, details) => {
      // camera/microphone allowed: the tab is marked "in a call" (the memory saver won't suspend it)
      if (permission === 'media') { const cb = callback; callback = (ok) => { if (ok) markMedia(wc); cb(ok); }; }
      if (ALWAYS.has(permission)) { callback(true); return; }
      const p = prefsFor(partition);
      if (permission === 'storage-access' || permission === 'top-level-storage-access') { callback(storageAccessOk(partition, p, wc?.getURL?.(), details.requestingUrl)); return; }
      const kinds = kindsFor(permission, details);
      if (!kinds) { callback(false); return; }
      const origin = originOf(details.requestingUrl || wc.getURL());
      if (!origin) { callback(false); return; }
      const ds = kinds.map((k) => decide(p, origin, k));
      if (ds.includes('block')) { callback(false); return; }
      if (ds.every((d) => d === 'allow')) { callback(true); return; }
      callback(await askUser({ origin, kinds, partition, private: ctx.isPrivate(partition) }, wc));
    });
    // Synchronous queries (navigator.permissions, Notification.permission): only "yes" if allowed
    ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
      if (ALWAYS.has(permission)) return true;
      const p = prefsFor(partition);
      if (permission === 'storage-access' || permission === 'top-level-storage-access') return storageAccessOk(partition, p, _wc?.getURL?.(), requestingOrigin);
      const kinds = permission === 'media'
        ? [details?.mediaType === 'audio' ? 'microphone' : 'camera']
        : kindsFor(permission, details);
      if (!kinds) return false;
      const origin = originOf(requestingOrigin);
      return kinds.every((k) => decide(p, origin, k) === 'allow');
    });

    ses.on('will-download', (_e, item, wc) => {
      const p = prefsFor(partition);
      // file from an address known to spread malware: doesn't even start
      const bad = p.safeBrowsing && item.getURLChain().map((u) => !safeAllowed(partition, u) && safe.check(u)).find(Boolean);
      if (bad) {
        item.cancel();
        const host = wc?.hostWebContents || wc;
        if (host && !host.isDestroyed()) host.send('safe:download-blocked', { name: item.getFilename(), threat: bad });
        return;
      }
      const askThis = item.getURLChain().some((u) => askUrls.delete(u));
      const { dir, ask } = downloadsFor(partition);
      // a file that can run programs, or that came unencrypted: kept aside until the
      // person chooses "Keep" (then it goes to the folder) or "Discard" (see downloads.js)
      const danger = downloads.riskOf(item.getFilename(), item.getURLChain());
      if (danger) item.setSavePath(downloads.holdingPath(item.getFilename()));
      else if (!ask && !askThis) item.setSavePath(downloads.uniquePath(dir, item.getFilename()));
      downloads.track(item, { partition, priv: ctx.isPrivate(partition), danger, finalDir: dir, ask: ask || askThis });
    });
  }

  // Settings are also kept on disk: an installed app (N11) opened from its shortcut, with Kona closed,
  // is born with its profile's settings (before any UI sends its own)
  const prefsFile = path.join(app.getPath('userData'), 'site-prefs.json');
  const saved = readJSON(prefsFile, {});
  for (const [part, pr] of Object.entries(typeof saved === 'object' ? saved : {})) if (isProfilePartition(part)) prefsByPartition.set(part, sanitize(pr));
  const savePrefs = debounced(() => {
    try { writeJSON(prefsFile, Object.fromEntries(prefsByPartition)); } catch { /* no space: stays in memory */ }
  }, 500);
  onUi('prefs:set', (_e, partition, prefs) => {
    if (isProfilePartition(partition)) {
      prefsByPartition.set(partition, sanitize(prefs));
      savePrefs();
      hiddenSites.changed();
      ctx.onPrefs?.(partition);
    }
  });
  handleUi('dialog:folder', async () => {
    const r = await dialog.showOpenDialog(ctx.win(), { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  // third-party licenses (generated by scripts/licenses.js)
  handleUi('app:licenses', () => JSON.parse(fs.readFileSync(require('../paths').asset('licenses.json'), 'utf8')));
  handleUi('app:info', async () => ({
    version: require('../../package.json').version, electron: process.versions.electron, chrome: process.versions.chrome,
    node: process.versions.node, v8: process.versions.v8, downloads: app.getPath('downloads'),
    os: await osInfo(), arch: process.arch, packaged: app.isPackaged,
    // Chromium's licenses come with Electron, next to the executable (in the installed app and in development)
    chromiumLicenses: (() => {
      const f = path.join(path.dirname(process.execPath), 'LICENSES.chromium.html');
      return fs.existsSync(f) ? pathToFileURL(f).href : null;
    })(),
  }));

  // Site data (cookies grouped by site)
  const validPartition = (p) => isProfilePartition(p) || (typeof p === 'string' && ctx.isPrivate(p));
  // the padlock panel: the site (settings key) and how many cookies it keeps
  handleUi('site:info', async (_e, partition, url) => {
    const site = siteKeyOf(typeof url === 'string' ? url : '');
    if (!site || !validPartition(partition)) return { site, cookies: 0 };
    const cookies = await session.fromPartition(partition).cookies.get({}).catch(() => []);
    return { site, cookies: cookies.filter((c) => siteOf((c.domain || '').replace(/^\./, '')).toLowerCase() === site).length };
  });
  handleUi('site:key', (_e, url) => siteKeyOf(typeof url === 'string' ? url : ''));
  handleUi('sites:list', async (_e, partition) => {
    if (!validPartition(partition)) return [];
    const cookies = await session.fromPartition(partition).cookies.get({});
    const by = new Map();
    for (const c of cookies) {
      const site = siteOf((c.domain || '').replace(/^\./, ''));
      by.set(site, (by.get(site) || 0) + 1);
    }
    return [...by].map(([site, count]) => ({ site, count })).sort((a, b) => a.site.localeCompare(b.site));
  });
  handleUi('sites:remove', async (_e, partition, site) => {
    if (!validPartition(partition) || typeof site !== 'string') return false;
    const ses = session.fromPartition(partition);
    const cookies = await ses.cookies.get({});
    for (const c of cookies) {
      const d = (c.domain || '').replace(/^\./, '');
      if (siteOf(d) !== site) continue;
      await ses.cookies.remove(`${c.secure ? 'https' : 'http'}://${d}${c.path || '/'}`, c.name).catch(() => {});
    }
    for (const proto of ['https', 'http']) {
      // www of a suffix (sp.gov.br) is another site
      for (const host of [site, `www.${site}`].filter((h) => siteOf(h) === site)) await ses.clearStorageData({ origin: `${proto}://${host}` }).catch(() => {});
    }
    return true;
  });

  // "Forget this site when I close it" (forget-sites.js): the site's data goes when its last tab does
  const forget = createForget({
    siteOf: siteKeyOf,
    partitionOf: (wc) => { const p = partitionOfSession.get(wc.session); return p && !ctx.isPrivate(p) ? p : null; },
    forgets: (partition, site) => prefsFor(partition).siteRules?.[site]?.forget === 'on',
    clear: (partition, origins) => session.fromPartition(partition).clearData({ origins }),
  });
  app.on('web-contents-created', (_e, wc) => { if (wc.getType() === 'webview') forget.track(wc); });

  // Delete cookies and data on close (profiles with the option on), and the sites to forget still open
  let clearing = false;
  app.on('before-quit', (e) => {
    if (clearing) return;
    const targets = [...prefsByPartition].filter(([, p]) => p.clearOnExit).map(([part]) => part);
    const forgetting = forget.flush();
    if (!targets.length && !forgetting) return;
    e.preventDefault();
    clearing = true;
    Promise.all([forgetting, ...targets.map((part) => session.fromPartition(part).clearStorageData().catch(() => {}))])
      .finally(() => app.quit());
  });

  /* Scam and malware protection (O2): the UI shows the warning (over the tab);
     "Continue anyway" allows that site until Kona closes (only in that profile). */
  const allowedSites = new Map(); // partition → Set of allowed hosts
  const hostKey = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
  function safeAllowed(partition, url) { return !!allowedSites.get(partition)?.has(hostKey(url)); }
  function tellBlocked(wc, url, threat) {
    const host = wc?.hostWebContents;
    if (host && !host.isDestroyed()) host.send('safe:blocked', { wcId: wc.id, url, threat });
  }
  handleUi('safe:allow', (e, wcId, url) => {
    const wc = Number.isInteger(wcId) && webContents.fromId(wcId);
    if (!wc || wc.isDestroyed() || wc.hostWebContents !== e.sender || typeof url !== 'string') return false;
    const part = partitionOfSession.get(wc.session);
    if (!part) return false;
    if (!allowedSites.has(part)) allowedSites.set(part, new Set());
    allowedSites.get(part).add(hostKey(url));
    return true;
  });
  handleUi('safe:status', () => safe.status());
  handleUi('safe:update', async () => { await safe.update({ force: true }); return safe.status(); });

  /* Memory saver (O1): tabs that must stay alive, as in Chrome: with camera or
     microphone allowed on this page, or from a site with notifications allowed (WhatsApp, Gmail…). */
  const mediaTabs = new Set();
  function markMedia(wc) {
    if (!wc || mediaTabs.has(wc.id)) return;
    mediaTabs.add(wc.id);
    const id = wc.id;
    const clear = () => mediaTabs.delete(id);
    wc.once('did-navigate', clear);
    wc.once('destroyed', clear);
  }
  function keepAliveReason(wc, partition) {
    if (mediaTabs.has(wc.id)) return 'media';
    const origin = originOf(wc.getURL());
    if (origin && decide(prefsFor(partition), origin, 'notifications') === 'allow') return 'notifications';
    return null;
  }

  /** Deleted profile: its settings leave site-prefs.json. */
  function forgetPrefs(partition) { if (prefsByPartition.delete(partition)) savePrefs(); }

  /** Closed private window: what was chosen only in it. */
  function forgetPrivate(partition) { privateRules.delete(partition); privateHidden.delete(partition); }

  return { install, prefsFor, downloadsFor, askNext, ruleForContents, keepAliveReason, forgetPrefs, forgetPrivate, resultSite: hiddenSites.siteAt };
}

module.exports = { createPolicy, siteOf, siteKeyOf, isThirdParty, DEFAULT_PREFS };
