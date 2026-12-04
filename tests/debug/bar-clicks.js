// Real Windows mouse clicks on the toolbar (the drag area swallows them if the buttons' no-drag holes are lost;
// simulated input bypasses that, so this uses the OS cursor).  node scripts/windows.js --run=tests/debug/bar-clicks.js
const os = require('os'); const path = require('path'); const { execFileSync } = require('child_process');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-clicks-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (x, y) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, System.UIntPtr e);'
[W.U]::SetCursorPos(${Math.round(x)}, ${Math.round(y)}); Start-Sleep -Milliseconds 120; [W.U]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero); [W.U]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)`]);
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const wc = w.webContents;
  await sleep(3500);
  w.unmaximize(); w.setBounds({ x: 100, y: 100, width: 1300, height: 800 }); w.show(); w.focus(); await sleep(600);
  const js = (c) => wc.executeJavaScript(c, true);
  await js(`settings.sounds = false; 0`);
  const tryPlus = async (label) => {
    const r = JSON.parse(await js(`JSON.stringify($('#btn-newtab, [data-icon="plus"]')?.getBoundingClientRect() || null)`));
    if (!r) { console.log('R', label, 'no + button'); return false; }
    const b = w.getContentBounds(); const n0 = await js(`tabs.length`);
    click(b.x + r.x + r.width / 2, b.y + r.y + r.height / 2); await sleep(900);
    const n1 = await js(`tabs.length`);
    console.log('R', label, n1 > n0 ? 'OK click reached the button' : 'FAILED click swallowed', n0, '→', n1);
    return n1 > n0;
  };
  let ok = await tryPlus('new tab page');
  await js(`activate(tabs[0].id); navigate(active(), 'data:text/html,<body style="margin:0;height:100vh;background:%230b5d4f">'); 0`); await sleep(3000);
  console.log('R skin layers', await js(`$('#bar-skin').children.length`));
  ok = (await tryPlus('site tab')) && ok;
  app.exit(ok ? 0 : 1);
});
