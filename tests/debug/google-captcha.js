// Diagnostic: does the first Google search on a new profile hit the "I'm not a robot" check?
// KONA_CAP_MODE=typed  → types in the address bar (with suggestions, as the user does) and presses Enter
// KONA_CAP_MODE=direct → opens the search directly, without typing (no suggestions)
// Intentionally runs few searches: many in a row from the same IP actually trigger the check.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-cap-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, webContents, session } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MODE = process.env.KONA_CAP_MODE || 'typed';
const QUERY = process.env.KONA_CAP_QUERY || 'receita de bolo de cenoura';
const START_URL = 'kona://start';
app.whenReady().then(async () => {
  let wc; while (!(wc = BrowserWindow.getAllWindows()[0]?.webContents)) await sleep(50);
  await sleep(3500);
  const js = (c) => wc.executeJavaScript(c);
  const log = (...a) => console.log('R', ...a);
  // records requests made to Google (suggestions and navigation), with headers
  const ses = session.fromPartition('persist:kona');
  const seen = [];
  const watch = (s) => s.webRequest.onSendHeaders({ urls: ['https://*.google.com/*', 'https://suggestqueries.google.com/*'] }, (d) => {
    seen.push({ t: Date.now(), type: d.resourceType, url: d.url.slice(0, 90), h: Object.keys(d.requestHeaders).map((k) => k.toLowerCase()).sort().join(',') });
  });
  watch(ses); watch(session.fromPartition('kona-suggest'));
  await js(`settings.sounds = false; 0`);
  if (MODE === 'typed') {
    await js(`focusAddress(); 0`); await sleep(400);
    for (const ch of QUERY) { wc.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(90); }
    await sleep(600);
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); wc.sendInputEvent({ type: 'char', keyCode: '\r' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
    await sleep(500);
    // if simulated Enter did not reach the field, submit the form as Enter would
    if ((await js(`active().url`)) === START_URL) await js(`document.querySelector('#tabs .tab.active form').requestSubmit(); 0`);
  } else {
    await js(`navigate(active(), searchUrl(${JSON.stringify(QUERY)})); 0`);
  }
  await sleep(1500);
  log('active tab after Enter:', await js(`active().url`));
  let guest; for (let i = 0; i < 80 && !guest; i++) { guest = webContents.getAllWebContents().find((w) => w.getType() === 'webview' && /google\./.test(w.getURL())); await sleep(100); }
  await sleep(5000);
  const url = guest?.getURL() || '(no tab)';
  const text = guest ? await guest.executeJavaScript(`document.body ? document.body.innerText.slice(0, 300) : ''`).catch(() => '') : '';
  const robot = /\/sorry\//.test(url) || /unusual traffic|tráfego incomum|not a robot|não sou um robô/i.test(text);
  log(`mode ${MODE} · robot check: ${robot ? 'YES' : 'no'} · ${url.slice(0, 100)}`);
  const sugg = seen.filter((s) => s.url.includes('suggestqueries'));
  log(`suggestion requests: ${sugg.length}${sugg[0] ? ` · headers: ${sugg[0].h}` : ''}`);
  const nav = seen.find((s) => s.type === 'mainFrame');
  if (nav) log(`navigation: headers: ${nav.h}`);
  log('Google cookies in profile after search:', (await ses.cookies.get({ domain: 'google.com' })).map((c) => c.name).join(', ') || 'none');
  log('cookies in suggestions session:', (await session.fromPartition('kona-suggest').cookies.get({})).length);
  if (robot) log('text:', text.replace(/\s+/g, ' ').slice(0, 160));
  app.exit(0);
});
