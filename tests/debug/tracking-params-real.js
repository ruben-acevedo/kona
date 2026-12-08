// AC3a: tracking parameters come off real navigations, with the real lists built the way the app builds them.
// Opens real pages with Brave's tracking parameters (and ones that must stay) and reads the address the tab ends on.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-qp-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${detail}`); };
const CASES = [
  // [address opened, parameters that must be gone, parameters that must stay]
  ['https://en.wikipedia.org/wiki/Pineapple?fbclid=a1&gclid=b2&irclickid=c3&mc_eid=d4&_hsenc=e5&oldid=1', ['fbclid', 'gclid', 'irclickid', 'mc_eid', '_hsenc'], ['oldid']],
  ['https://en.wikipedia.org/wiki/Pineapple?msclkid=a1&dclid=b2&syclid=c3&__s=d4&mkt_tok=e5&action=view', ['msclkid', 'dclid', 'syclid', '__s', 'mkt_tok'], ['action']],
];
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const js = (c) => w.webContents.executeJavaScript(c);
    const bin = path.join(process.env.KONA_USER_DATA, 'adblock', 'engine.bin');
    const t0 = Date.now();
    while (!fs.existsSync(bin) && Date.now() - t0 < 150000) await sleep(500);
    check('engine built', fs.existsSync(bin), `${(Date.now() - t0) / 1000}s`);
    await sleep(2000);
    for (const [url, gone, kept] of CASES) {
      await js(`navigate(active(), ${JSON.stringify(url)}); 0`);
      await sleep(6000);
      const tab = webContents.getAllWebContents().find((x) => x.getType() === 'webview');
      const q = new URL(tab.getURL()).searchParams;
      const left = gone.filter((p) => q.has(p));
      const lost = kept.filter((p) => !q.has(p));
      check(`tracking parameters off, the page's own kept (${gone.join(', ')})`, !left.length && !lost.length, `${tab.getURL()}${left.length ? ` · left: ${left}` : ''}${lost.length ? ` · lost: ${lost}` : ''}`);
    }
    console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  } catch (e) { console.log('R error', e.stack); }
  app.exit(0);
});
