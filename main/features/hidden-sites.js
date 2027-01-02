'use strict';
// Hidden sites: the ones the person chose not to see in search results. The list is a setting of the profile
// (settings.hiddenSites, plus what a private window hides, until it closes); what a page of results and a result
// are is in search-engines.json, not in code. The page side (preload/page-results.js) finds the results and asks
// here, by host, which ones are hidden: the list itself never goes to a page's process.
// Nothing recognised (the engine changed, a catalogue that isn't one): the results show as the engine sent them.
const { ipcMain } = require('electron');
const paths = require('../paths');

/* ───────────── The catalogue ───────────── */
// It holds selectors and plain values only: no code, and no patterns that could be slow to match.
const some = (v, max, ok) => Array.isArray(v) && v.length > 0 && v.length <= max && v.every(ok);
const selector = (v) => typeof v === 'string' && /^[^{}]{1,500}$/.test(v);
const maybe = (v) => v === undefined || selector(v);
const isResult = (r) => !!r && selector(r.item) && selector(r.link) && [r.cite, r.icon, r.name].every(maybe);
const isPage = (p) => !!p && typeof p.path === 'string' && /^\/[\w./-]*$/.test(p.path)
  && !!p.query && typeof p.query === 'object' && Object.values(p.query).every((v) => some(v, 20, (x) => typeof x === 'string')) && some(p.results, 20, isResult) && maybe(p.groups);
const isEngine = (e) => !!e && typeof e.host === 'string' && /^([a-z0-9-]+\.)+([a-z0-9-]+|\*)$/.test(e.host) && some(e.pages, 20, isPage);
/** The catalogue's engines, or null when any part of it has another shape. */
const checkedCatalog = (c) => (some(c?.engines, 20, isEngine) ? c.engines : null);

// what a final .* stands for: the endings Google has (https://www.google.com/supported_domains). Any other may be someone
// else's (google.us.com, google.com.de), whose page could find out which sites are hidden
const ENDINGS = new Set(('com ad ae com.af com.ag al am co.ao com.ar as at com.au az ba com.bd be bf bg com.bh bi bj com.bn com.bo com.br bs bt co.bw by com.bz ca cd cf cg ch '
  + 'ci co.ck cl cm cn com.co co.cr com.cu cv com.cy cz de dj dk dm com.do dz com.ec ee com.eg es com.et fi com.fj fm fr ga ge gg com.gh com.gi gl gm gr '
  + 'com.gt gy com.hk hn hr ht hu co.id ie co.il im co.in iq is it je com.jm jo co.jp co.ke com.kh ki kg co.kr com.kw kz la com.lb li lk co.ls lt lu lv '
  + 'com.ly co.ma md me mg mk ml com.mm mn com.mt mu mv mw com.mx com.my co.mz com.na com.ng com.ni ne nl no com.np nr nu co.nz com.om com.pa com.pe com.pg '
  + 'com.ph com.pk pl pn com.pr ps pt com.py com.qa ro ru rw com.sa com.sb sc se com.sg sh si sk com.sl sn so sm sr st com.sv td tg co.th com.tj tl tm tn '
  + 'to com.tr tt com.tw co.tz com.ua co.ug co.uk com.uy co.uz com.vc co.ve co.vi com.vn vu ws rs co.za co.zm co.zw cat').split(' '));

const HOST = /^(?=.{1,253}$)[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)*$/; // no empty part (a..com), nor one too long

/** deps: { siteOf(host) → site, hiddenSitesFor(wc) → the sites hidden for that tab } */
function createHiddenSites({ siteOf, hiddenSitesFor, catalog = require('./search-engines.json') }) {
  const engines = checkedCatalog(catalog) || [];
  const open = new Map(); // tab → { engine: whose results it shows, click: the last right click on them (page-results.js) }

  function engineOf(url) {
    let u;
    try { u = new URL(url); } catch { return null; }
    if (u.protocol !== 'https:') return null;
    return engines.find(({ host }) => (host.endsWith('.*')
      ? u.hostname.startsWith(host.slice(0, -1)) && ENDINGS.has(u.hostname.slice(host.length - 1))
      : u.hostname === host)) || null;
  }
  // (Google's links go from google.com.br to google.com: in any country it is its own)
  function isOwn({ host: own }, host) {
    const site = siteOf(host);
    if (!own.endsWith('.*')) return site === siteOf(own);
    const [brand, ...ending] = site.split('.');
    return brand === own.split('.').at(-2) && ENDINGS.has(ending.join('.'));
  }

  // synchronous on purpose, both: a result that waited for its answer would show for a moment
  ipcMain.on('results:start', (e, url) => {
    const wc = e.sender, engine = engineOf(url);
    for (const tab of open.keys()) if (tab === wc || tab.isDestroyed()) open.delete(tab);
    if (engine) open.set(wc, { engine });
    e.returnValue = engine?.pages || null;
  });
  ipcMain.on('results:hidden', (e, hosts) => {
    const sites = new Set(hiddenSitesFor(e.sender));
    e.returnValue = Array.isArray(hosts) ? hosts.filter((h) => typeof h === 'string' && sites.has(siteOf(h))) : [];
  });
  // synchronous too: the page's event comes before Chromium's, which opens the menu and reads this
  ipcMain.on('results:clicked', (e, click) => {
    const tab = open.get(e.sender);
    if (tab) tab.click = click;
    e.returnValue = null;
  });

  return {
    attach: (ses) => ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-results.js') }),
    /** The list changed: the open pages of results look again. */
    changed() { for (const wc of open.keys()) if (!wc.isDestroyed()) wc.send('results:changed'); },
    /** The site of the result just right-clicked, or '' (no result, or a link of the engine's own). */
    siteAt(wc) {
      const { engine, click } = open.get(wc) || {};
      if (!engine || engineOf(wc.getURL()) !== engine) return ''; // a page with no https address doesn't say that it took the place of the results
      if (!Array.isArray(click?.hosts) || ![click.link, ...click.hosts].every((h) => typeof h === 'string')) return '';
      const sites = [...new Set(click.hosts.map(siteOf))]; // more than one: sites of the same name, and no telling which
      return sites.length === 1 && !isOwn(engine, click.link) && !isOwn(engine, sites[0]) ? sites[0] : '';
    },
    /** The site of an address typed by the person, or '' when it isn't one. */
    siteFromText(text) {
      const t = String(text ?? '').trim();
      let u;
      try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`); } catch { return ''; }
      if (!/^https?:$/.test(u.protocol) || u.username || !HOST.test(u.hostname)) return ''; // (with a user: an e-mail address)
      if (/^[\d.]+$/.test(u.hostname)) return t.includes(u.hostname) ? u.hostname : ''; // a number, or 192.168, reads as an IP address
      const site = siteOf(u.hostname);
      return site.includes('.') && siteOf(`x.${site}`) === site ? site : ''; // not a word, nor an ending alone (co.uk)
    },
  };
}

module.exports = { createHiddenSites, checkedCatalog };
