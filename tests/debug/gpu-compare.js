// Compares chrome://gpu in Electron (Kona's engine) and in the installed Chrome: graphics feature status,
// the Skia backend and the enabled features, to find why MotionMark scores half in Electron.
//   node scripts/windows.js --run=tests/debug/gpu-compare.js
const os = require('os'); const path = require('path'); const fs = require('fs');
const { spawn, execFileSync } = require('child_process');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9351;
const READ = `(() => { const walk = (n) => { let s = ''; for (const c of n.childNodes) { if (c.nodeType === 3) s += c.textContent.trim() ? c.textContent.trim() + ' ' : '';
  else if (c.nodeType === 1 && !/^(STYLE|SCRIPT)$/.test(c.tagName)) { if (c.shadowRoot) s += walk(c.shadowRoot); s += walk(c); if (/^(DIV|TR|LI|H\\d|P|SPAN)$/.test(c.tagName) && s && !s.endsWith('\\n')) s += '\\n'; } } return s; };
  return walk(document.body).replace(/\\n{2,}/g, '\\n'); })()`;

async function chromeText() {
  const dir = path.join(os.tmpdir(), `kona-gpucmp-${Date.now()}`);
  const child = spawn(CHROME, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check'], { stdio: 'ignore' });
  try {
    let t;
    for (let i = 0; i < 200 && !t; i++) { await sleep(100); t = await fetch(`http://127.0.0.1:${PORT}/json/new?chrome://gpu`, { method: 'PUT' }).then((r) => r.json()).catch(() => null); }
    await sleep(4000);
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((r) => { ws.onopen = r; });
    const text = await new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data).result?.result?.value); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: READ, returnByValue: true } })); });
    const ver = await new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data).result?.result?.value); ws.send(JSON.stringify({ id: 2, method: 'Runtime.evaluate', params: { expression: 'navigator.userAgent', returnByValue: true } })); });
    return `${ver}\n${text}`;
  } finally { try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* closed */ } }
}

app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({ show: false });
    await win.loadURL('chrome://gpu'); await sleep(4000);
    const electron = `${process.versions.chrome} (Electron ${process.versions.electron})\n${await win.webContents.executeJavaScript(READ)}`;
    const out = path.join(os.tmpdir(), 'kona-gpu');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'electron.txt'), electron);
    const chrome = await chromeText();
    fs.writeFileSync(path.join(out, 'chrome.txt'), chrome || '(empty)');
    console.log('R written to', out);
  } catch (e) { console.log('R FAILED', e.message); }
  app.exit(0);
});
