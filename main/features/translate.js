// Page translation (like Chrome's), with Google Translate. The text only goes to Google when the person
// asks (the Translate button, the menu, or "Always translate" for that language). The page side
// (preload/translate-page.js) runs in an isolated world and hands out the text as HTML pieces, so links and
// bold land in the right place of the translated sentence.
const { net, webContents } = require('electron');
const fs = require('fs');
const { handleUi } = require('../ipc');

const WORLD = 1998; // isolated world for translation only (reader mode uses 1999)
const PAGE = fs.readFileSync(require('../paths').preload('translate-page.js'), 'utf8');
// shortcut: Google's free web endpoint (the one browser extensions use), not the paid Cloud API; if it starts
// refusing, switch to the Cloud Translation API with a key, as Safe Browsing does.
const ENDPOINT = 'https://translate.googleapis.com/translate_a/t';
const CHUNK = 4500; // characters per request
const PARALLEL = 4;

const isTab = (wc) => wc && !wc.isDestroyed() && wc.getType() === 'webview';
const translated = new Map(); // webContents id → target language, while the page is translated
const sources = new Map(); // webContents id → source language ('auto' when the page doesn't say)

async function run(wc, code) {
  if (!isTab(wc)) return null;
  try {
    const ready = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: 'typeof window.__konaTranslate === "object"' }]);
    if (!ready) await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${PAGE}\n;0` }]);
    return await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }], true);
  } catch { return null; }
}

/** Splits the pieces into requests of up to CHUNK characters (a longer piece goes alone). */
function chunks(pieces) {
  const out = [];
  let cur = [], size = 0;
  pieces.forEach((p, i) => {
    if (cur.length && size + p.length > CHUNK) { out.push(cur); cur = []; size = 0; }
    cur.push(i); size += p.length;
  });
  if (cur.length) out.push(cur);
  return out;
}

/** One request: the answer is a list, with a string per piece (or [text, detected language] in text mode). */
async function request(texts, from, to, fetcher = net.fetch) {
  const body = new URLSearchParams();
  for (const t of texts) body.append('q', t);
  const url = `${ENDPOINT}?client=gtx&format=html&sl=${encodeURIComponent(from || 'auto')}&tl=${encodeURIComponent(to)}`;
  const res = await fetcher(url, { method: 'POST', body: body.toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, credentials: 'omit', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`translate ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : [data];
  return list.map((x) => (Array.isArray(x) ? x[0] : x));
}

/** Translates all the pieces, PARALLEL requests at a time. */
async function translateAll(pieces, from, to, fetcher) {
  const results = new Array(pieces.length);
  const queue = chunks(pieces);
  let failed = null;
  const worker = async () => {
    for (let idx; (idx = queue.shift());) {
      try {
        const out = await request(idx.map((i) => pieces[i]), from, to, fetcher);
        idx.forEach((i, k) => { results[i] = typeof out[k] === 'string' ? out[k] : undefined; });
      } catch (e) { failed = e; }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  if (failed && !results.some((r) => typeof r === 'string')) throw failed;
  return results;
}

/** One pass over the page: what isn't translated yet. Returns false if the network failed. */
async function pass(wc, from, to, fetcher) {
  for (let round = 0; round < 20; round++) { // a page with a lot of text comes in several rounds
    const pieces = await run(wc, '__konaTranslate.collect()');
    if (!Array.isArray(pieces) || !pieces.length) return true;
    let results;
    try { results = await translateAll(pieces, from, to, fetcher); } catch { return false; }
    if (translated.get(wc.id) !== to) return true; // "Show original" or another language meanwhile
    await run(wc, `__konaTranslate.apply(${JSON.stringify(results)})`);
  }
  return true;
}

/** After each load: the language the page declares (empty if it doesn't say), for the UI's icon. */
function watchTranslate(contents) {
  const report = async () => {
    translated.delete(contents.id);
    const url = contents.getURL();
    const lang = /^https?:/i.test(url) ? (await run(contents, '__konaTranslate.lang()')) || '' : null;
    contents.hostWebContents?.send('translate:state', { id: contents.id, lang, web: lang !== null, active: false });
  };
  contents.on('did-stop-loading', () => { if (!translated.has(contents.id)) report(); });
  contents.on('did-navigate', () => translated.delete(contents.id));
  // the page added text while translated: another pass
  contents.on('console-message', (e) => {
    if (!(e.message || '').includes('__kona_translate_more__')) return;
    const to = translated.get(contents.id);
    if (to) pass(contents, sources.get(contents.id), to);
  });
  contents.once('destroyed', () => translated.delete(contents.id));
}

function registerTranslate({ fetcher } = {}) {
  const tab = (id) => { const wc = webContents.fromId(Number(id)); return isTab(wc) ? wc : null; };
  const code = (s) => typeof s === 'string' && /^[a-z]{2,3}(-[a-z0-9]{2,4})?$/i.test(s);
  handleUi('translate:run', async (_e, id, from, to) => {
    const wc = tab(id);
    if (!wc || !code(to)) return { ok: false, error: 'invalid' };
    if (translated.has(wc.id)) await run(wc, '__konaTranslate.restore()'); // another language: from the original
    const src = code(from) ? from : 'auto';
    translated.set(wc.id, to); sources.set(wc.id, src);
    const ok = await pass(wc, src, to, fetcher);
    if (!ok) { await run(wc, '__konaTranslate.restore()'); translated.delete(wc.id); return { ok: false, error: 'network' }; }
    return { ok: translated.get(wc.id) === to };
  });
  handleUi('translate:restore', async (_e, id) => {
    const wc = tab(id);
    if (!wc) return false;
    translated.delete(wc.id);
    return !!(await run(wc, '__konaTranslate.restore()'));
  });
}

module.exports = { watchTranslate, registerTranslate, chunks, request };
