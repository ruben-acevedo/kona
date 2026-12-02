// O4: Settings → About Kona — "Report a problem" (filled GitHub issue, without actually opening the network:
// it only checks the tab address) and the licenses screen (list, expand, Chromium link).
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-about-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'about'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const check = (ok, msg) => { console.log(ok ? 'OK  ' : 'FAIL ', msg); if (!ok) fails++; };
app.whenReady().then(async () => {
  let win; while (!(win = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = win.webContents;
  await sleep(3000);
  const js = (c) => wc.executeJavaScript(c);
  const shot = async (name) => { win.focus(); await sleep(500); fs.writeFileSync(path.join(OUT, `${name}.png`), (await wc.capturePage()).toPNG()); };

  await js(`openSettings(); 0`); await sleep(800);
  await js(`settingsPage.scrollTo('sobre'); 0`); await sleep(1500);
  const info = await js(`appInfo`);
  console.log('info', JSON.stringify({ os: info.os, arch: info.arch, packaged: info.packaged, chromium: info.chromiumLicenses }));
  check(/^Windows 1[01]/.test(info.os) && /build \d{5}/.test(info.os), `system: ${info.os}`);
  check(!!info.chromiumLicenses, 'Chromium licenses file found');
  check(await js(`!!document.querySelector('#st-main [data-do="report"]') && !!document.querySelector('#st-main [data-do="licenses"]')`), 'buttons in About Kona');
  await shot('about');

  // Report a problem: the new tab goes to the GitHub issue with the environment in the body
  // (navigation is stopped right after so it does not actually open GitHub during the test)
  await js(`document.querySelector('#st-main [data-do="report"]').click(); 0`); await sleep(300);
  const url = await js(`active().url`);
  await js(`active().wv?.stop?.(); 0`);
  const body = decodeURIComponent((url.split('body=')[1] || ''));
  check(url.startsWith('https://github.com/ruben-acevedo/kona/issues/new?body='), 'opens new GitHub issue');
  check(body.includes(`- Kona: ${info.version}`) && body.includes(`Chromium: ${info.chrome}`) && body.includes(info.os), 'body with version, Chromium and Windows');
  console.log('---\n' + body + '\n---');
  await js(`closeTab(active().id); 0`); await sleep(500);

  // Licenses
  await js(`openSettings(); 0`); await sleep(500);
  await js(`document.querySelector('#st-main [data-do="licenses"]').click(); 0`); await sleep(1200);
  const n = await js(`document.querySelectorAll('#lic-list button.lic-head').length`);
  check(n >= 30, `${n} items in licenses list`);
  check(await js(`document.querySelector('#lic-sheet').classList.contains('show')`), 'licenses screen open');
  await shot('licenses');
  await js(`[...document.querySelectorAll('#lic-list button.lic-head')].find((b) => b.textContent.includes('readability')).click(); 0`); await sleep(400);
  const txt = await js(`document.querySelector('#lic-list .lic-item.open .lic-text')?.textContent || ''`);
  check(/Apache License/.test(txt), 'expands and shows text (Readability, Apache)');
  await js(`document.querySelector('#lic-list .lic-item.open').scrollIntoView({ block: 'center' }); 0`);
  await shot('licenses-open');
  // Esc closes
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await sleep(400);
  check(await js(`!document.querySelector('#lic-sheet').classList.contains('show')`), 'Esc closes the screen');
  // Chromium licenses open in a tab
  await js(`openLicenses(); 0`); await sleep(600);
  await js(`document.querySelector('#lic-list [data-lic-open^="file:"]').click(); 0`); await sleep(2500);
  const cu = await js(`active().url`);
  check(/LICENSES\.chromium\.html$/i.test(cu), `Chromium licenses in a tab: ${cu}`);
  await shot('chromium');
  // pt-BR
  await js(`setLanguage('pt-BR'); 0`); await sleep(1000);
  await js(`openSettings(); settingsPage.scrollTo('sobre'); 0`); await sleep(1000);
  await shot('about-pt');
  console.log(fails ? `${fails} failure(s)` : 'all good');
  app.exit(fails ? 1 : 0);
});
