// Real OS clicks on a settings <select>: the list must open as Kona's glass menu (not the system popup) and choosing
// must change the setting. Also: dialogs (sheets) see-through in the dark theme.
//   node scripts/windows.js --run=tests/debug/select-menu.js
const os = require('os'); const path = require('path'); const { execFileSync } = require('child_process');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-select-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (x, y) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, System.UIntPtr e);'
[W.U]::SetCursorPos(${Math.round(x)}, ${Math.round(y)}); Start-Sleep -Milliseconds 120; [W.U]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero); [W.U]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)`]);
app.whenReady().then(async () => {
  let ok = false;
  try {
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    const wc = w.webContents;
    await sleep(3500);
    w.unmaximize(); w.setBounds({ x: 100, y: 100, width: 1300, height: 800 }); w.show(); w.focus(); await sleep(600);
    const js = (c) => wc.executeJavaScript(c, true);
    const b = w.getContentBounds();
    await js(`settings.sounds = false; openSettings(); 0`); await sleep(1200);
    const r = JSON.parse(await js(`(() => { const s = document.querySelector('select[data-set="searchEngine"]'); s.scrollIntoView({ block: 'center' }); const r = s.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2, v: s.value }); })()`));
    await sleep(500);
    click(b.x + r.x, b.y + r.y); await sleep(600);
    const menu = JSON.parse(await js(`JSON.stringify({ open: ctx.open, items: ctx.items.map((i) => i.label + (i.checked ? '✓' : '')), bg: getComputedStyle($('#ctx-menu')).backgroundColor })`));
    console.log('R menu after click', JSON.stringify(menu));
    const target = await js(`(() => { const el = [...document.querySelectorAll('#ctx-menu .ctx-item')].find((e) => !e.querySelector('.ctx-check .ic')); const r = el.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2, label: el.textContent.trim() }); })()`);
    const t = JSON.parse(target);
    click(b.x + t.x, b.y + t.y); await sleep(600);
    const after = JSON.parse(await js(`JSON.stringify({ v: document.querySelector('select[data-set="searchEngine"]').value, setting: settings.searchEngine, open: ctx.open, active: document.activeElement?.tagName })`));
    console.log('R chose', t.label, JSON.stringify(after));
    click(b.x + r.x, b.y + r.y); await sleep(500); const o1 = await js(`ctx.open`);
    click(b.x + r.x, b.y + r.y); await sleep(500); const o2 = await js(`ctx.open`);
    console.log('R toggle', o1, o2);
    await js(`document.documentElement.dataset.theme = 'dark'; 0`);
    console.log('R dark sheet bg', await js(`getComputedStyle(document.querySelector('.sheet')).backgroundColor + ' / ' + getComputedStyle(document.querySelector('.sheet')).backdropFilter`));
    ok = menu.open && after.v === after.setting && after.v !== r.v && o1 && !o2;
  } catch (e) { console.log('R error', e); }
  app.exit(ok ? 0 : 1);
});
