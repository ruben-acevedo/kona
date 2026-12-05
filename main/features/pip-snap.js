'use strict';
// Picture in picture that snaps to the screen edges (D11, like Safari's): Chromium's floating video window
// isn't an Electron window, so while one is open a small PowerShell helper (Windows only) watches it. When the
// person drags it and lets go, it glides to the nearest side of the screen (and to the top or bottom when
// close to them); holding Ctrl while letting go leaves it where it was dropped. The helper ends when the
// last video leaves picture in picture, or when Kona closes (its stdin closes).
const { ipcMain, webContents } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

/** Where the window goes when released: x to the nearest side, y to the top/bottom when within a third. */
function snapTarget(win, work, margin) {
  const w = win.right - win.left, h = win.bottom - win.top;
  const cx = (win.left + win.right) / 2;
  const x = cx < (work.left + work.right) / 2 ? work.left + margin : work.right - margin - w;
  const third = (work.bottom - work.top) / 3;
  let y = Math.min(Math.max(win.top, work.top + margin), work.bottom - margin - h);
  if (win.top - work.top < third) y = work.top + margin;
  else if (work.bottom - win.bottom < third) y = work.bottom - margin - h;
  return { x: Math.round(x), y: Math.round(y) };
}

/** "drop L T R B workL workT workR workB margin" from the helper → where it should glide to (or null). */
function answerDrop(line) {
  const n = /^drop((?: -?\d+){9})$/.exec(line);
  if (!n) return null;
  const [L, T, R, B, wl, wt, wr, wb, m] = n[1].trim().split(' ').map(Number);
  return snapTarget({ left: L, top: T, right: R, bottom: B }, { left: wl, top: wt, right: wr, bottom: wb }, m);
}

// The watcher: C# in PowerShell. Finds the browser process's topmost window that isn't one of Kona's (the
// floating video), follows the left button and its rectangle, and on release glides it to the target.
const PS = (pid) => `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Threading; using System.Text; using System.Collections.Concurrent;
public static class Pip {
  static ConcurrentQueue<string> q = new ConcurrentQueue<string>();
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MI { public int cb; public R mon; public R work; public int flags; }
  public delegate bool EW(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EW f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  static IntPtr Find(uint pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p != pid || !IsWindowVisible(h)) return true;
      if ((GetWindowLong(h, -20) & 0x8) == 0) return true; // WS_EX_TOPMOST
      var c = new StringBuilder(64); GetClassName(h, c, 64);
      if (!c.ToString().StartsWith("Chrome_WidgetWin")) return true;
      R r; GetWindowRect(h, out r);
      if (r.Ri - r.L < 100 || r.B - r.T < 60) return true;
      found = h; return false;
    }, IntPtr.Zero);
    return found;
  }
  public static void Run(uint pid) {
    SetProcessDPIAware();
    new Thread(() => { string l; while ((l = Console.In.ReadLine()) != null) q.Enqueue(l); Environment.Exit(0); }) { IsBackground = true }.Start();
    IntPtr h = IntPtr.Zero; int tick = 0; bool down = false, moved = false; R start = new R();
    while (true) {
      Thread.Sleep(25);
      if (h == IntPtr.Zero || tick++ % 20 == 0) { var f = Find(pid); if (f != h) { h = f; if (h != IntPtr.Zero) { R fr; GetWindowRect(h, out fr); Console.WriteLine("found " + fr.L + " " + fr.T + " " + fr.Ri + " " + fr.B); } } }
      if (h == IntPtr.Zero) { down = false; continue; }
      bool btn = (GetAsyncKeyState(0x01) & 0x8000) != 0;
      R r; if (!GetWindowRect(h, out r)) { h = IntPtr.Zero; continue; }
      if (btn && !down) { down = true; moved = false; start = r; }
      else if (btn && down) { if (r.L != start.L || r.T != start.T) moved = true; }
      else if (!btn && down) {
        down = false;
        if (!moved) continue;
        if ((GetAsyncKeyState(0x11) & 0x8000) != 0) { Console.WriteLine("free " + r.L + " " + r.T); continue; }
        var mi = new MI(); mi.cb = Marshal.SizeOf(mi);
        GetMonitorInfo(MonitorFromWindow(h, 2), ref mi);
        int m = (int)(16 * GetDpiForWindow(h) / 96.0);
        // Kona decides where it goes (pip-snap.js snapTarget) and answers "go x y"
        Console.WriteLine("drop " + r.L + " " + r.T + " " + r.Ri + " " + r.B + " " + mi.work.L + " " + mi.work.T + " " + mi.work.Ri + " " + mi.work.B + " " + m);
      }
      string line;
      while (q.TryDequeue(out line)) {
        var p = line.Split(' ');
        if (p.Length != 3 || p[0] != "go" || h == IntPtr.Zero) continue;
        int x = int.Parse(p[1]), y = int.Parse(p[2]);
        R c; GetWindowRect(h, out c);
        for (int i = 1; i <= 10; i++) {
          double k = 1 - Math.Pow(1 - i / 10.0, 3); // ease out
          SetWindowPos(h, IntPtr.Zero, (int)(c.L + (x - c.L) * k), (int)(c.T + (y - c.T) * k), 0, 0, 0x0001 | 0x0004 | 0x0010);
          Thread.Sleep(14);
        }
        Console.WriteLine("snap " + x + " " + y);
      }
    }
  }
}
'@
[Pip]::Run(${pid})
`;

let helper = null;
const open = new Set(); // webContents with a video in picture in picture
const listeners = new Set();

function start() {
  if (helper || process.platform !== 'win32') return;
  const file = path.join(os.tmpdir(), `kona-pip-${process.pid}.ps1`);
  try { fs.writeFileSync(file, PS(process.pid).replace(/\r?\n/g, '\r\n')); } catch { return; }
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', file], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  p.on('error', () => { helper = null; });
  p.on('exit', () => { if (helper === p) helper = null; });
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      const go = answerDrop(line);
      if (go) p.stdin.write(`go ${go.x} ${go.y}\r\n`);
      for (const fn of listeners) fn(line);
    }
  });
  helper = p;
}
function stop() {
  if (!helper) return;
  try { helper.stdin.end(); } catch { /* gone */ }
  const p = helper;
  helper = null;
  setTimeout(() => { try { p.kill(); } catch { /* gone */ } }, 1000);
}

function registerPipSnap() {
  ipcMain.on('media:pip', (e, on) => {
    const wc = e.sender;
    if (!wc || wc.getType?.() !== 'webview') return;
    if (on) {
      if (!open.has(wc.id)) { open.add(wc.id); wc.once('destroyed', () => { open.delete(wc.id); if (!open.size) stop(); }); }
      start();
    } else {
      open.delete(wc.id);
      if (!open.size) stop();
    }
  });
}

module.exports = { registerPipSnap, snapTarget, answerDrop, onPipLine: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, pipRunning: () => !!helper };
