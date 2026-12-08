'use strict';
// Tracking redirects skipped: a link that goes through a tracker (an affiliate network, an email's click counter, a
// link shortener) and carries the real address goes straight to it, as in uBlock Origin and Brave. Two sources:
// - uBlock's $urlskip filters, from its own lists only (as in uBlock, they need a trusted list). Ghostery's engine
//   drops them, so adblock-build.js sets them apart (urlskipLines) and they are matched here;
// - Brave's debounce rules (brave/adblock-lists, brave-lists/debounce.json, MPL-2.0), shipped with the app in
//   adblock-debounce.json: they decide where pages go, so they change with a release (scripts/adblock-lists.js says when).
const { NetworkFilter, Request } = require('@ghostery/adblocker');
const DEBOUNCE = require('./adblock-debounce.json');

/* ───────────── uBlock Origin's $urlskip (src/js/urlskip.js and static-net-filtering.js, ported) ───────────── */
const OPTION = /([$,])urlskip(?:=([^,]*))?(?=,|$)/;
/** uBlock's own list text → the lines with $urlskip (exceptions too). */
const urlskipLines = (text) => text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('!') && OPTION.test(l));

/** A $urlskip line → { filter, steps, exception }, the filter without the option (the engine matches the rest), or null. */
function parseSkip(line) {
  const m = OPTION.exec(line);
  if (!m) return null;
  const head = line.slice(0, m.index);
  const tail = line.slice(m.index + m[0].length).replace(/^,/, '');
  const rest = m[1] === '$' ? (tail ? `${head}$${tail}` : head) : `${head}${tail ? `,${tail}` : ''}`;
  const filter = NetworkFilter.parse(rest);
  if (!filter) return null;
  const value = (m[2] || '').trim();
  return { filter, value, steps: value ? value.split(/ +/) : [], exception: filter.isException() };
}

/** uBlock's urlSkip(): the address the steps extract from `url`, or undefined. */
function urlSkip(url, blocked, steps) {
  try {
    let redirectBlocked = false;
    let out = url;
    for (const step of steps) {
      const input = out;
      if (step === '#') { const pos = input.indexOf('#'); out = pos !== -1 ? input.slice(pos + 1) : ''; continue; }
      if (step.startsWith('&')) {
        const i = (parseInt(step.slice(1), 10) || 0) - 1;
        if (i < 0) return undefined;
        const params = [...new URL(input).searchParams.keys()];
        if (i >= params.length) return undefined;
        out = decodeURIComponent(params[i]);
        continue;
      }
      if (step === '+https') {
        const s = input.replace(/^https?:\/\//, '');
        if (/^[\w-]:\/\//.test(s)) return undefined;
        out = `https://${s}`;
        continue;
      }
      if (step === '-base64') { out = atob(input); continue; }
      if (step === '-safebase64') { out = atob(input.replace(/[-_]/g, (c) => (c === '-' ? '+' : '/'))); continue; }
      if (step === '-uricomponent') { out = decodeURIComponent(input); continue; }
      if (step === '-blocked') { redirectBlocked = true; continue; }
      if (step.startsWith('/')) {
        const match = new RegExp(step.slice(1, -1)).exec(input);
        if (match === null || match.length <= 1) return undefined;
        out = match[1];
        continue;
      }
      if (step.startsWith('?')) {
        out = new URL(input).searchParams.get(step.slice(1));
        if (out === null) return undefined;
        out = out.replace(/ /g, '%20');
        continue;
      }
      return undefined; // a step this doesn't know
    }
    const final = new URL(out);
    if (final.protocol !== 'https:' && final.protocol !== 'http:') return undefined;
    if (blocked && !redirectBlocked) return undefined;
    return out;
  } catch { return undefined; }
}

/** The address uBlock's rules skip to, or undefined. Exceptions as in uBlock: "@@…$urlskip" undoes them all, "@@…$urlskip=x" that one. */
function ublockSkip(rules, req, blocked) {
  const hits = rules.filter((r) => r.filter.match(req));
  const off = new Set(hits.filter((r) => r.exception).map((r) => r.value));
  if (off.has('')) return undefined;
  for (const r of hits) {
    if (r.exception || off.has(r.value)) continue;
    const out = urlSkip(req.url, blocked, r.steps);
    if (out !== undefined && out !== req.url) return out;
  }
  return undefined;
}

/* ───────────── Brave's debouncing (components/debounce/core/browser/debounce_rule.cc, ported) ───────────── */
const escape = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
/** A Chromium extension match pattern ("*://*.host/path*", only http and https) → a RegExp, or null. */
function matchPattern(p) {
  const m = /^(\*|https?):\/\/(\*|(?:\*\.)?[^/*:]+)(?::(\d+))?(\/.*)$/.exec(p);
  if (!m) return null;
  const [, scheme, host, port, path] = m;
  const h = host === '*' ? '[^/:]+' : host.startsWith('*.') ? `(?:[^/:]+\\.)?${escape(host.slice(2))}` : escape(host);
  // the path part matches the path and the query, as in Chromium
  return new RegExp(`^${scheme === '*' ? 'https?' : scheme}://${h}${port ? `:${port}` : '(?::\\d+)?'}${path.split('*').map(escape).join('.*')}$`, 'i');
}
const site = (host) => Request.fromRawDetails({ url: `https://${host}/` }).domain || '';
const unescapeComponent = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
const naiveHost = (s) => s.replace(/^https?:\/\//i, '').split(/[:/?]/).find(Boolean) || '';

const RULES = DEBOUNCE.map((r) => ({ ...r, include: (r.include || []).map(matchPattern), exclude: (r.exclude || []).map(matchPattern) }))
  .filter((r) => ['redirect', 'base64,redirect', 'regex-path', 'regex-path-template'].includes(r.action)
    && r.include.length && r.include.every(Boolean) && r.exclude.every(Boolean));

/** DebounceRule::Apply: the address one rule takes `url` to, or undefined. */
function applyRule(rule, url) {
  if (rule.exclude.some((re) => re.test(url.href)) || !rule.include.some((re) => re.test(url.href))) return undefined;
  let value = '';
  if (rule.action.startsWith('regex-path')) {
    if (rule.param.length > 200) return undefined;
    let match;
    try { match = new RegExp(rule.param).exec(url.pathname); } catch { return undefined; }
    if (!match || match.length < 2) return undefined;
    const groups = match.slice(1).map((g) => g || '');
    if (rule.action === 'regex-path-template') {
      const t = rule.redirect_url_template || '';
      if (groups.length > 9) return undefined;
      const used = new Set([...t.matchAll(/\$([1-9])/g)].map((x) => +x[1]));
      if (used.size !== groups.length || groups.some((_g, i) => !used.has(i + 1))) return undefined;
      value = groups.reduce((s, g, i) => s.replaceAll(`$${i + 1}`, g), t);
    } else value = groups.join('');
    value = unescapeComponent(value);
  } else {
    const got = url.searchParams.get(rule.param);
    if (got === null) return undefined;
    value = got;
    if (rule.action === 'base64,redirect') {
      if (!/^[\w-]*={0,2}$/.test(value)) return undefined;
      value = Buffer.from(value, 'base64url').toString('utf8');
    }
  }
  let spec = value;
  if (rule.prepend_scheme) {
    if (URL.canParse(spec)) return undefined; // a full address where the rule expects none: an erroneous rule
    spec = `${rule.prepend_scheme}://${value}`;
  }
  if (!URL.canParse(spec)) return undefined;
  const to = new URL(spec);
  if (to.protocol !== 'http:' && to.protocol !== 'https:') return undefined;
  const there = site(to.hostname);
  if (!there || there === site(url.hostname)) return undefined; // never to the same site, nor to a host without one
  if (naiveHost(spec).toLowerCase() !== to.hostname) return undefined;
  return to.href;
}

function braveSkip(href) {
  let url; try { url = new URL(href); } catch { return undefined; }
  for (const rule of RULES) {
    const to = applyRule(rule, url);
    if (to && to !== href) return to;
  }
  return undefined;
}

/* ───────────── Both, for a page about to load ───────────── */
// As Brave does (DebounceTabHelper's redirect chain), a load is not sent to the same address twice: a destination
// that redirects back to the tracker would otherwise loop. A redirect keeps its request's id, so the chain is per id.
const chains = new Map(); // request id → addresses it was sent to
/** Whether `key`'s chain hasn't been to `to` yet (and, if so, now it has). */
function fresh(key, to) {
  const seen = chains.get(key) || new Set();
  if (seen.has(to)) return false;
  chains.delete(key);
  chains.set(key, seen.add(to));
  if (chains.size > 500) chains.delete(chains.keys().next().value);
  return true;
}

/** The address a page's load should go to instead, skipping a tracking redirect, or null. */
function skip(rules, req, blocked, requestId) {
  const to = ublockSkip(rules, req, blocked) || braveSkip(req.url);
  return to && fresh(requestId, to) ? to : null;
}

/* ───────────── AMP (Brave's De-AMP, components/de_amp) ───────────── */
// An AMP page (a stripped copy served for Google's carousel, often from Google's or Cloudflare's servers) names the
// page it is a copy of in <link rel="canonical">: the page side (preload/page-adblock.js) finds both, and this says
// whether to go there. As in Brave: a web address, not the page itself, not the page the person came from, not twice.
const amps = new Map(); // tab id → { from (the AMP copy it left), at }
const same = (a, b) => a.replace(/\/$/, '') === b.replace(/\/$/, '');
function deAmp(tabId, url, canonical, referrer) {
  if (typeof canonical !== 'string' || !URL.canParse(canonical)) return false;
  const to = new URL(canonical);
  if (to.protocol !== 'http:' && to.protocol !== 'https:') return false;
  if (same(to.href, String(url)) || (referrer && same(to.href, String(referrer)))) return false;
  // a new load (the page replaces itself), so the chain is the tab's: if the original sends back to the same AMP copy,
  // it is not left again. shortcut: Brave carries the chain in a header across the loads; here, back on the same AMP
  // copy within 5 s is a loop (a bounce takes a second or two); keep a real chain if a site bounces slower
  const last = amps.get(tabId);
  if (last && same(last.from, String(url)) && Date.now() - last.at < 5000) return false;
  amps.delete(tabId);
  amps.set(tabId, { from: String(url), at: Date.now() });
  if (amps.size > 500) amps.delete(amps.keys().next().value);
  return true;
}

module.exports = { urlskipLines, parseSkip, urlSkip, matchPattern, braveSkip, skip, deAmp };
