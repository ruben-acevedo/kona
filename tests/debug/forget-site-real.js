// AC3d: "Forget this site when I close it", on a real site. Wikipedia (on en.wikipedia.org: a subdomain, so its
// storage is by origin) gets a cookie and localStorage; the tab leaves it; 30 s later both are gone. Example.org,
// without the choice, keeps its own.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-forget-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents, session } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${detail}`); };
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const js = (c) => w.webContents.executeJavaScript(c);
    await sleep(2500);
    await js("settings.sounds = false; settings.siteRules['wikipedia.org'] = { forget: 'on' }; saveSettings(); 0");
    await sleep(500);
    const tab = () => webContents.getAllWebContents().find((x) => x.getType() === 'webview');
    const open = async (url) => { await js(`navigate(active(), ${JSON.stringify(url)}); 0`); await sleep(5000); return tab(); };
    const ses = session.fromPartition('persist:kona');
    const cookie = async (domain, name) => (await ses.cookies.get({ domain })).some((c) => c.name === name);
    const mark = "localStorage.setItem('kona', 'here'); document.cookie = 'kona_test=1; max-age=3600; path=/; domain=' + location.hostname.split('.').slice(-2).join('.'); 0";
    const stored = (t) => t.executeJavaScript("localStorage.getItem('kona')");

    let t = await open('https://example.org/'); await t.executeJavaScript(mark);
    t = await open('https://en.wikipedia.org/wiki/Pineapple'); await t.executeJavaScript(mark);
    check('the site got a cookie and stored data', await cookie('wikipedia.org', 'kona_test') && await stored(t) === 'here');
    await open('https://example.com/'); // the last tab leaves Wikipedia
    await sleep(10000);
    check('within the 30 s, still there (a quick return keeps them)', await cookie('wikipedia.org', 'kona_test'));
    await sleep(24000);
    check("30 s after leaving, the site's cookies are gone", !(await cookie('wikipedia.org', 'kona_test')));
    t = await open('https://en.wikipedia.org/wiki/Pineapple');
    check('and its subdomain\'s stored data', await stored(t) === null, String(await stored(t)));
    check('a site without the choice keeps its own', await cookie('example.org', 'kona_test'));
    console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  } catch (e) { console.log('R error', e.stack); }
  app.exit(0);
});
