// Prototype (AD4, "live" tab): can a page change windows without reloading, and can UI be drawn over it?
// Standalone: doesn't load Kona. node scripts/windows.js --run=tests/debug/live-tab-proto.js
const { app, BaseWindow, WebContentsView } = require('electron');
const http = require('http');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = (...a) => console.log('R', ...a);
setTimeout(() => { out('TIMEOUT'); app.exit(1); }, 60000); // never leave a window behind

// a page with state a reload would lose: a token born with the page, a counter, typed text, scroll, a playing <audio>-like timer
const PAGE = `<!doctype html><title>live</title><body style="height:4000px;font:20px system-ui">
<h1 id=h></h1><input id=i><script>
window.token = Math.random().toString(36).slice(2); let n = 0; setInterval(() => { n++; h.textContent = token + ' · ' + n; }, 50);
window.state = () => ({ token, n, typed: i.value, scroll: scrollY, loads: performance.getEntriesByType('navigation').length, visible: document.visibilityState });
</script>`;

app.whenReady().then(async () => {
  const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(PAGE); }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  try {
    const w1 = new BaseWindow({ x: 40, y: 40, width: 800, height: 500 });
    const w2 = new BaseWindow({ x: 880, y: 40, width: 800, height: 500 });
    const page = new WebContentsView({ webPreferences: { partition: 'proto-live', sandbox: true } });
    page.setBounds({ x: 0, y: 52, width: 800, height: 448 });
    w1.contentView.addChildView(page);
    await page.webContents.loadURL(url);
    const st = () => page.webContents.executeJavaScript('state()');
    await page.webContents.executeJavaScript("i.value = 'half-typed form'; scrollTo(0, 1500); 0");
    await sleep(500);
    const before = await st();
    out('in window 1', JSON.stringify(before));

    // 1) move the live page to window 2
    const t0 = performance.now();
    w1.contentView.removeChildView(page);
    w2.contentView.addChildView(page);
    const moveMs = (performance.now() - t0).toFixed(1);
    await sleep(500);
    const after = await st();
    out('in window 2', JSON.stringify(after), `· move took ${moveMs} ms`);
    out(after.token === before.token && after.typed === before.typed && after.scroll === before.scroll && after.n > before.n
      ? 'PASS the page moved alive: same page, form, scroll; its timer kept running'
      : 'FAIL the page did not survive the move');

    // 2) UI over the page: a see-through view on top (Kona's suggestions list, menus, panels would live in one)
    const ui = new WebContentsView({ webPreferences: { sandbox: true } });
    ui.setBackgroundColor('#00000000');
    ui.setBounds({ x: 0, y: 0, width: 800, height: 500 });
    w2.contentView.addChildView(ui); // added last = drawn on top
    await ui.webContents.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;background:transparent"><div id=m style="position:absolute;left:200px;top:60px;width:300px;height:200px;background:rgb(255,0,0)"></div>'));
    await sleep(600);
    const shot = await w2.contentView.children.length && await ui.webContents.capturePage(); // the UI layer itself
    const px = (img, x, y) => { const b = img.toBitmap(); const { width } = img.getSize(); const i = (y * width + x) * 4; return [b[i + 2], b[i + 1], b[i], b[i + 3]]; }; // BGRA → RGBA
    const sz = shot.getSize();
    out('ui layer pixels: inside the menu', JSON.stringify(px(shot, Math.round(300 * sz.width / 800), Math.round(100 * sz.height / 500))),
      '· outside (should be clear)', JSON.stringify(px(shot, Math.round(700 * sz.width / 800), Math.round(400 * sz.height / 500))));
    // does a click outside the menu reach the page under the see-through layer?
    await page.webContents.executeJavaScript("window.clicks = 0; addEventListener('mousedown', () => clicks++); 0");
    const { osMouse } = require('./os-mouse');
    const mouse = osMouse();
    const realClick = async (x, y) => { const c = w2.getContentBounds(); await mouse.move(c.x + x, c.y + y); await sleep(120); await mouse.down(); await sleep(60); await mouse.up(); await sleep(300); };
    w2.setAlwaysOnTop(true, 'screen-saver'); w2.focus(); await sleep(400);
    await ui.webContents.executeJavaScript("window.clicks = 0; addEventListener('mousedown', () => clicks++); 0");
    await realClick(700, 400);
    out('real click on the CLEAR part of a full-size UI layer → page got it:', await page.webContents.executeJavaScript('clicks'), '· UI layer got it:', await ui.webContents.executeJavaScript('clicks'));
    // the way around: the UI layer only as big as what it shows (the menu), the rest of the page is free
    ui.setBounds({ x: 200, y: 60, width: 300, height: 200 });
    await ui.webContents.executeJavaScript("document.getElementById('m').style.left = '0px'; document.getElementById('m').style.top = '0px'; 0");
    await sleep(300);
    await realClick(700, 400);
    out('UI layer sized to the menu: a click beside it → page got it:', await page.webContents.executeJavaScript('clicks'));
    await realClick(300, 120);
    out('…and a click on the menu → UI layer got it:', await ui.webContents.executeJavaScript('clicks'), '· page (should not grow):', await page.webContents.executeJavaScript('clicks'));
    mouse.close();
    w1.destroy(); w2.destroy();
  } catch (e) { out('ERROR', e && e.stack || e); }
  server.close();
  app.exit(0);
});
