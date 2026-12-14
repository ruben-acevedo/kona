// Screenshots of a dialog (profile sheet) in the dark theme over the new tab wallpaper and over a white page,
// with a few glass/scrim variants.   node scripts/windows.js --run=tests/debug/sheet-glass-shots.js
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-shots-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(app.getAppPath(), 'tests', 'output', 'sheet-glass'); fs.mkdirSync(OUT, { recursive: true });
const VARIANTS = {
  now: '',
  b60: ':root[data-theme="dark"] .sheet { backdrop-filter: blur(24px) saturate(200%) brightness(.6); } .scrim { background: rgba(0,0,0,.25) !important; }',
  b75: ':root[data-theme="dark"] .sheet { backdrop-filter: blur(24px) saturate(200%) brightness(.75); } .scrim { background: rgba(0,0,0,.2) !important; }',
};
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3500);
    w.unmaximize(); w.setBounds({ x: 100, y: 100, width: 1100, height: 760 }); w.show(); await sleep(500);
    const js = (c) => w.webContents.executeJavaScript(c, true);
    await js(`settings.sounds = false; document.documentElement.dataset.theme = 'dark'; window.__st = document.createElement('style'); document.head.append(__st); 0`);
    for (const bg of ['wallpaper', 'white']) {
      if (bg === 'white') { await js(`navigate(active(), 'data:text/html,<body style="margin:0;background:%23fff;font:40px sans-serif"><h1>Sample page text</h1><p>Lorem ipsum dolor sit amet</p>'); 0`); await sleep(2500); }
      for (const [name, css] of Object.entries(VARIANTS)) {
        await js(`__st.textContent = ${JSON.stringify(css)}; openProfileSheet('edit', PROFILES.current || PROFILES.list[0]?.id); 0`); await sleep(900);
        const img = await w.webContents.capturePage();
        fs.writeFileSync(path.join(OUT, `${bg}-${name}.png`), img.toPNG());
        const c = await js(`(() => { const s = $('#profile-sheet'); return s.classList.contains('show') })()`);
        console.log('R', bg, name, 'shown', c);
        await js(`document.querySelector('#profile-sheet').classList.remove('show'); $('#scrim').classList.remove('show'); 0`); await sleep(400);
      }
    }
    console.log('R out', OUT);
  } catch (e) { console.log('R error', e); }
  app.exit(0);
});
