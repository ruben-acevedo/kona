// N13: print preview — Ctrl+P opens Kona's sheet; preview tracks orientation,
// page range, paper size, and headers; invalid range warns; black and white; printer
// list; "Save as PDF" (test file, without the save dialog). Sends nothing to
// any printer. Local server only.
const os = require('os'); const path = require('path'); const http = require('http'); const fs = require('fs');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-print-${process.pid}`);
const PDF = path.join(os.tmpdir(), `kona-print-${process.pid}.pdf`);
process.env.KONA_PDF_TARGET = PDF;
require('../../main/main.js');
const { app, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const OUT = path.join(os.tmpdir(), 'kona-print-shots');
fs.mkdirSync(OUT, { recursive: true });

const para = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer nec odio. Praesent libero. Sed cursus ante dapibus diam. ';
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<title>Long report</title><style>body{font:16px Georgia;margin:40px} h1{color:#2b6cb0} .box{background:#fde68a;padding:20px}</style>
    <h1>Test report</h1><div class="box">Box with yellow background</div>${Array.from({ length: 60 }, (_, i) => `<p>${i + 1}. ${para.repeat(2)}</p>`).join('')}`);
});

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  await sleep(3000);
  const js = (c) => w.webContents.executeJavaScript(c);
  await js(`settings.sounds = false; setLanguage('pt-BR'); navigate(active(), '${base}/report'); 0`); await sleep(2000);
  const state = () => js("({ open: document.querySelector('#print-sheet').classList.contains('show'), count: document.querySelector('#pr-count').textContent, error: document.querySelector('#pr-error').hidden ? '' : document.querySelector('#pr-error').textContent, button: document.querySelector('#pr-go').textContent + (document.querySelector('#pr-go').disabled ? ' (disabled)' : ''), destination: document.querySelector('#pr-dest').selectedOptions[0]?.textContent })");
  const set = (id, v) => js(`(() => { const e = document.querySelector('${id}'); if (e.type === 'checkbox') e.checked = ${JSON.stringify(v)}; else e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event(e.tagName === 'INPUT' && e.type !== 'checkbox' ? 'input' : 'change', { bubbles: true })); return 0; })()`);

  await js("shortcut('p'); 0"); await sleep(3500);
  log('Ctrl+P →', JSON.stringify(await state()));
  log('   printers:', await js("[...document.querySelectorAll('#pr-dest option')].map((o) => o.textContent).join(' | ')"));
  log('   preview loaded:', await js("!!document.querySelector('#pr-preview webview')?.getURL().includes('.pdf')"));
  fs.writeFileSync(path.join(OUT, 'preview.png'), (await w.webContents.capturePage()).toPNG());

  await set('#pr-dest', '__pdf__'); await sleep(300);
  log('Save as PDF → button:', (await state()).button, '· printer fields hidden:', await js("document.querySelector('#pr-copies').closest('.pr-row').hidden"));
  const portrait = (await state()).count;
  await set('#pr-layout', 'landscape'); await sleep(2500);
  const box = () => js("document.querySelector('#pr-preview webview').getURL()").then((u) => {
    const f = decodeURIComponent(u.replace(/^file:\/\/\//, '').replace(/#.*$/, ''));
    const m = /\/MediaBox\s*\[([^\]]*)\]/.exec(fs.readFileSync(f).toString('latin1'));
    const [, , wd, ht] = m[1].trim().split(/\s+/).map(Number);
    return wd > ht ? 'landscape' : 'portrait';
  });
  log('Landscape → pages:', portrait, '→', (await state()).count, '· preview sheet:', await box());
  await set('#pr-layout', 'portrait');
  await set('#pr-pages', 'custom'); await set('#pr-range', '1-2, 4'); await sleep(2500);
  log('Pages "1-2, 4" →', (await state()).count);
  await set('#pr-range', '50-60'); await sleep(2500);
  log('Pages "50-60" (out of range) →', JSON.stringify(await state()), '· field marked:', await js("document.querySelector('#pr-range').classList.contains('bad')"));
  await set('#pr-range', '2'); await sleep(2000);
  await js("document.querySelector('#pr-more').click(); 0");
  await set('#pr-paper', 'A5'); await set('#pr-bg', true); await sleep(2500);
  log('Page 2, A5, background graphics →', (await state()).count);
  fs.writeFileSync(path.join(OUT, 'options.png'), (await w.webContents.capturePage()).toPNG());

  // black and white: only when destination is a printer
  const printer = await js("[...document.querySelectorAll('#pr-dest option')].find((o) => o.value !== '__pdf__')?.value || ''");
  if (printer) {
    await set('#pr-dest', printer); await set('#pr-color', 'bw'); await set('#pr-copies', '3'); await sleep(400);
    log('Printer + black and white + 3 copies → grayscale preview:', await js("document.querySelector('#pr-preview').classList.contains('bw')"), '· count:', (await state()).count);
    await set('#pr-dest', '__pdf__'); await sleep(300);
  }

  // save as PDF
  await set('#pr-pages', 'all'); await set('#pr-paper', 'A4'); await set('#pr-bg', false); await sleep(2500);
  await js("document.querySelector('#pr-go').click(); 0"); await sleep(3000);
  const pdf = fs.existsSync(PDF) ? fs.readFileSync(PDF) : null;
  log('Save → file:', !!pdf, '· pages in PDF:', pdf ? (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length : 0, '· sheet closed:', !(await state()).open, '· notice:', await js("document.querySelector('#toast').textContent"));
  log('   remembers destination:', await js('settings.print?.dest'));

  // Esc closes; context menu also opens the sheet
  await js("openPrint(active()); 0"); await sleep(1500);
  await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 0"); await sleep(400);
  log('Esc → closed:', !(await state()).open, '· leftover previews in temp folder:', (() => { try { return fs.readdirSync(path.join(os.tmpdir(), 'kona-print')).length; } catch { return 0; } })());
  log('screenshots in:', OUT);
  server.close(); app.exit(0);
});
