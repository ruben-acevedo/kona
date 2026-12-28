// site-suffixes/01: loja.com.co and banco.com.co are two sites (the old short list joined them as "com.co").
// Saved password, per-site setting and "Forget this site when I close it", with local pages on those names.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-suffixes-${process.pid}`);
const { app, BrowserWindow, dialog, session, webContents } = require('electron');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP *.com.co 127.0.0.1, MAP com.co 127.0.0.1');
require('../../main/main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(!!ok); console.log('R', ok ? 'PASS' : 'FAIL', name, detail === '' ? '' : `· ${detail}`); };
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(req.url === '/js' ? "<title>no js</title><script>document.title = 'JS-RAN'</script>"
    : '<title>login</title><form style="margin:40px"><input id="u" name="email" type="email" autocomplete="username"><input id="p" type="password" autocomplete="current-password"></form>');
});
setTimeout(() => { console.log('R error: took over 120 s'); app.exit(1); }, 120000);
app.whenReady().then(async () => {
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const at = (host, p = '/') => `http://${host}:${port}${p}`;
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    const js = (c) => w.webContents.executeJavaScript(c);
    const open = async (url) => {
      await js(`navigate(active(), ${JSON.stringify(url)}); 0`);
      for (let i = 0; i < 50; i++) {
        await sleep(100);
        const g = webContents.getAllWebContents().find((x) => x.getType() === 'webview' && x.getURL() === url && !x.isLoading());
        if (g) { await sleep(500); return g; }
      }
      throw new Error(`${url} did not open`);
    };
    await js('settings.sounds = false; saveSettings(); 0');

    // ── Password: saved on banco.com.co ──
    const csv = path.join(os.tmpdir(), `kona-suffixes-${process.pid}.csv`);
    fs.writeFileSync(csv, `url,username,password\n${at('banco.com.co')},ana,s3cret-Pass`);
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [csv] });
    await js('api.pw.importCsv()'); fs.rmSync(csv, { force: true });
    const offered = async (host) => {
      const g = await open(at(host));
      g.focus();
      const p = await g.executeJavaScript("(() => { const r = document.querySelector('#u').getBoundingClientRect(); return { x: Math.round(r.x + 20), y: Math.round(r.y + r.height / 2) }; })()");
      for (const type of ['mouseDown', 'mouseUp']) g.sendInputEvent({ type, ...p, button: 'left', clickCount: 1 });
      await sleep(1200);
      return js("document.querySelector('#pw-suggest')?.classList.contains('show') ? document.querySelectorAll('#pw-suggest [data-acc]').length : 0");
    };
    check('password offered on the site it was saved on', await offered('banco.com.co') === 1);
    check('and on its subdomain', await offered('a.banco.com.co') === 1);
    check('password NOT offered on loja.com.co', await offered('loja.com.co') === 0);

    // ── Per-site setting: JavaScript blocked on loja.com.co ──
    const shopKey = await js(`api.siteKey(${JSON.stringify(at('a.loja.com.co'))})`);
    check('the setting is kept under loja.com.co', shopKey === 'loja.com.co', shopKey);
    await js(`setSiteRule(${JSON.stringify(shopKey)}, 'js', 'block'); 0`); await sleep(400);
    const title = async (host) => (await open(at(host, '/js'))).getTitle();
    check('JavaScript blocked on loja.com.co', await title('loja.com.co') === 'no js');
    check('and on its subdomain', await title('a.loja.com.co') === 'no js');
    check('JavaScript still runs on banco.com.co', await title('banco.com.co') === 'JS-RAN');
    await js(`setSiteRule(${JSON.stringify(shopKey)}, 'js', ''); 0`);

    await js("setSiteRule('my_app.com.co', 'js', 'block'); 0"); await sleep(400);
    check('and blocked on a name with an underscore', await title('my_app.com.co') === 'no js');

    // ── Forget: only loja.com.co, and com.co (a suffix open as a site) without its www ──
    await js(`setSiteRule(${JSON.stringify(shopKey)}, 'forget', 'on'); setSiteRule('com.co', 'forget', 'on'); 0`); await sleep(400);
    const ses = session.fromPartition('persist:kona');
    const mark = "localStorage.setItem('kona', 'here'); document.cookie = 'kona_test=1; max-age=3600; path=/'; 0";
    const cookie = async (host) => (await ses.cookies.get({ url: at(host) })).some((c) => c.name === 'kona_test');
    for (const host of ['banco.com.co', 'www.com.co', 'com.co', 'loja.com.co']) await (await open(at(host))).executeJavaScript(mark);
    check('the sites got a cookie', await cookie('banco.com.co') && await cookie('loja.com.co') && await cookie('com.co') && await cookie('www.com.co'));
    await open(`http://127.0.0.1:${port}/`);
    await sleep(32000); // the 30 s Kona waits before forgetting
    check('loja.com.co was forgotten', !(await cookie('loja.com.co')));
    check('banco.com.co kept its cookie', await cookie('banco.com.co'));
    const stored = async (host) => (await open(at(host))).executeJavaScript("localStorage.getItem('kona')");
    check('and its stored data', await stored('banco.com.co') === 'here');
    check('com.co was forgotten', !(await cookie('com.co')) && await stored('com.co') === null);
    check('www.com.co, another site, kept its data', await cookie('www.com.co') && await stored('www.com.co') === 'here');
    check('loja.com.co lost its stored data', await stored('loja.com.co') === null);
    console.log('R', `${results.filter(Boolean).length}/${results.length} passed`);
  } catch (e) { results.push(false); console.log('R error', e.stack); }
  server.close();
  app.exit(results.every(Boolean) ? 0 : 1);
});
