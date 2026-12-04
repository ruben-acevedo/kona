// Live Text (like Safari's): reads the text inside an image on the page, with the OCR that comes with
// Windows 10/11 (Windows.Media.Ocr). Everything stays on the computer: the image's piece of the screen is
// captured, read by a PowerShell process that stays open while it's being used, and the words come back
// with their positions. "Copy text from image" puts the text on the clipboard; "Select text in image" lays
// the words over the image, selectable (preload/live-text-page.js).
const { clipboard, webContents } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { handleUi } = require('../ipc');

const WORLD = 1997; // isolated world for Live Text (translation uses 1998, reader mode 1999)
const PAGE = fs.readFileSync(require('../paths').preload('live-text-page.js'), 'utf8');
const IDLE_MS = 120000; // the OCR process closes after 2 minutes without use
const TIMEOUT_MS = 20000;

// Reads one request per line ({id, path, lang}) and answers one JSON line per request.
const PS = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object Text.UTF8Encoding $false
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
function Await($op, $t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait() | Out-Null; $task.Result }
$engines = @{}
function Engine($tag) {
  if ($engines.ContainsKey($tag)) { return $engines[$tag] }
  $e = $null
  if ($tag) { $l = New-Object Windows.Globalization.Language $tag; if ([Windows.Media.Ocr.OcrEngine]::IsLanguageSupported($l)) { $e = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($l) } }
  if (-not $e) { $e = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
  $engines[$tag] = $e
  return $e
}
[Console]::Out.WriteLine((@{ ready = $true; max = [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension } | ConvertTo-Json -Compress))
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $q = $line | ConvertFrom-Json
  try {
    $eng = Engine ([string]$q.lang)
    if (-not $eng) { throw 'unavailable' }
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($q.path)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $r = Await ($eng.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $stream.Dispose()
    $lines = @($r.Lines | % { @{ t = $_.Text; w = @($_.Words | % { $b = $_.BoundingRect; @{ t = $_.Text; x = $b.X; y = $b.Y; w = $b.Width; h = $b.Height } }) } })
    $out = @{ id = $q.id; ok = $true; lang = $eng.RecognizerLanguage.LanguageTag; lines = $lines }
  } catch { $out = @{ id = $q.id; ok = $false; error = [string]$_.Exception.Message } }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress -Depth 6))
}
`;

const list = (x) => (Array.isArray(x) ? x : x ? [x] : []); // PowerShell writes a one-item list as the item itself

/**
 * OCR lines (pixels of the captured image) → lines in CSS pixels, relative to the image's captured piece.
 * scale = image pixels per CSS pixel. Each line keeps its words with their boxes.
 */
function layout(lines, scale) {
  const r = (v) => Math.round((v / scale) * 10) / 10;
  return list(lines).map((ln) => {
    const words = list(ln.w).filter((w) => w && typeof w.t === 'string').map((w) => ({ t: w.t, x: r(w.x), y: r(w.y), w: r(w.w), h: r(w.h) }));
    return { t: String(ln.t || words.map((w) => w.t).join(' ')), words };
  }).filter((ln) => ln.words.length);
}
const textOf = (lines) => lines.map((l) => l.t).join('\n');

/* ───────────── The OCR process ───────────── */
let proc = null, ready = null, idle = null, seq = 0;
const waiting = new Map(); // id → { ok, fail, timer }

function stop() {
  clearTimeout(idle); idle = null;
  if (proc) { try { proc.kill(); } catch {} }
  proc = null; ready = null;
  for (const w of waiting.values()) { clearTimeout(w.timer); w.fail(new Error('stopped')); }
  waiting.clear();
}

/** Starts PowerShell with the OCR loop (once); resolves with { max } when it says it's ready. */
function start() {
  if (ready) return ready;
  ready = new Promise((ok, fail) => {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const cmd = Buffer.from(PS, 'utf16le').toString('base64');
    proc = spawn(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', cmd], { windowsHide: true });
    let buf = '', first = true;
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d) => {
      buf += d;
      for (let i; (i = buf.indexOf('\n')) >= 0;) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        if (first && msg.ready) { first = false; ok({ max: msg.max || 2600 }); continue; }
        const w = waiting.get(msg.id);
        if (w) { waiting.delete(msg.id); clearTimeout(w.timer); w.ok(msg); }
      }
    });
    proc.on('error', (e) => { fail(e); stop(); });
    proc.on('exit', () => { if (first) fail(new Error('unavailable')); stop(); });
    setTimeout(() => { if (first) { fail(new Error('timeout')); stop(); } }, TIMEOUT_MS);
  });
  return ready;
}

/** Reads a PNG; resolves with the OCR answer ({ ok, lines, lang } or { ok: false, error }). */
async function recognize(png, lang) {
  if (process.platform !== 'win32') return { ok: false, error: 'unavailable' };
  await start();
  clearTimeout(idle); idle = setTimeout(stop, IDLE_MS);
  const id = ++seq;
  const file = path.join(os.tmpdir(), `kona-ocr-${process.pid}-${id}.png`);
  fs.writeFileSync(file, png);
  try {
    return await new Promise((ok, fail) => {
      const timer = setTimeout(() => { waiting.delete(id); fail(new Error('timeout')); }, TIMEOUT_MS);
      waiting.set(id, { ok, fail, timer });
      proc.stdin.write(`${JSON.stringify({ id, path: file, lang: lang || '' })}\n`);
    });
  } finally { fs.rm(file, () => {}); }
}

/* ───────────── The page ───────────── */
async function page(wc, code) {
  const ready = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: 'typeof window.__konaLiveText === "object"' }]);
  if (!ready) await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${PAGE}\n;0` }]);
  return wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }], true);
}

/**
 * The image under (x, y) (context-menu coordinates): captures its visible piece and reads it.
 * mode 'copy' → clipboard; 'select' → the words over the image. Returns { ok, count } or { ok: false, error }.
 */
async function run(wc, x, y, mode, lang) {
  const zoom = wc.getZoomFactor() || 1;
  // shortcut: only images in the page's main document (not inside iframes); add frames if sites need it
  const box = await page(wc, `__konaLiveText.at(${Math.round(x / zoom)}, ${Math.round(y / zoom)})`).catch(() => null);
  if (!box) return { ok: false, error: 'noimage' };
  const shot = await wc.capturePage({ x: Math.round(box.x * zoom), y: Math.round(box.y * zoom), width: Math.round(box.w * zoom), height: Math.round(box.h * zoom) });
  if (shot.isEmpty()) return { ok: false, error: 'noimage' };
  let img = shot;
  const { max } = process.platform === 'win32' ? await start().catch(() => ({ max: 0 })) : { max: 0 };
  if (process.platform === 'win32' && !max) return { ok: false, error: 'unavailable' };
  // small images read better enlarged (up to 3×); big ones go down to what the OCR accepts
  const size = img.getSize(), longest = Math.max(size.width, size.height);
  const target = Math.min(max || 2600, longest < 1600 ? Math.round(longest * Math.min(3, 1600 / longest)) : longest);
  if (target !== longest) img = img.resize({ ...(size.width >= size.height ? { width: target } : { height: target }), quality: 'best' });
  let res;
  try { res = await recognize(img.toPNG(), lang); } catch (e) { return { ok: false, error: /unavailable|ENOENT/.test(e.message) ? 'unavailable' : 'failed' }; }
  if (!res.ok) return { ok: false, error: /unavailable/.test(res.error) ? 'unavailable' : 'failed' };
  const lines = layout(res.lines, img.getSize().width / box.w);
  if (!lines.length) return { ok: false, error: 'none' };
  if (mode === 'copy') clipboard.writeText(textOf(lines));
  else await page(wc, `__konaLiveText.show(${JSON.stringify(lines)})`);
  return { ok: true, count: lines.length };
}

function registerLiveText() {
  handleUi('livetext:run', async (_e, id, x, y, mode, lang) => {
    const wc = webContents.fromId(Number(id));
    if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return { ok: false, error: 'noimage' };
    if (!['copy', 'select'].includes(mode) || !Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: 'invalid' };
    return run(wc, x, y, mode, typeof lang === 'string' && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang) ? lang : '');
  });
  require('electron').app.on('will-quit', stop);
}

module.exports = { registerLiveText, layout, textOf };
