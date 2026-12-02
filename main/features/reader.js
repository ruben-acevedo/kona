// Reader mode (like Safari's). Mozilla's Readability (Apache 2.0, Firefox's) runs in a world
// isolated from the page (the site's scripts can't reach it): tells whether the page is an article and builds the clean
// version in a layer over the page (closed shadow DOM). Leaving is instant, without reloading.
// It also reads the article aloud with Windows' voices ("Listen to Page").
const { webContents } = require('electron');
const fs = require('fs');
const { tl } = require('../i18n');
const path = require('path');
const { handleUi } = require('../ipc');

const WORLD = 1999; // isolated world for reader mode only
const dir = path.dirname(require.resolve('@mozilla/readability/package.json'));
const LIB = ['Readability.js', 'Readability-readerable.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
const PAGE = fs.readFileSync(require('../paths').preload('reader-page.js'), 'utf8');

const isTab = (wc) => wc && !wc.isDestroyed() && wc.getType() === 'webview';
async function run(wc, code) {
  if (!isTab(wc)) return null;
  try {
    // the library and the reader go in once per document (the world is recreated on every navigation)
    const ready = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: 'typeof window.__konaReader === "object"' }]);
    if (!ready) await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${LIB}\n;\n${PAGE}\n;0` }]);
    return await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }], true);
  } catch { return null; }
}

/** After each load: tells the UI whether the page is an article. */
function watchReader(contents) {
  const check = async () => {
    const url = contents.getURL();
    if (!/^https?:/i.test(url)) { contents.hostWebContents?.send('reader:state', { id: contents.id, available: false, active: false }); return; }
    const st = await run(contents, '({ available: __konaReader.check(), active: __konaReader.isOpen() })');
    const available = !!st?.available;
    contents.hostWebContents?.send('reader:state', { id: contents.id, available, active: !!st?.active, host: (() => { try { return new URL(url).hostname; } catch { return ''; } })() });
  };
  contents.on('did-stop-loading', check);
  // Esc inside reader mode (the reader reports through the isolated world's console)
  contents.on('console-message', (e) => {
    if ((e.message || '').includes('__kona_reader_closed__')) contents.hostWebContents?.send('reader:state', { id: contents.id, available: true, active: false });
  });
  contents.on('did-navigate-in-page', (_e, _url, isMainFrame) => { if (isMainFrame) setTimeout(check, 600); });
}

function registerReader() {
  const tab = (id) => { const wc = webContents.fromId(Number(id)); return isTab(wc) ? wc : null; };
  const opts = (s) => JSON.stringify(s && typeof s === 'object' ? s : {});
  handleUi('reader:open', async (_e, id, settings) => run(tab(id), `__konaReader.open(${opts({ ...settings, minRead: tl('{n} min read') })})`));
  handleUi('reader:close', async (_e, id) => run(tab(id), '__konaReader.close()'));
  handleUi('reader:apply', async (_e, id, settings) => run(tab(id), `__konaReader.apply(${opts(settings)})`));
  handleUi('reader:speech', async (_e, id, cmd) => {
    if (!['play', 'pause', 'resume', 'stop', 'status'].includes(cmd)) return null;
    return run(tab(id), `__konaReader.speech(${JSON.stringify(cmd)})`);
  });
}

module.exports = { watchReader, registerReader };
