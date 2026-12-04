// Screenshots for the README (clean profile, no personal data): new tab, overview, sidebar, light theme,
// reader mode, site panel, and print preview.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-shots-${process.pid}`);
require('../demo-sites/serve.js')(); // made-up sites, so the shots show no one else's site
require('../../main/main.js');
const DEMO = ['https://noastudio.design/', 'https://lumenfield.photo/', 'https://alohaalmanac.travel/big-island-in-seven-days', 'https://saltandember.kitchen/'];
const { app, BrowserWindow, webContents } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'output-windows', 'readme'); fs.mkdirSync(OUT, { recursive: true });
// The whole Reader article as one tall image (reader-scroll.png), for the website's scrolling animation, and
// where the tab sits in the window (reader-scroll.json). Reader lives in a closed shadow root that scrolls
// inside a fixed box, so this goes through the DevTools protocol to reach the box, then scrolls it one
// screen at a time, captures each screen and stitches them on a canvas.
async function readerScroll(js) {
  const MAX = 6000;
  const rect = JSON.parse(await js(`JSON.stringify(active().wv.getBoundingClientRect())`));
  const tab = webContents.fromId(await js(`active().wv.getWebContentsId()`));
  const dbg = tab.debugger; dbg.attach('1.3');
  const send = (m, p) => dbg.sendCommand(m, p);
  const { root } = await send('DOM.getDocument', { depth: -1, pierce: true });
  const find = (n) => (n.nodeName === 'DIV' && (n.attributes || []).join(' ').includes('class wrap') ? n
    : [...(n.children || []), ...(n.shadowRoots || [])].map(find).find(Boolean));
  const { object } = await send('DOM.resolveNode', { backendNodeId: find(root).backendNodeId });
  const on = (fn, ...args) => send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: fn, arguments: args.map((value) => ({ value })), returnByValue: true }).then((r) => r.result.value);
  const { total, view } = await on('function () { this.style.scrollbarWidth = "none"; return { total: this.scrollHeight, view: this.clientHeight }; }');
  const height = Math.min(total, MAX);
  const parts = [];
  for (let y = 0; y < height; y += view) {
    const top = await on('function (y) { this.scrollTop = y; return this.scrollTop; }', y); // the last screen stops at the bottom
    await sleep(700);
    parts.push({ top, png: (await tab.capturePage()).toPNG().toString('base64') });
  }
  await on('function () { this.scrollTop = 0; this.style.scrollbarWidth = ""; }');
  dbg.detach();
  const canvas = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await canvas.loadURL('data:text/html,<body></body>');
  const data = await canvas.webContents.executeJavaScript(`(async () => {
    const parts = ${JSON.stringify(parts)};
    const imgs = await Promise.all(parts.map((p) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = 'data:image/png;base64,' + p.png; })));
    const scale = imgs[0].height / ${view};
    const c = document.createElement('canvas'); c.width = imgs[0].width; c.height = Math.round(${height} * scale);
    imgs.forEach((img, i) => c.getContext('2d').drawImage(img, 0, Math.round(parts[i].top * scale)));
    return c.toDataURL('image/png').split(',')[1];
  })()`);
  canvas.destroy();
  fs.writeFileSync(path.join(OUT, 'reader-scroll.png'), Buffer.from(data, 'base64'));
  fs.writeFileSync(path.join(OUT, 'reader-scroll.json'), JSON.stringify({ top: rect.top, left: rect.left, width: rect.width, viewHeight: view, height }));
  console.log('R reader-scroll.png', height);
}

app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3000);
  w.unmaximize(); w.setSize(1600, 1000); w.center();
  await sleep(1200);
  const js = (c) => wc.executeJavaScript(c);
  const shot = async (name) => { await sleep(900); fs.writeFileSync(path.join(OUT, name), (await wc.capturePage()).toPNG()); console.log('R', name); };
  // an empty tab focuses the address bar: blurred, so no focus ring shows on the new tab
  await js(`settings.sounds = false; document.activeElement?.blur(); 0`);
  await shot('new-tab.png');

  for (const u of DEMO) {
    await js(`newTab(${JSON.stringify(u)}); 0`);
    await sleep(2500);
  }
  await js(`activate(tabs[1].id); 0`);
  await sleep(2500);
  await shot('page.png');
  await js(`activate(tabs[0].id); 0`);
  await sleep(1200);
  await js(`openOverview(); 0`);
  await sleep(1500);
  await shot('overview.png');
  await js(`closeOverview(); activate(tabs[1].id); 0`);
  await sleep(1500);
  await js(`toggleSidebar(true); 0`);
  await sleep(1000);
  await shot('sidebar.png');
  await js(`toggleSidebar(false); 0`);
  await sleep(800);
  // reader mode on a magazine article with a big opening photo
  await js(`newTab(${JSON.stringify(DEMO[2])}); 0`);
  await sleep(4000);
  await js(`toggleReader(active()); 0`);
  await sleep(3000);
  await shot('reader.png');
  await readerScroll(js);
  await js(`closeTab(active().id); activate(tabs[1].id); 0`);
  await sleep(1500);
  // site panel (padlock)
  await js(`toggleSitePop(tabs[1], document.querySelector('.tab.active .lock') || tabEl(tabs[1]).querySelector('.lock'), true); 0`);
  await sleep(1500);
  await shot('site-panel.png');
  await js(`toggleSitePop(tabs[1], null, false); 0`);
  await sleep(600);
  // print preview
  await js(`activate(tabs[3].id); 0`); // the magazine article prints well; the studio's look is all backgrounds
  await sleep(1500);
  await js(`openPrint(tabs[3]); 0`);
  await sleep(5000);
  await shot('print.png');
  await js(`closePrint(); 0`);
  await sleep(800);
  await js(`activate(tabs[0].id); settings.theme = 'light'; applyTheme(true); 0`);
  await sleep(1200);
  await js(`document.activeElement?.blur(); 0`);
  await shot('new-tab-light.png');
  // the website's copies (site/img): WebP, the new tab and Reader at 1600 px, the scrolling article at 1000 px
  const enc = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await enc.loadURL('data:text/html,<body></body>');
  fs.mkdirSync(path.join(OUT, 'site'), { recursive: true });
  for (const [src, dst, width] of [['new-tab.png', 'new-tab.webp', 1600], ['reader.png', 'reader.webp', 1600], ['reader-scroll.png', 'reader-scroll.webp', 1000]]) {
    const png = fs.readFileSync(path.join(OUT, src)).toString('base64');
    const webp = await enc.webContents.executeJavaScript(`new Promise((ok) => { const i = new Image(); i.onload = () => {
      const h = Math.round(i.height * ${width} / i.width), c = document.createElement('canvas'); c.width = ${width}; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, ${width}, h);
      ok(c.toDataURL('image/webp', 0.82).split(',')[1]); }; i.src = 'data:image/png;base64,${png}'; })`);
    fs.writeFileSync(path.join(OUT, 'site', dst), Buffer.from(webp, 'base64'));
    console.log('R site/' + dst);
  }
  app.exit(0);
});
