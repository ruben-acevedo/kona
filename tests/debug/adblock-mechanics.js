// Each ad blocking mechanism on its own, with a small engine made of known test filters (not the real
// lists, which change every day) against pages served from this computer ("localhost" is the site, 127.0.0.1
// plays the third party). Needs internet only for uBlock's scriptlets.
//   scriptlets and site CSS in place before the page is parsed · generic CSS as classes appear · procedural
//   filters · $removeparam on navigations · redirect resources · blocked images collapsed · scriptlets in
//   sub-frames · boxes left empty collapsed · Ad-Shield's loader never runs nor fires events, whatever server it comes from, and its "turn
//   your blocker off" navigation is stopped · off per site. The page has a strict CSP: nothing here may
//   depend on what a site allows.
const os = require('os'); const path = require('path'); const fs = require('fs');
const { execFileSync } = require('child_process');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-adblock-mech-${process.pid}`);
const FILTERS = `
localhost##+js(set-constant, konaConst, 42)
127.0.0.1##+js(set-constant, konaFrame, 7)
localhost##.kona-site
##.kona-generic
localhost##h1:has-text(Example)
localhost##.kona-remove:remove()
/blocked.png$image
/noop.js$script,redirect=noopjs
||localhost^$removeparam=kona_track
`;
// The page as an Ad-Shield site serves it: the loader's tag, from a server no list knows
const PAGE = (other) => `<!doctype html><html><head><title>t</title><script>window.__atParse = window.konaConst;</script>
<script async data-sdk="wp-ls/1" data-cfasync="false" nowprocket src="${other}/loader.js" onerror="window.__parsed = 'error'" onload="window.__parsed = 'load'"></script>
<script nowprocket>window.__plainInline = 1;</script></head>
<body><h1>Example title</h1><p class="kona-site">site</p><p class="kona-keep">keep</p></body></html>`;
const server = require('http').createServer((req, res) => {
  if (req.url.startsWith('/frame')) { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><title>f</title><p>frame</p>'); return; }
  if (req.url.includes('loader')) { res.setHeader('content-type', 'text/javascript'); res.end('window.__loaderRan = 1;'); return; }
  if (req.url.endsWith('.png') || req.url.endsWith('.js')) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', 'text/html');
  // no eval, no inline styles, and only this computer as a source: stand-ins, scriptlets and CSS must get through anyway
  res.setHeader('content-security-policy', `default-src 'self' http://127.0.0.1:${PORT}; script-src 'self' 'unsafe-inline' blob: http://127.0.0.1:${PORT} https://html-load.com; style-src 'self'`);
  res.end(PAGE(`http://127.0.0.1:${PORT}`));
}).listen(0);
const PORT = server.address().port;
const SITE = `http://localhost:${PORT}`; const OTHER = `http://127.0.0.1:${PORT}`;
// the engine has to be on disk before Kona starts: the scriptlets come over a synchronous download
const resources = execFileSync(process.execPath, ['-e', "fetch('https://raw.githubusercontent.com/ghostery/adblocker/master/packages/adblocker/assets/ublock-origin/resources.json').then((r) => r.text()).then((t) => process.stdout.write(t))"],
  { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, maxBuffer: 64e6, encoding: 'utf8' });
const { FiltersEngine } = require('@ghostery/adblocker');
const engine = FiltersEngine.parse(FILTERS, { loadExtendedSelectors: true, loadPreprocessors: true });
engine.updateResources(resources, `${resources.length}`);
fs.mkdirSync(path.join(process.env.KONA_USER_DATA, 'adblock'), { recursive: true });
fs.writeFileSync(path.join(process.env.KONA_USER_DATA, 'adblock', 'engine.bin'), engine.serialize());

// the engine stays the one seeded above: the build with the real lists is left out
const { ipcMain, utilityProcess } = require('electron');
const fork0 = utilityProcess.fork.bind(utilityProcess);
utilityProcess.fork = (file, ...rest) => {
  if (!/adblock-build/.test(file)) return fork0(file, ...rest);
  const child = Object.assign(new (require('events'))(), { postMessage() {}, kill() {} });
  setImmediate(() => child.emit('exit'));
  return child;
};
// one more script handed to the page's start, to record how far the page was when it ran
const on0 = ipcMain.on.bind(ipcMain);
ipcMain.on = (ch, fn) => on0(ch, ch !== 'adblock:start' ? fn : (e, url) => {
  const probe = { sender: e.sender, returnValue: undefined };
  fn(probe, url);
  if (probe.returnValue) probe.returnValue.script += ";window.__konaWhen = document.readyState + ' head:' + (document.head ? document.head.childElementCount : 'none') + ' body:' + !!document.body + ' const:' + window.konaConst";
  e.returnValue = probe.returnValue;
});
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${JSON.stringify(detail)}`); };
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));

app.whenReady().then(async () => {
  const deadline = setTimeout(() => { console.log('R FAIL timed out'); app.exit(1); }, 150000);
  try {
    let w; while (!(w = wins()[0])) await sleep(50);
    const js = (c) => w.webContents.executeJavaScript(c);
    await sleep(2500);
    await js('settings.sounds = false; 0');
    const tabOf = () => webContents.getAllWebContents().find((x) => x.getType() === 'webview');
    const open = async (url, ms = 5000) => { await js(`navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(ms); return tabOf(); };

    let tab = await open(`${SITE}/?kona_track=1&keep=2`);
    const page = (c) => tab.executeJavaScript(c);
    check('$removeparam: the tracking parameter is gone from the address, the rest stays', tab.getURL() === `${SITE}/?keep=2`, tab.getURL());
    const when = await page('window.__konaWhen');
    check('scriptlets run before the page is parsed', when === 'loading head:none body:false const:42' || when === 'loading head:0 body:false const:42', when);
    check('the page\'s own first script already sees what the scriptlet set', await page('window.__atParse') === 42, await page('window.__atParse'));
    check('procedural filter (:has-text) hides its match', await page("getComputedStyle(document.querySelector('h1')).display") === 'none');
    // things added after load: a site rule, a generic rule, a procedural :remove(), a blocked image, a redirected script, a frame
    await page(`(() => {
      const add = (html) => document.body.insertAdjacentHTML('beforeend', html);
      add('<div class="kona-generic">generic</div><div class="kona-remove">remove</div>');
      add('<img id="blocked" width="50" height="50" src="${OTHER}/blocked.png"><img id="broken" width="50" height="50" src="${OTHER}/other.png">');
      const s = document.createElement('script'); s.src = '${OTHER}/noop.js'; s.onload = () => { window.__noop = 'load'; }; s.onerror = () => { window.__noop = 'error'; }; document.body.append(s);
      const f = document.createElement('iframe'); f.id = 'frame'; f.src = '${OTHER}/frame'; document.body.append(f);
    })()`);
    await sleep(3500);
    const st = await page(`(() => { const d = (s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).display : 'gone'; };
      return { site: d('.kona-site'), generic: d('.kona-generic'), remove: d('.kona-remove'), keep: d('.kona-keep'), blocked: d('#blocked'), broken: d('#broken'), noop: window.__noop }; })()`);
    check('site CSS hides', st.site === 'none', st);
    check('generic CSS arrives once the class shows up in the page', st.generic === 'none');
    check('procedural :remove() takes the element out', st.remove === 'gone');
    check('untouched elements stay', st.keep === 'block' && st.broken !== 'none');
    check('a blocked image is collapsed', st.blocked === 'none');
    check('redirect resource: the script "loads" as a harmless stand-in', st.noop === 'load');
    const frame = tab.mainFrame.frames.find((f) => f.url.startsWith(OTHER));
    check('scriptlets reach sub-frames', !!frame && await frame.executeJavaScript('window.konaFrame') === 7, frame?.url);

    // the boxes left empty: what held only something hidden or blocked (with its label or title) goes, and so does
    // an empty box named like an ad slot; whatever shows something of the page's stays
    await page(`(() => {
      document.body.insertAdjacentHTML('beforeend', '<main id="cases">'
        + '<div id="c-label" data-h="100"><span>Advertisement</span><div><div class="kona-generic">ad</div></div></div>'
        + '<div id="c-real"><p>A paragraph of the page, which people came here to read.</p><div class="kona-generic">ad</div></div>'
        + '<section id="c-title" data-h="120"><h2>Veja também</h2><div class="kona-site">ad</div></section>'
        + '<nav id="c-nav"><a href="/a">Home page</a><div class="kona-generic">ad</div></nav>'
        + '<div id="c-image" data-h="100"><img width="50" height="50" src="${OTHER}/blocked.png?box"></div>'
        + '<div id="c-named" class="ad-slot" data-h="90"></div><div id="c-data" data-type="ad_network" data-h="90"></div>'
        + '<div id="c-plain" data-h="90"></div><div id="c-hash" class="sc-e1dfp2" data-h="90"></div>'
        + '<bidding-unit id="c-unit" class="ad_cs_1_728_90" data-h="90"></bidding-unit><x-widget id="c-widget" data-h="90"></x-widget>'
        + '<div id="c-later" class="adBox" data-h="90"></div></main>');
      for (const e of document.querySelectorAll('bidding-unit, x-widget')) e.style.display = 'block';
      for (const e of document.querySelectorAll('[data-h]')) e.style.minHeight = e.dataset.h + 'px'; // the page's CSP allows no inline styles
    })()`);
    await sleep(2500);
    const shown = () => page("Object.fromEntries([...document.querySelectorAll('#cases > *')].map((e) => [e.id.slice(2), e.getBoundingClientRect().height > 0]))");
    const boxes = await shown();
    check('boxes left with nothing but a label, a title or a blocked image are collapsed', !boxes.label && !boxes.title && !boxes.image, boxes);
    check('empty boxes named like an ad slot are collapsed', !boxes.named && !boxes.data && !boxes.unit && !boxes.later, boxes);
    check('boxes with text or links of the page stay, and so do empty boxes that are not ad slots', boxes.real && boxes.nav && boxes.plain && boxes.hash && boxes.widget, boxes);
    await page("document.querySelector('#c-later').insertAdjacentHTML('beforeend', '<p>The page put its own content here after all, and it has to be seen.</p>'); 0");
    await sleep(1500);
    check('a collapsed box the page then fills is shown again', (await shown()).later === true);

    // Ad-Shield, as the page was served: the loader in the HTML never ran and nobody heard of it
    const served = await page("({ loader: window.__loaderRan, events: window.__parsed, plainInline: window.__plainInline, off: localStorage.getItem(location.host + '_fa_' + btoa('cache_is_blocking_ads')) })");
    check('Ad-Shield loader in the HTML: never runs, no event, its own switch set (an ordinary inline script does run)',
      served.loader === undefined && served.events === undefined && served.plainInline === 1 && served.off === 'false', served);
    // and as the site's code adds it later: a loader tag from an unknown server, and one from a known server
    await page(`(() => {
      const add = (tag, attrs, src) => { const e = document.createElement('script'); for (const a of attrs) e.setAttribute(a, '');
        e.setAttribute('onload', 'window.' + tag + ' = "load"'); e.setAttribute('onerror', 'window.' + tag + ' = "error"');
        e.addEventListener('load', () => { window[tag + 'L'] = 'load'; }); e.addEventListener('error', () => { window[tag + 'L'] = 'error'; });
        e.src = src; document.head.appendChild(e); };
      add('__unknown', ['async', 'data-sdk', 'data-cfasync', 'nowprocket'], '${OTHER}/loader.min.js');
      add('__known', [], 'https://html-load.com/_default-app.bundle/x.js');
      add('__plain', [], URL.createObjectURL(new Blob(['window.__plainRan = 1;'], { type: 'text/javascript' })));
    })()`);
    await sleep(2500);
    const sh = await page(`(() => { const o = { loader: window.__loaderRan, plainRan: window.__plainRan };
      for (const k of ['__unknown', '__known', '__plain']) o[k] = [window[k], window[k + 'L']].join(); return o; })()`);
    check('Ad-Shield loader added by code (unknown or known server): never runs, no event', sh.loader === undefined && sh.__unknown === ',' && sh.__known === ',', sh);
    check('an ordinary script added by code runs and reports its load', sh.plainRan === 1 && sh.__plain === 'load,load', sh.__plain);
    await page("location.href = 'https://report.error-report.com/modal?eventId=x'; 0");
    await sleep(2500);
    check('Ad-Shield nag navigation stopped', tab.getURL().startsWith(SITE), tab.getURL());

    // off for the site: nothing of the above happens
    await js("setSiteRule('localhost', 'ads', 'allow'); 0");
    await sleep(500);
    tab = await open(`${SITE}/?kona_track=1&keep=2`);
    const off = await tab.executeJavaScript("({ url: location.href, when: window.__konaWhen, c: window.konaConst, h1: getComputedStyle(document.querySelector('h1')).display })");
    check('allowed on the site: no rewrite, no scriptlets, no hiding', off.url.includes('kona_track=1') && off.when === undefined && off.c === undefined && off.h1 !== 'none', off);
  } catch (e) { check('script', false, e.stack); }
  clearTimeout(deadline);
  const fail = results.filter((x) => !x).length;
  console.log(`R ${results.length - fail}/${results.length} passed`);
  app.exit(fail ? 1 : 0);
});
