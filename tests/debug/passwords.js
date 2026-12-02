// L4: password manager — save on sign-in (bubble), autofill from dropdown under field, strong password
// on sign-up (auto-saved), "Never" on a site, Settings → Passwords. Does not invoke Windows Hello.
const os = require('os'); const fs = require('fs'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-pw-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'passwords'); fs.mkdirSync(OUT, { recursive: true });
const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><title>t</title></head><body style="font:15px sans-serif;margin:40px">${body}</body></html>`;
const LOGIN = page(`<h1>Sign in</h1><form method="post" action="/welcome"><p><input id="u" name="email" type="email" autocomplete="username" placeholder="Email"></p><p><input id="p" name="password" type="password" autocomplete="current-password" placeholder="Password"></p><button>Sign in</button></form>`);
const SIGNUP = page(`<h1>Create account</h1><form method="post" action="/welcome"><p><input id="u" name="username" placeholder="Username"></p><p><input id="p" type="password" autocomplete="new-password" placeholder="Password"></p><p><input id="p2" type="password" autocomplete="new-password" placeholder="Confirm password"></p><button>Sign up</button></form>`);
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(req.url.startsWith('/welcome') ? page('<h1>Welcome</h1>') : req.url.startsWith('/signup') ? SIGNUP : LOGIN);
});
app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  await sleep(3500);
  wc.on('console-message', (e) => { if (e.level === 'error' || /Uncaught/.test(e.message)) console.log('C error:', e.message); });
  const js = (c) => wc.executeJavaScript(c);
  const log = (...a) => console.log('R', ...a);
  const shot = async (n) => { await sleep(300); fs.writeFileSync(path.join(OUT, n), (await wc.capturePage()).toPNG()); };
  const until = async (c, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(c)) return true; await sleep(150); } return false; };
  const guest = async (prefix) => { for (let i = 0; i < 60; i++) { const g = webContents.getAllWebContents().find((w) => w.getType() === 'webview' && w.getURL().startsWith(prefix)); if (g) return g; await sleep(100); } return null; };
  const clickIn = async (g, sel) => {
    const p = await g.executeJavaScript(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + 20), y: Math.round(r.y + r.height / 2) }; })()`);
    g.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 }); g.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 });
    await sleep(300);
  };
  const typeIn = async (g, sel, text) => { await g.executeJavaScript(`document.querySelector(${JSON.stringify(sel)}).focus(); 0`); for (const ch of text) { g.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(10); } };
  await js(`settings.sounds = false; navigate(active(), ${JSON.stringify(base + '/login')}); 0`);
  let g = await guest(base + '/login'); await sleep(1200); g.focus();

  // 1. sign in → "Save password?" bubble
  await typeIn(g, '#u', 'ruben@example.com'); await typeIn(g, '#p', 'S3cret-pass!');
  g.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); g.sendInputEvent({ type: 'char', keyCode: '\r' }); g.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
  log('bubble appeared:', await until(`document.querySelector('#pw-bubble').classList.contains('show')`), '·', await js(`document.querySelector('#pw-bubble')?.innerText.replace(/\\s+/g, ' ').slice(0, 90)`), '· username:', await js(`document.querySelector('#pwb-user')?.value`));
  await shot('save-bubble.png');
  await js(`document.querySelector('#pw-bubble [data-pwb="save"]').click(); 0`); await sleep(600);
  log('saved:', JSON.stringify((await js(`api.pw.list()`)).entries.map((e) => e.host + ' / ' + e.username)), '· file without plaintext password:', !fs.readFileSync(path.join(process.env.KONA_USER_DATA, 'passwords', 'persist_kona.json'), 'utf8').includes('S3cret'));

  // 2. return to login → dropdown under field → autofill
  await js(`navigate(active(), ${JSON.stringify(base + '/login')}); 0`); await sleep(1500);
  g = await guest(base + '/login'); g.focus();
  await clickIn(g, '#u');
  log('dropdown under field:', await until(`document.querySelector('#pw-suggest').classList.contains('show')`), '·', await js(`[...document.querySelectorAll('#pw-suggest .pw-opt b')].map((b) => b.textContent).join(' | ')`));
  await shot('suggest.png');
  // real mouse click on the window (the page loses focus and regains it, just like a real user)
  const opt = await js(`(() => { const r = document.querySelector('#pw-suggest [data-acc]').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  wc.sendInputEvent({ type: "mouseDown", ...opt, button: "left", clickCount: 1 }); wc.sendInputEvent({ type: "mouseUp", ...opt, button: "left", clickCount: 1 });
  await sleep(1500);
  log('filled:', JSON.stringify(await g.executeJavaScript(`({ u: document.querySelector('#u').value, p: document.querySelector('#p').value === 'S3cret-pass!' })`)), '· dropdown closed and stayed closed:', !(await js(`document.querySelector('#pw-suggest').classList.contains('show')`)));

  // 3. sign up → strong password suggested → auto-saved on submit
  await js(`navigate(active(), ${JSON.stringify(base + '/signup')}); 0`); await sleep(1500);
  g = await guest(base + '/signup'); g.focus();
  await typeIn(g, '#u', 'newuser');
  await clickIn(g, '#p');
  log('suggests strong password:', await until(`!!document.querySelector('#pw-suggest.show [data-gen]')`), '·', await js(`document.querySelector('#pw-suggest .pw-mono')?.textContent`));
  await shot('generate.png');
  await js(`document.querySelector('#pw-suggest [data-gen]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); document.querySelector('#pw-suggest [data-gen]').click(); 0`); await sleep(600);
  log('filled matching password and confirmation:', await g.executeJavaScript(`document.querySelector('#p').value.length >= 15 && document.querySelector('#p').value === document.querySelector('#p2').value`));
  await g.executeJavaScript(`document.querySelector('form').requestSubmit(); 0`);
  await sleep(2500);
  log('auto-saved:', JSON.stringify((await js(`api.pw.list()`)).entries.map((e) => e.username)), '· notice:', await js(`document.querySelector('#toast').textContent`));

  // 4. "Never" on a site: does not prompt again
  await js(`navigate(active(), ${JSON.stringify(base.replace('127.0.0.1', 'localhost') + '/login')}); 0`); await sleep(1500);
  g = await guest(base.replace('127.0.0.1', 'localhost') + '/login'); g.focus();
  await typeIn(g, '#u', 'x@y.com'); await typeIn(g, '#p', 'abc12345');
  await g.executeJavaScript(`document.querySelector('form').requestSubmit(); 0`);
  await until(`document.querySelector('#pw-bubble').classList.contains('show')`);
  await js(`document.querySelector('#pw-bubble [data-pwb="never"]').click(); 0`); await sleep(500);
  await js(`navigate(active(), ${JSON.stringify(base.replace('127.0.0.1', 'localhost') + '/login')}); 0`); await sleep(1500);
  g = await guest(base.replace('127.0.0.1', 'localhost') + '/login'); g.focus();
  await typeIn(g, '#u', 'x@y.com'); await typeIn(g, '#p', 'abc12345');
  await g.executeJavaScript(`document.querySelector('form').requestSubmit(); 0`);
  await sleep(3000);
  log('after "Never", does not ask:', !(await js(`document.querySelector('#pw-bubble').classList.contains('show')`)), '· "never" list:', JSON.stringify((await js(`api.pw.list()`)).never));

  // 5. Settings → Passwords
  await js(`openPasswordSheet(); 0`); await sleep(700);
  log('passwords sheet:', await js(`document.querySelector('#pw-count').textContent + ' · ' + [...document.querySelectorAll('#pw-list .pw-row:not(.never) .sb-row-text')].map((x) => x.innerText.replace(/\\s+/g, ' ')).join(' | ')`));
  await shot('manage.png');

  // 6. Import large CSV (Q3a): a single vault write for the entire file
  const csv = path.join(os.tmpdir(), `kona-pw-import-${process.pid}.csv`);
  fs.writeFileSync(csv, 'name,url,username,password\n' + Array.from({ length: 2000 }, (_, i) => `s${i},https://site${i}.example/,user${i},pass-${i}-xyz`).join('\n'));
  const { dialog } = require('electron');
  const realOpen = dialog.showOpenDialog;
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [csv] });
  const realWrite = fs.writeFileSync; let vaultWrites = 0;
  fs.writeFileSync = function (f, ...rest) { if (String(f).includes(`${path.sep}passwords${path.sep}`)) vaultWrites++; return realWrite.call(this, f, ...rest); };
  const t0 = Date.now();
  const imp = await js(`api.pw.importCsv()`);
  const ms = Date.now() - t0;
  fs.writeFileSync = realWrite; dialog.showOpenDialog = realOpen;
  log('imported 2000 rows:', JSON.stringify(imp), `· vault writes: ${vaultWrites} · ${ms} ms`, '· in the list:', (await js(`api.pw.list()`)).entries.length);
  fs.rmSync(csv, { force: true });
  server.close();
  app.exit(0);
});
