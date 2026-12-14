// Real OS clicks: address → empty bar must leave editing (the bar is a drag region: Windows keeps that click).
//   node scripts/windows.js --run=tests/debug/bar-blur.js
const os = require('os'); const path = require('path'); const { execFileSync } = require('child_process');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-barblur-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (x, y, right) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, System.UIntPtr e);'
[W.U]::SetCursorPos(${Math.round(x)}, ${Math.round(y)}); Start-Sleep -Milliseconds 120; [W.U]::mouse_event(${right ? 8 : 2}, 0, 0, 0, [System.UIntPtr]::Zero); [W.U]::mouse_event(${right ? 16 : 4}, 0, 0, 0, [System.UIntPtr]::Zero)`]);
app.whenReady().then(async () => {
  let ok = false;
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const wc = w.webContents;
    await sleep(3500);
    w.unmaximize(); w.setBounds({ x: 100, y: 100, width: 1300, height: 800 }); w.show(); w.focus(); await sleep(600);
    const js = (c) => wc.executeJavaScript(c, true);
    await js(`settings.sounds = false; window.__nc = 0; kona.on('bar:ncdown', () => window.__nc++); 0`);
    const b = w.getContentBounds();
    const p = JSON.parse(await js(`(() => { const r = $('#toolbar').getBoundingClientRect(); const y = r.height / 2;
      for (let x = r.right - 200; x > 0; x -= 4) { const el = document.elementFromPoint(x, y); if (el && !el.closest('button, input, .tab, .group')) return JSON.stringify({ x, y, el: el.id || el.className }); }
      return 'null'; })()`));
    const inp = JSON.parse(await js(`JSON.stringify((() => { const r = $('.tab.active input').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })())`));
    console.log('R empty spot', JSON.stringify(p));
    const state = async () => js(`JSON.stringify({ active: document.activeElement?.tagName + '.' + document.activeElement?.className, nc: __nc, menu: ctx.open && ctx.items.filter((i) => i.label).map((i) => i.label).slice(0, 2).join('|'), at: $('#ctx-menu').style.left + ',' + $('#ctx-menu').style.top, dpr: devicePixelRatio })`);
    click(b.x + inp.x, b.y + inp.y); await sleep(600); console.log('R after address click', await state());
    click(b.x + p.x, b.y + p.y); await sleep(800); console.log('R after bar left click', await state());
    click(b.x + inp.x, b.y + inp.y, true); await sleep(600); console.log('R after address right click', await state());
    click(b.x + p.x, b.y + p.y); await sleep(800); console.log('R after bar left click', await state());
    click(b.x + p.x, b.y + p.y, true); await sleep(800); console.log('R after bar right click', await state());
    ok = !(await js(`document.activeElement?.closest('#toolbar') ? 1 : 0`));
  } catch (e) { console.log('R error', e); }
  app.exit(ok ? 0 : 1);
});
