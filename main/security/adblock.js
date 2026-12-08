'use strict';
// Ad and tracker blocking. The matching engine is Ghostery's (@ghostery/adblocker, MPL-2.0), fed with the
// lists uBlock Origin ships by default, from their official addresses: EasyList, EasyPrivacy, Peter Lowe's
// and uBlock's own (filters, badware, privacy, quick fixes, unbreak), in uBlock's syntax; and, as uBlock does
// on install, with the regional lists for the languages the person reads (a site in Portuguese or Spanish
// has ads the international lists don't know).
//
// What is done with them:
//   - network: session-policy.js calls block()/csp() from its webRequest listeners (Electron keeps a single
//     listener per event, so the engine can't register its own). Requests are cancelled, answered with a
//     harmless stand-in (redirect resources, served from the STUB scheme) or have tracking parameters
//     removed ($removeparam);
//   - page (preload/page-adblock.js, in each tab's main frame): the lists' hiding CSS and scriptlets go in
//     before any of the page's scripts run, more CSS follows as classes and ids show up in the DOM, blocked
//     images and frames are collapsed, and the procedural filters (:has-text, :upward…) run in the isolated world;
//   - sub-frames (an embedded video player): their scriptlets go in when the frame commits.
// The engine is built in a utility process (adblock-build.js) and saved; here it is only loaded.
const { app, ipcMain, utilityProcess, webFrameMain } = require('electron');
const { FiltersEngine, Request } = require('@ghostery/adblocker');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const paths = require('../paths');
const { currentLanguage } = require('../i18n');

// The lists, each with its mirrors, are in adblock-lists.json: uBlock Origin's own (the only ones allowed its
// "trusted" scriptlets; the *.min.txt ones already include its yearly, general and link shortener files),
// EasyList, EasyPrivacy and Peter Lowe's, and Brave's own (the ads sites serve from their own servers, and fixes
// for sites the other lists break; optional, because Brave moves its files around). An installed Kona reads
// that file again from the repository before each build, so a list that moves, or a new one, takes a push and
// no new version of Kona: adblock-build.js says what the file may hold, and scripts/adblock-lists.js watches
// the lists Brave uses. A development copy keeps to its own file.
const { about: _about, ...LISTS } = require('./adblock-lists.json');
const linkSkip = require('./link-skip');
// uBlock Origin's scriptlets and redirect resources, in the engine's format, from a fixed commit of Ghostery's repository:
// code that runs inside pages ships with the app (as uBlock and Brave do), never downloaded. scripts/adblock-lists.js
// says when Ghostery has a newer one, and `node scripts/adblock-lists.js --update-resources` brings it in.
const RESOURCES = fs.readFileSync(path.join(__dirname, 'adblock-resources.json'), 'utf8');
const REMOTE = ['https://raw.githubusercontent.com/ruben-acevedo/kona/main/main/security/adblock-lists.json',
  'https://cdn.jsdelivr.net/gh/ruben-acevedo/kona@main/main/security/adblock-lists.json'];
// Ad-Shield (html-load.com…) is an anti-adblock service: it renames the page's ad classes and hooks the DOM
// so hiding rules stop matching, then re-inserts the ads. The lists only handle it site by site, because a
// plain block makes its loader send the tab to a "turn your blocker off" page, and because its servers keep
// changing names. Here it is stopped on every site: the page side takes its loader away before it runs,
// recognising it by what it looks like (preload/page-adblock.js); the servers known so far are blocked as
// well, and that navigation is stopped (NAG).
const SHIELD_HOSTS = ['html-load.com', 'html-load.cc', 'content-loader.com', 'css-load.com', 'img-load.com', 'heronbranch.biz', '07c225f3.online', 'error-report.com'];
// Tracking parameters Brave strips (brave/adblock-lists, brave-lists/query-filter.json, and the conditional ones in
// brave-core's query_filter/browser/utils.cc) that uBlock's lists don't: compared on 2026-12-08, the lists cover the
// other 66 of Brave's 74. The email ones stay on unsubscribe pages, where the link needs them, as in Brave.
const QUERY_TRACKERS = [
  '$removeparam=__s', '$removeparam=irclickid', '$removeparam=oly_enc_id', '$removeparam=syclid', '||instagram.com^$removeparam=stkn',
  '$removeparam=mkt_tok', '@@/[uU]nsubscribe|emailWebview/$removeparam=mkt_tok',
  '$removeparam=ck_subscriber_id', '@@/unsubscribe/$removeparam=ck_subscriber_id',
  '$removeparam=h_sid', '$removeparam=h_slt', '@@/\\/email\\//$removeparam=h_sid', '@@/\\/email\\//$removeparam=h_slt',
  '@@||urldefense.com^$removeparam', // a link-protection service: its links carry the real address in the query
];
const EXTRA = [...SHIELD_HOSTS.map((h) => `||${h}^$third-party`), ...QUERY_TRACKERS].join('\n');
const NAG = /(^|\.)error-report\.com$/;
// shortcut: optimizations off because Ghostery 2.20.3's "Group simple patterns" fuses every generic $removeparam filter
// into one that keeps only the first parameter, so with them on no tracking parameter came off (found 2026-12-08).
// Matching costs ~14 µs a request instead of ~5. Turn them back on once Ghostery fixes its optimizer
// (https://github.com/ghostery/adblocker/issues/5874).
const CONFIG = { loadExtendedSelectors: true, loadPreprocessors: true, enableOptimizations: false };
// the lists' "!#if" conditions, answered as uBlock Origin on Chromium does
const ENV = new Map([['ext_ublock', true], ['env_chromium', true], ['cap_user_stylesheet', true]]);
const MIN_FILTERS = 100000;
const DAY = 24 * 3600 * 1000;
const FILE = () => path.join(app.getPath('userData'), 'adblock', 'engine.bin');
/** The languages the person reads: Kona's and the system's ("pt-BR" → "pt"). */
const languages = () => [...new Set([currentLanguage(), ...(app.getPreferredSystemLanguages?.() || [])].map((l) => String(l).toLowerCase().split('-')[0]))].sort();
/** What the engine is made from; the saved engine remembers it (engine.bin.key), and one made from something else is rebuilt. */
const recipe = () => ({ format: 2, file: FILE(), ...LISTS, resources: RESOURCES, remote: app.isPackaged ? REMOTE : [], languages: languages(), extra: EXTRA, config: CONFIG, minFilters: MIN_FILTERS });
const keyOf = (r) => crypto.createHash('sha1').update(JSON.stringify(r)).digest('hex');
const COLLAPSE = new Set(['image', 'subFrame', 'media', 'object']);
const WEB = /^https?:/;
// Stand-ins for blocked scripts, images and frames (an empty script, a 1×1 image, a do-nothing Google Analytics):
// the page gets a successful load of something harmless, so it neither breaks nor notices. Chromium refuses a
// redirect to a data: address (ERR_UNSAFE_REDIRECT), so they are served from a scheme of Kona's own, which
// main.js registers before the app is ready. The address carries a token no page can guess: without it a
// page could ask for a stand-in itself and learn that Kona is blocking.
const STUB = { scheme: 'kona-stub', privileges: { standard: true, secure: true, bypassCSP: true, corsEnabled: true, supportFetchAPI: true } };
const stubToken = crypto.randomBytes(12).toString('hex');
const stubs = new Map(); // file name → { body, contentType }, as the engine hands them out

let engine = null; // null until loaded: requests pass meanwhile
let skips = []; // uBlock's $urlskip filters (link-skip.js), saved beside the engine
let gate = () => false; // (webContents, the tab's address) → blocking on there? (session-policy.js)

/* ───────────── The engine: load the saved one, rebuild it daily ───────────── */
async function load() {
  const fresh = FiltersEngine.deserialize(new Uint8Array(await fs.promises.readFile(FILE())));
  fresh.updateEnv(ENV);
  const lines = JSON.parse(await fs.promises.readFile(`${FILE()}.skip`, 'utf8').catch(() => '[]'));
  skips = (Array.isArray(lines) ? lines : []).map(linkSkip.parseSkip).filter(Boolean);
  engine = fresh;
}

let building = null;
function rebuild() {
  building ||= new Promise((resolve) => {
    const made = recipe();
    const child = utilityProcess.fork(path.join(__dirname, 'adblock-build.js'), [], { serviceName: 'Kona ad lists' });
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      building = null;
      try { child.kill(); } catch { /* already gone */ }
      resolve(ok);
    };
    const timeout = setTimeout(() => done(false), 180000);
    child.once('spawn', () => child.postMessage(made));
    child.once('message', async (m) => {
      if (!m.ok) console.warn('adblock: lists not updated:', m.error);
      else {
        if (m.missing.length) console.warn('adblock: lists left out (gone, or no download):', m.missing.join(', '));
        if (m.lists === 'refused') console.warn("adblock: the catalogue of lists in Kona's repository is not one this Kona accepts: its own was used");
        try { await load(); await fs.promises.writeFile(`${made.file}.key`, keyOf(made)); } catch (e) { console.warn('adblock:', e.message); m.ok = false; }
      }
      done(m.ok);
    });
    child.once('exit', () => done(false));
  });
  return building;
}

async function refresh() {
  let age = Infinity;
  try {
    age = Date.now() - (await fs.promises.stat(FILE())).mtimeMs;
    if (!engine) await load();
  } catch { /* nothing saved yet, or saved by another version of the engine: build it */ }
  const key = await fs.promises.readFile(`${FILE()}.key`, 'utf8').catch(() => '');
  // made from other lists (another version of Kona, another language): the saved one serves until the new one is ready
  if (!engine || age > DAY || key !== keyOf(recipe())) await rebuild();
}

let timer = null;
function start() {
  if (timer) return;
  timer = setInterval(() => refresh(), 3600 * 1000); // Kona stays open for days: checks hourly whether a day has passed
  return refresh();
}

/* ───────────── Network ───────────── */
/** The engine's view of a request. Its source is the document that asked for it (not the Referer, which pages can turn off). */
function requestOf(d) {
  let source = d.resourceType === 'mainFrame' ? d.url : '';
  if (!source) {
    try {
      let f = d.frame;
      if (d.resourceType === 'subFrame') f = f?.parent; // the frame being loaded: who embeds it asks
      while (f && !WEB.test(f.url)) f = f.parent; // about:blank and srcdoc frames answer for their parent
      source = f?.url || '';
    } catch { /* the frame is gone */ }
  }
  if (!source) { try { source = d.webContents?.getURL() || ''; } catch { /* tab closed */ } }
  const req = Request.fromRawDetails({ requestId: `${d.id}`, tabId: d.webContentsId, url: d.url, type: d.resourceType || 'other', sourceUrl: source || d.referrer || '' });
  if (req.type === 'other') req.guessTypeOfRequest();
  return req;
}

/** For webRequest.onBeforeRequest: { cancel } or { redirectURL } when the lists have something to say, else null. */
function block(details) {
  if (!engine) return null;
  const req = requestOf(details);
  const { match, redirect, rewrite } = engine.match(req);
  const clean = rewrite && rewrite.url !== details.url ? { redirectURL: rewrite.url } : null; // $removeparam
  // pages themselves are never blocked (that takes a "go on anyway" screen): tracking parameters come off, and then
  // (as in uBlock, on the cleaned address's own request) a tracking redirect is skipped
  if (details.resourceType === 'mainFrame') {
    if (clean) return clean;
    const to = linkSkip.skip(skips, req, !!match, details.id);
    return to ? { redirectURL: to } : null;
  }
  if (redirect) {
    stubs.set(redirect.filename, redirect);
    return { redirectURL: `${STUB.scheme}://${stubToken}/${encodeURIComponent(redirect.filename)}` };
  }
  if (match) {
    // an image or frame that will never arrive: the page side takes its box out of the layout
    if (COLLAPSE.has(details.resourceType)) { try { details.webContents?.send('adblock:collapse', details.url); } catch { /* tab closed */ } }
    return { cancel: true };
  }
  return clean;
}

/** For onHeadersReceived of a page or frame: the lists' extra CSP directives ($csp=…), or undefined. */
const csp = (details) => engine?.getCSPDirectives(requestOf(details));

/* ───────────── Page ───────────── */
// What the lists hide carries a mark (a custom property under a name pages can't guess): the page side tells by
// it which boxes were emptied by the blocker, to collapse them, and which are simply empty.
const MARK = `--k${crypto.randomBytes(6).toString('hex')}`;
function cosmetics(url, opts) {
  const { hostname, domain } = Request.fromRawDetails({ url });
  const r = engine.getCosmeticsFilters({ url, hostname, domain: domain || '', getBaseRules: false, getInjectionRules: false, getExtendedRules: false,
    getRulesFromHostname: false, getRulesFromDOM: false, ...opts });
  r.styles = r.styles.replaceAll('display: none !important;', `display: none !important; ${MARK}: 1;`);
  return r;
}

/**
 * Runs inside the page, in the preload's isolated world (the page can neither see it nor lie to it through
 * hooked DOM functions): applies the lists' procedural filters, which CSS alone can't express.
 * `lib` is @ghostery/adblocker-extended-selectors; each selector hides its matches with an attribute the
 * engine's CSS already knows, or acts on them (:remove(), :remove-attr(), :remove-class()).
 */
function runProcedural(lib, selectors) {
  const hidden = new Map(); // element → the attribute hiding it
  let timer = 0;
  const pass = () => {
    timer = 0;
    const root = document.documentElement;
    if (!root) return;
    const now = new Map();
    for (const s of selectors) {
      let found = [];
      try { found = lib.querySelectorAll(root, s.ast); } catch { continue; }
      for (const el of found) { if (s.directive) lib.handlePseudoDirective(el, s.directive); else now.set(el, s.attribute); }
    }
    for (const [el, attr] of now) if (hidden.get(el) !== attr) { el.setAttribute(attr, ''); hidden.set(el, attr); }
    for (const [el, attr] of hidden) if (!now.has(el)) { el.removeAttribute(attr); hidden.delete(el); }
  };
  // shortcut: the whole document on every change (at most 5 passes a second), narrow it to the changed subtrees if a site with many procedural filters turns slow
  const schedule = () => { timer ||= setTimeout(pass, 200); };
  new MutationObserver(schedule).observe(document, { childList: true, subtree: true, characterData: true });
  schedule();
}

let selectorsLib = null;
function procedural(wc, selectors) {
  selectorsLib ||= fs.readFileSync(path.join(path.dirname(require.resolve('@ghostery/adblocker-extended-selectors/package.json')), 'dist', 'adblocker.umd.min.js'), 'utf8');
  const code = `(() => { const module = { exports: {} }, exports = module.exports;\n${selectorsLib}\n;(${runProcedural})(module.exports, ${JSON.stringify(selectors)}); })()`;
  wc.executeJavaScriptInIsolatedWorld(999, [{ code }]).catch(() => { /* the page moved on */ }); // 999: the preloads' world
}

/**
 * A page's scriptlets as one script. They go together inside a function, as in uBlock Origin: they share
 * helpers and state, and nothing of theirs is left in the page's globals. Each one in a block of its own:
 * several declare the same class, and one that fails must not stop the others. The engine hands the arguments
 * out raw but decodes them as if they were percent-encoded, which throws on a lone "%": that is tolerated here.
 */
const scriptlets = (scripts) => (scripts.length
  ? `(function(){const decodeURIComponent=(s)=>{try{return self.decodeURIComponent(s)}catch(e){return s}};\n${scripts.map((s) => `try{\n${s}\n}catch(e){}`).join('\n')}\n})();`
  : '');

/** What a page gets before its first script runs: { css, script, shield, mark }, or null when blocking is off there. */
function startFor(wc, url) {
  if (!engine || !WEB.test(url) || !gate(wc, url)) return null;
  const r = cosmetics(url, { getBaseRules: true, getInjectionRules: true, getExtendedRules: true, getRulesFromHostname: true });
  if (r.extended.length) procedural(wc, r.extended);
  return { css: r.styles, script: scriptlets(r.scripts), shield: SHIELD_HOSTS, mark: MARK };
}

function stubResponse(url) {
  let name = null;
  try { const u = new URL(url); if (u.host === stubToken) name = decodeURIComponent(u.pathname.slice(1)); } catch { /* not an address */ }
  const stub = stubs.get(name);
  if (!stub) return new Response('', { status: 404 });
  const binary = stub.contentType.endsWith(';base64');
  return new Response(binary ? Buffer.from(stub.body, 'base64') : stub.body,
    { headers: { 'content-type': binary ? stub.contentType.slice(0, -7) : stub.contentType, 'access-control-allow-origin': '*' } });
}

const attached = new WeakSet();
/** The session's page side: the preload and the stand-ins' scheme. */
function attach(ses) {
  if (attached.has(ses)) return;
  attached.add(ses);
  ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-adblock.js') });
  ses.protocol.handle(STUB.scheme, (request) => stubResponse(request.url));
}

function init(gateFn) {
  gate = gateFn;
  // synchronous on purpose: scriptlets only work if they are in place before the page's own scripts
  ipcMain.on('adblock:start', (e, url) => {
    let out = null;
    try { out = startFor(e.sender, String(url)); } catch (err) { console.warn('adblock:', err.message); }
    e.returnValue = out;
  });
  // an AMP page and the page it is a copy of → whether to go there (link-skip.js)
  ipcMain.on('adblock:amp', (e, url, canonical, referrer) => {
    let ok = false;
    try { ok = !!engine && WEB.test(String(url)) && gate(e.sender, String(url)) && linkSkip.deAmp(e.sender.id, url, canonical, referrer); } catch { /* tab closed */ }
    e.returnValue = ok;
  });
  // classes, ids and links that showed up in the page → the generic hiding rules that mention them
  ipcMain.handle('adblock:dom', (e, url, seen) => {
    if (!engine || !seen || !WEB.test(url) || !gate(e.sender, url)) return '';
    return cosmetics(url, { classes: seen.classes, ids: seen.ids, hrefs: seen.hrefs, getRulesFromDOM: true }).styles;
  });
  app.on('web-contents-created', (_e, wc) => {
    if (wc.getType() !== 'webview') return; // tabs
    const on = () => { try { return !!engine && gate(wc, wc.getURL()); } catch { return false; } };
    wc.on('will-navigate', (e, url) => {
      let host = ''; try { host = new URL(e.url || url).hostname; } catch { /* not an address */ }
      if (NAG.test(host) && on()) e.preventDefault();
    });
    // sub-frames have no preload: their scriptlets (an embedded player's ad logic) go in at commit
    wc.on('did-frame-navigate', (_e2, url, _code, _status, isMainFrame, processId, routingId) => {
      if (isMainFrame || !WEB.test(url) || !on()) return;
      const script = scriptlets(cosmetics(url, { getInjectionRules: true, getRulesFromHostname: true }).scripts);
      if (script) webFrameMain.fromId(processId, routingId)?.executeJavaScript(script).catch(() => { /* the frame moved on */ });
    });
  });
}

module.exports = { start, block, csp, attach, init, STUB, EXTRA, CONFIG };
