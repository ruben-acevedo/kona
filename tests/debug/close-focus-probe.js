// Probe: after closing the active tab (Ctrl+W, and the X), does the tab left behind get the keyboard (Space reaches its page)?
//   node scripts/windows.js --run=tests/debug/close-focus-probe.js
const os = require('os'); const path = require('path'); const http = require('http');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-closefocus-${process.pid}`);
const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(`<title>${q.url.slice(1)}</title><h1>${q.url}</h1><script>window.keys=[];addEventListener('keydown',e=>keys.push(e.key===' '?'SPACE':e.key))</script>`); });
const ready = new Promise((r) => server.listen(0, '127.0.0.1', r));
require('../../main/main.js');
const { app, BrowserWindow, webContents } = require('electron');
const { osMouse } = require('./os-mouse');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log('R TIMEOUT'); app.exit(1); }, 60000);
app.whenReady().then(async () => {
  let mouse;
  try {
    await ready;
    const base = `http://127.0.0.1:${server.address().port}`;
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3000);
    const js = (c) => w.webContents.executeJavaScript(c);
    w.unmaximize(); w.setBounds({ x: 60, y: 60, width: 1100, height: 600 }); w.setAlwaysOnTop(true, 'screen-saver'); w.show(); w.focus(); await sleep(500);
    await js(`settings.sounds = false; navigate(active(), '${base}/one'); 0`); await sleep(1000);
    mouse = osMouse();
    const c = w.getContentBounds();
    const one = () => webContents.getAllWebContents().find((x) => x.getURL().endsWith('/one'));
    for (const how of ['ctrl+w', 'x']) {
      await js(`newTab('${base}/two', false); 0`); await sleep(1200);
      await mouse.move(c.x + 500, c.y + 300); await sleep(100); await mouse.down(); await sleep(60); await mouse.up(); await sleep(400); // click page two
      await one().executeJavaScript('keys.length = 0');
      if (how === 'ctrl+w') { await mouse.ctrl(true); await sleep(60); await mouse.tap(87); await sleep(60); await mouse.ctrl(false); }
      else {
        const p = await js("(() => { const r = document.querySelector('#tabs .tab.active .x').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()");
        await mouse.move(c.x + Math.round(p[0]), c.y + Math.round(p[1])); await sleep(300); await mouse.down(); await sleep(60); await mouse.up();
      }
      await sleep(800); console.log('R', how, 'active element:', await js("(() => { const a = document.activeElement; return a.tagName + '.' + a.className + ' leaving=' + !!a.closest('.leaving') + ' inDom=' + a.isConnected; })()")); await mouse.tap(32); await sleep(400);
      const keys = await one().executeJavaScript('keys.join(",")');
      console.log('R', how, '· showing', await js('active().url.replace(/^.*\\//, "")'), '· keys on page one:', keys || '(none)', keys.includes('SPACE') ? 'PASS' : 'FAIL');
    }
  } catch (e) { console.log('R ERROR', e && e.stack || e); }
  try { mouse?.close(); } catch { /* gone */ }
  app.exit(0);
});
