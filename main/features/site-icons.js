'use strict';
// Site icons for favorites and the start page (kona-icon:). Before, each one was an <img> straight at the site, so
// every time the new tab page showed, Kona told each favorite's site it was there, from the UI's own session. Now the
// icon is fetched once, without cookies (the same in-memory session as the search suggestions), kept on disk for
// 30 days and served from there. A site with no icon is remembered for a day, so it isn't asked again on every view.
//   kona-icon://site/?o=<origin>&f=<icon the page declared, optional>
const { app, protocol, session } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SCHEME = { scheme: 'kona-icon', privileges: { standard: true, secure: true } };
const KEEP = 30 * 24 * 3600 * 1000;
const NONE_KEEP = 24 * 3600 * 1000;
const MAX_BYTES = 512 * 1024;
const DIR = () => path.join(app.getPath('userData'), 'site-icons');

const httpOrigin = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : null; } catch { return null; } };
const httpsUrl = (u) => { try { return new URL(u).protocol === 'https:' ? u : null; } catch { return null; } };

/** The first candidate that answers with an image: { type, bytes }, or null. */
async function download(candidates) {
  const ses = session.fromPartition('kona-suggest');
  for (const url of candidates) {
    try {
      const res = await ses.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(6000) });
      const type = (res.headers.get('content-type') || '').split(';')[0].trim();
      if (!res.ok || !/^image\//.test(type)) continue;
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length && bytes.length <= MAX_BYTES) return { type, bytes };
    } catch { /* next one */ }
  }
  return null;
}

const pending = new Map(); // one download per origin at a time (the start page asks for the same icon in several places)
async function iconFor(origin, declared) {
  const base = path.join(DIR(), crypto.createHash('sha1').update(origin).digest('hex'));
  try {
    const meta = JSON.parse(await fs.promises.readFile(`${base}.json`, 'utf8'));
    if (Date.now() - meta.at < (meta.type ? KEEP : NONE_KEEP)) return meta.type ? { type: meta.type, bytes: await fs.promises.readFile(base) } : null;
  } catch { /* not kept yet */ }
  if (!pending.has(origin)) {
    pending.set(origin, (async () => {
      const got = await download([`${origin}/apple-touch-icon.png`, declared, `${origin}/favicon.ico`].filter(Boolean));
      await fs.promises.mkdir(DIR(), { recursive: true });
      if (got) await fs.promises.writeFile(base, got.bytes);
      await fs.promises.writeFile(`${base}.json`, JSON.stringify({ at: Date.now(), type: got?.type || null }));
      return got;
    })().finally(() => pending.delete(origin)));
  }
  return pending.get(origin);
}

/** Serves kona-icon: on the UI's session. */
function registerSiteIcons(ses = session.defaultSession) {
  ses.protocol.handle(SCHEME.scheme, async (request) => {
    const q = new URL(request.url).searchParams;
    const origin = httpOrigin(q.get('o') || '');
    if (!origin) return new Response(null, { status: 400 });
    const declared = httpsUrl(q.get('f') || '');
    const icon = await iconFor(origin, declared && httpOrigin(declared) ? declared : null).catch(() => null);
    return icon ? new Response(icon.bytes, { headers: { 'content-type': icon.type, 'cache-control': 'no-store' } }) : new Response(null, { status: 404 });
  });
}

module.exports = { SCHEME, registerSiteIcons, iconFor };
