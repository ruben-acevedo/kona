// Audit (AC3): a page must not see Kona's highlights. Paints one the way notes.js does, then asks as the page.
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-hl-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGE = fs.readFileSync(path.join(__dirname, '../../preload/notes-page.js'), 'utf8');
const { COLORS } = require('../../main/features/notes.js');
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(2500);
    for (const [name, url, text] of [['dark', 'https://en.wikipedia.org/wiki/Pineapple', 'tropical plant with an edible fruit']]) {
      await w.webContents.executeJavaScript(`settings.sounds = false; navigate(active(), ${JSON.stringify(url)}); 0`);
      await sleep(6000);
      const tab = webContents.getAllWebContents().find((x) => x.getType() === 'webview');
      if (name === 'dark') tab.executeJavaScript("document.documentElement.classList.remove('skin-theme-clientpref-day', 'skin-theme-clientpref-os'); document.documentElement.classList.add('skin-theme-clientpref-night'); 0");
      await tab.executeJavaScriptInIsolatedWorld(1996, [{ code: `${PAGE}\n;0` }]);
      const missing = await tab.executeJavaScriptInIsolatedWorld(1996, [{ code: `__konaNotes.paint(${JSON.stringify([{ id: 'a', text, before: '', after: '', color: 'yellow', note: true }])}, ${JSON.stringify(COLORS)})` }]);
      await tab.executeJavaScriptInIsolatedWorld(1996, [{ code: '__konaNotes.show("a")' }]);
      await sleep(1500);
      const seen = await tab.executeJavaScript(`JSON.stringify({ registry: [...CSS.highlights.keys()], layers: [...document.documentElement.children].filter((e) => e.tagName.startsWith('K-')).map((e) => ({ tag: e.tagName.length, shadow: e.shadowRoot, text: e.textContent, html: e.innerHTML })), found: ${JSON.stringify(text)} })`);
      const diag = await tab.executeJavaScriptInIsolatedWorld(1996, [{ code: `JSON.stringify({ rect: __konaNotes.rect('a'), kids: [...document.documentElement.children].map((e) => e.tagName) })` }]);
      console.log('R diag', diag);
      console.log('R', name, 'missing:', JSON.stringify(missing), 'page sees:', seen);
      fs.writeFileSync(path.join(os.tmpdir(), `kona-hl-${name}.png`), (await tab.capturePage()).toPNG());
    }
    console.log('R shots in', os.tmpdir());
  } catch (e) { console.log('R error', e.stack); }
  app.exit(0);
});
