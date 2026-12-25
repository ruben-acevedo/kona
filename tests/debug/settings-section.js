// Settings opened at a section, for the first time in the window: the page must scroll to it, even though
// answers arriving from the main process (version, updates, lists) repaint the page during the smooth scroll.
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-settings-section-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const js = (c) => w.webContents.executeJavaScript(c, true);
  const at = async (id) => js(`(() => { const s = $('#st-scroll'), max = s.scrollHeight - s.clientHeight, want = Math.round(Math.min(max, $('#st-${id}').offsetTop - 12));
    return (Math.abs(s.scrollTop - want) <= 2 ? 'OK' : 'WRONG') + ' at ' + Math.round(s.scrollTop) + ', section at ' + want + ', menu: ' + $('.st-nav-item.on')?.dataset.go; })()`);
  for (const id of ['desempenho', 'privacidade', 'sobre']) {
    w.webContents.reload(); // the first opening again
    await sleep(3000);
    await js(`settings.sounds = false; window.trace = []; const t0 = performance.now(), paint = settingsPage.refresh;
      settingsPage.refresh = function () { const a = Math.round($('#st-scroll').scrollTop); paint.call(this); trace.push(Math.round(performance.now() - t0) + 'ms@' + a); };
      openSettings('${id}'); 0`);
    await sleep(2000);
    log(`first opening at ${id}:`, await at(id), '· repaints:', await js("trace.join(' ')"));
    await js(`settingsPage.scrollTo('${id}'); 0`); await sleep(1200);
    log('   asked again:', await at(id));
  }
  await js("settingsPage.scrollTo('geral'); 0"); await sleep(1200);
  await js("settingsPage.scrollTo('sobre'); setTimeout(() => settingsPage.refresh(), 120); 0"); await sleep(1500);
  log('repainted halfway to sobre:', await at('sobre'));
  app.exit(0);
}).catch((e) => { log('FAILED', e.stack || e); app.exit(1); });
