'use strict';
// Real Windows mouse for the debug scripts: moves the system cursor and presses/releases the left button
// (user32 SetCursorPos + mouse_event), so a drag can leave one window and land on another, the way a
// person does it. sendInputEvent stays inside one window and doesn't move the cursor Electron reads.
// Coordinates are Electron's (DIP); they become physical pixels with screen.dipToScreenPoint.
const { spawn } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { screen } = require('electron');

const PS = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class M {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
}
'@
[M]::SetProcessDPIAware() | Out-Null
while ($true) {
  $l = [Console]::In.ReadLine(); if ($l -eq $null) { break }
  $p = $l.Split(' ')
  switch ($p[0]) {
    'move' { [M]::SetCursorPos([int]$p[1], [int]$p[2]) | Out-Null }
    'down' { [M]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero) }
    'up'   { [M]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
    'ctrl' { [M]::keybd_event(0x11, 0, $(if ($p[1] -eq 'up') { 2 } else { 0 }), [UIntPtr]::Zero) }
    'key'  { [M]::keybd_event([byte][int]$p[1], 0, $(if ($p[2] -eq 'up') { 2 } else { 0 }), [UIntPtr]::Zero) }
  }
  [Console]::Out.WriteLine('ok')
}`;

function osMouse() {
  // the script goes in a file: stdin carries only the commands
  const file = path.join(os.tmpdir(), `kona-os-mouse-${process.pid}.ps1`);
  fs.writeFileSync(file, PS.replace(/\r?\n/g, '\r\n'));
  const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = [];
  let buf = '';
  ps.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line === 'ok') waiting.shift()?.(); }
  });
  const send = (cmd) => new Promise((r) => { waiting.push(r); ps.stdin.write(cmd + '\r\n'); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const move = (x, y) => { const p = screen.dipToScreenPoint({ x: Math.round(x), y: Math.round(y) }); return send(`move ${p.x} ${p.y}`); };
  return {
    move,
    down: () => send('down'),
    up: () => send('up'),
    /** Holds (true) or releases (false) a real key by its virtual-key code (18 = Alt). */
    key: (vk, on) => send(`key ${vk} ${on ? 'down' : 'up'}`),
    /** Holds (true) or releases (false) the real Ctrl key. */
    ctrl: (on) => send(`ctrl ${on ? 'down' : 'up'}`),
    /** Presses and releases a real key by its Windows virtual-key code (9 = Tab, 32 = Space). */
    async tap(vk) { await send(`key ${vk} down`); await sleep(40); await send(`key ${vk} up`); },
    /** Press at a, glide to b in steps (a person's speed), release. Points in screen DIP. */
    async drag(a, b, { steps = 30, every = 16, hold = 120 } = {}) {
      await move(a.x, a.y); await sleep(60); await send('down'); await sleep(hold);
      for (let i = 1; i <= steps; i++) { await move(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps); await sleep(every); }
      await sleep(80); await send('up');
    },
    close: () => { try { ps.stdin.end(); ps.kill(); } catch { /* gone */ } },
  };
}
module.exports = { osMouse };
