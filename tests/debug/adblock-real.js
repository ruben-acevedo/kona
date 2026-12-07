// Ad blocking against the real lists and real sites. Needs internet; screenshots: kona-adblock-*.png in temp.
//   - the lists download and the engine is built (utility process) and saved;
//   - allrecipes (the page Brave uses in its comparison; it runs the Ad-Shield anti-adblock service): ads and
//     trackers blocked, Ad-Shield defused (the page's ad classes stay as the site wrote them, the tab isn't
//     sent to a "turn your blocker off" page), ad slots hidden, no empty boxes left;
//   - other sites that use Ad-Shield, and a few ad-heavy ones, still load and stay where they are;
//   - allowing ads on the site (the padlock panel's rule) turns it all off.
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-adblock-${process.pid}`);
// the main process's decisions, counted per tab host
const ab = require('../../main/security/adblock');
const spy = { blocked: {} };
const block0 = ab.block;
ab.block = (d) => {
  const r = block0(d);
  let h = '?'; try { h = new URL(d.webContents?.getURL()).hostname; } catch { /* no tab */ }
  if (r?.cancel || (r?.redirectURL || '').startsWith('kona-stub:')) spy.blocked[h] = (spy.blocked[h] || 0) + 1;
  return r;
};
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${JSON.stringify(detail)}`); };
const wins = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('index.html'));
const RECIPE = 'https://www.allrecipes.com/cozy-winter-ground-beef-dinners-12132418';
const ONLY = process.env.KONA_ADBLOCK_ONLY || ''; // 'allrecipes' to stop after the first site

app.whenReady().then(async () => {
  const deadline = setTimeout(() => { console.log('R FAIL timed out'); app.exit(1); }, 540000);
  try {
    let w; while (!(w = wins()[0])) await sleep(50);
    const js = (c) => w.webContents.executeJavaScript(c);
    const shot = async (wc, name) => fs.writeFileSync(path.join(os.tmpdir(), `kona-adblock-${name}.png`), (await wc.capturePage()).toPNG());
    await sleep(2000);
    await js('settings.sounds = false; 0');
    const t0 = Date.now();
    const bin = path.join(process.env.KONA_USER_DATA, 'adblock', 'engine.bin');
    while (!fs.existsSync(bin) && Date.now() - t0 < 150000) await sleep(500);
    check('lists downloaded, engine built and saved', fs.existsSync(bin), { seconds: (Date.now() - t0) / 1000, mb: fs.existsSync(bin) ? +(fs.statSync(bin).size / 1e6).toFixed(1) : 0 });
    await sleep(1500);

    const tabOf = () => webContents.getAllWebContents().find((x) => x.getType() === 'webview');
    const open = async (url, ms = 14000) => {
      for (const k of Object.keys(spy.blocked)) delete spy.blocked[k];
      await js(`navigate(active(), ${JSON.stringify(url)}); 0`);
      await sleep(ms);
      return tabOf();
    };
    // the page as the browser really has it (the debugger protocol: a page that hooks its DOM functions can't lie here)
    const real = async (tab) => {
      const dbg = tab.debugger; dbg.attach('1.3');
      try {
        const ev = async (expression) => (await dbg.sendCommand('Runtime.evaluate', { expression, returnByValue: true })).result.value;
        const { root } = await dbg.sendCommand('DOM.getDocument', { depth: -1 });
        const classes = new Set(); let scrambled = 0;
        (function walk(n) { const a = n.attributes || []; const i = a.indexOf('class'); if (i >= 0) for (const c of a[i + 1].split(/\s+/)) { classes.add(c); if (/^[a-z]{8,12}[a-z0-9]{12,}$/.test(c) && /\d/.test(c)) scrambled++; } (n.children || []).forEach(walk); }(root));
        return {
          url: tab.getURL().slice(0, 60),
          adClasses: [...classes].filter((c) => /^mm-ads|^mntl-.*ad|leaderboard/.test(c)).length,
          scrambledClasses: scrambled,
          hooked: await ev("!/native code/.test(Function.prototype.toString.call(Document.prototype.querySelector))"),
          visibleSlots: await ev(`[...document.querySelectorAll('[class*="mm-ads"], [id*="mm-ads"], [class*="leaderboard"], .mntl-sc-block-adslot, .mntl-gpt-adunit')].filter((e) => e.offsetHeight > 0).map((e) => (e.id || e.className).slice(0, 50))`),
          adLabels: await ev(`[...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && /^\\s*(Advertisement|Publicidade|Anúncio)\\s*$/i.test(e.textContent) && e.offsetHeight > 0).length`),
          brokenImages: await ev(`[...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.offsetHeight > 0 && i.src).length`),
          bigFrames: await ev(`[...document.querySelectorAll('iframe')].filter((f) => f.offsetHeight > 40 && f.offsetWidth > 100).map((f) => (f.src || f.id || 'frame').slice(0, 60))`),
        };
      } finally { dbg.detach(); }
    };

    let tab = await open(RECIPE);
    check('found the tab', !!tab);
    const blockedOn = spy.blocked['www.allrecipes.com'] || 0;
    const on = await real(tab);
    console.log('D allrecipes with blocking', JSON.stringify(on));
    check('allrecipes: ads and trackers blocked', blockedOn > 10, { blocked: blockedOn });
    check('allrecipes: still on the page (no "turn your blocker off" redirect)', on.url.startsWith('https://www.allrecipes.com/cozy'), on.url);
    check('allrecipes: Ad-Shield defused (ad classes as the site wrote them, DOM not hooked)', on.adClasses > 0 && on.scrambledClasses === 0 && !on.hooked, { adClasses: on.adClasses, scrambled: on.scrambledClasses, hooked: on.hooked });
    check('allrecipes: no ad slot left visible', on.visibleSlots.length === 0, on.visibleSlots);
    check('allrecipes: no "Advertisement" label, broken image or ad frame left', on.adLabels === 0 && on.brokenImages === 0 && on.bigFrames.length === 0, { labels: on.adLabels, broken: on.brokenImages, frames: on.bigFrames });
    await shot(tab, 'allrecipes-on');

    if (ONLY !== 'allrecipes') {
      // more sites: ones the lists name as Ad-Shield users, the same publisher's other sites, and ad-heavy ones
      for (const url of ['https://www.people.com/', 'https://www.investopedia.com/terms/i/inflation.asp', 'https://tvtropes.org/pmwiki/pmwiki.php/Main/HomePage', 'https://www.bleepingcomputer.com/',
        'https://convertcase.net/', 'https://www.collinsdictionary.com/dictionary/english/pineapple', 'https://dictionary.cambridge.org/dictionary/english/pineapple',
        'https://www.calculatorsoup.com/calculators/math/percentage.php', 'https://exceljet.net/functions/vlookup-function', 'https://9gag.com/',
        'https://www.theverge.com/', 'https://www.uol.com.br/', 'https://www.youtube.com/watch?v=jNQXAC9IVRw']) {
        const host = new URL(url).hostname;
        tab = await open(url, 11000);
        const r = await real(tab).catch((e) => ({ error: e.message }));
        const there = (() => { try { return new URL(tab.getURL()).hostname.split('.').slice(-2).join('.') === host.split('.').slice(-2).join('.'); } catch { return false; } })();
        const text = await tab.executeJavaScript('document.body ? document.body.innerText.length : 0').catch(() => 0);
        check(`${host}: loads and stays (no nag page), DOM not hooked`, there && text > 200 && !r.hooked && !r.scrambledClasses, { url: r.url, text, blocked: Object.values(spy.blocked).reduce((a, b) => a + b, 0), hooked: r.hooked, scrambled: r.scrambledClasses, labels: r.adLabels, broken: r.brokenImages, frames: r.bigFrames });
        await shot(tab, host.replace(/^www\./, '').split('.')[0]);
      }
    }

    // allow ads on the site (what the padlock panel does) and reload
    await js("setSiteRule('allrecipes.com', 'ads', 'allow'); 0");
    await sleep(500);
    tab = await open(RECIPE);
    const blockedOff = spy.blocked['www.allrecipes.com'] || 0;
    const off = await real(tab);
    check('allowed on the site: nothing blocked, slots visible again', blockedOff === 0 && off.visibleSlots.length > 0, { blocked: blockedOff, slots: off.visibleSlots.length });
    await shot(tab, 'allrecipes-off');
  } catch (e) { check('script', false, e.stack); }
  clearTimeout(deadline);
  const fail = results.filter((x) => !x).length;
  console.log(`R ${results.length - fail}/${results.length} passed`);
  app.exit(fail ? 1 : 0);
});
