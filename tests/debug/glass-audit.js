// Every overlay of the UI (dialogs, pop-ups, menus, bars, cards): background alpha and backdrop blur, both themes.
// Flags the ones that are not glass.   node scripts/windows.js --run=tests/debug/glass-audit.js
const os = require('os'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-glass-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    await sleep(3500);
    const js = (c) => w.webContents.executeJavaScript(c, true);
    for (const theme of ['dark', 'light']) {
      const out = await js(`(() => {
        document.documentElement.dataset.theme = '${theme}';
        const sel = '.sheet, .panel-pop, .popover-pf, [id$="-pop"], [id$="-bubble"], [id$="-suggest"], [id$="-bar"], [id$="-sheet"], [id$="-card"], [id$="-menu"], [id$="-panel"], [class*="-pop"], [class*="-sheet"], #omnibox, #toast, #sidebar, #overview .ov-card, #infobar, #ctx-dict, #folder-pop, .glass, [role=dialog], [role=menu], [role=listbox], [role=tooltip]';
        const seen = new Set(); const rows = [];
        for (const el of document.querySelectorAll(sel)) {
          if (seen.has(el) || el.closest('#toolbar') || el.closest('[hidden]')) continue; seen.add(el);
          const cs = getComputedStyle(el);
          const m = cs.backgroundColor.match(/rgba?\\(([^)]+)\\)/); const a = m ? (m[1].split(',')[3] ?? '1') : '0';
          const name = el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + [...el.classList].join('.');
          rows.push({ name, a: +(+a).toFixed(2), bg: cs.backgroundColor, img: cs.backgroundImage !== 'none', bf: cs.backdropFilter });
        }
        return JSON.stringify(rows);
      })()`);
      for (const r of JSON.parse(out)) {
        const glass = r.bf !== 'none' && r.a < 0.75;
        const plainNone = r.a === 0 && !r.img;
        console.log('R', theme, glass ? 'glass ' : plainNone ? 'clear ' : 'SOLID ', r.name, r.bg, r.bf);
      }
    }
  } catch (e) { console.log('R error', e); }
  app.exit(0);
});
