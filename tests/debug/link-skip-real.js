// AC3c: tracking redirects skipped and AMP pages left for their originals, on real navigations, with the real lists
// built the way the app builds them. Each case opens an address and reads where the tab ends up, and whether the
// tracker's server was asked for at all (it must not be: the skip happens before the request leaves).
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-skip-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents, session } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${detail}`); };
const WIKI = 'https://en.wikipedia.org/wiki/Pineapple';
const enc = encodeURIComponent;
const CASES = [
  // [what, address opened, where the tab must end up (prefix), a host that must never be asked for]
  ["uBlock's $urlskip (Reddit's email click counter)", `https://click.redditmail.com/CL0/${enc(WIKI)}/1/0a1b2c3d-aaaa/x`, WIKI, 'click.redditmail.com'],
  ["Brave's debounce (an affiliate network's redirect)", `https://t.cfjump.com/1/2?Url=${enc(WIKI)}`, WIKI, 't.cfjump.com'],
  ["Brave's debounce, base64 (ActiveCampaign's email link tracker)", `https://x.lt.acemlna.com/Prod/link-tracker?redirectUrl=${Buffer.from(WIKI).toString('base64url')}`, WIKI, 'x.lt.acemlna.com'],
  ['AMP page → the original (de-AMP)', 'https://www.hindustantimes.com/amp', 'https://www.hindustantimes.com', ''],
  ["Google's AMP viewer → the AMP page → the original", 'https://www.google.com/amp/s/www.hindustantimes.com/amp', 'https://www.hindustantimes.com', 'www.google.com'],
];
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const js = (c) => w.webContents.executeJavaScript(c);
    const bin = path.join(process.env.KONA_USER_DATA, 'adblock', 'engine.bin');
    const t0 = Date.now();
    while (!fs.existsSync(bin) && Date.now() - t0 < 150000) await sleep(500);
    const skips = fs.existsSync(`${bin}.skip`) ? JSON.parse(fs.readFileSync(`${bin}.skip`, 'utf8')).length : 0;
    check("engine built, with uBlock's $urlskip filters set apart", fs.existsSync(bin) && skips > 100, `${(Date.now() - t0) / 1000}s, ${skips} filters`);
    await sleep(2000);
    const asked = new Set();
    session.fromPartition('persist:kona').webRequest.onSendHeaders?.((d) => { try { asked.add(new URL(d.url).hostname); } catch { /* */ } });
    for (const [what, url, end, never] of CASES) {
      asked.clear();
      await js(`navigate(active(), ${JSON.stringify(url)}); 0`);
      await sleep(9000);
      const tab = webContents.getAllWebContents().find((x) => x.getType() === 'webview');
      const at = tab.getURL();
      const back = tab.navigationHistory?.getAllEntries?.().map((e) => e.url) || [];
      check(what, at.startsWith(end) && !/\/amp\b/.test(new URL(at).pathname) && (!never || !asked.has(never)),
        `${at}${never && asked.has(never) ? ` · ${never} was asked for` : ''} · history: ${back.slice(-3).join(' → ')}`);
    }
    console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  } catch (e) { console.log('R error', e.stack); }
  app.exit(0);
});
