// Print preview (N13). The screen belongs to the UI (renderer/print-ui.js); here live the
// preview (the page becomes a PDF with the same options that go to the printer), the printer list,
// direct printing on the chosen printer and "Save as PDF".
const { app, dialog, session, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { handleUi } = require('../ipc');

const PREVIEW_PARTITION = 'kona-print-preview'; // the preview shows in a <webview> of this session (in memory only)
const tmpDir = () => path.join(app.getPath('temp'), 'kona-print');
const PAPER = { A4: 'A4', A3: 'A3', A5: 'A5', Letter: 'Letter', Legal: 'Legal', Tabloid: 'Tabloid' };
// margins: the same sizes in the preview and on the printer (inches)
const MARGIN_IN = { default: 0.4, none: 0, minimum: 0.16 };

const pageOf = (wcId) => {
  const wc = webContents.fromId(Number(wcId));
  return wc && !wc.isDestroyed() && wc.getType() === 'webview' ? wc : null;
};

/** "1-3, 5" → [{from:0,to:2},{from:4,to:4}] (pages count from 1 for the person). null = invalid. */
function parseRanges(text, total = Infinity) {
  const s = String(text || '').trim();
  if (!s) return [];
  const out = [];
  for (const part of s.split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(\d+)\s*(?:-\s*(\d*))?$/.exec(part);
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : m[2] === '' ? total : Number(m[2]);
    if (!from || !to || to < from || from > total) return null;
    out.push({ from: from - 1, to: Math.min(to, total) - 1 });
  }
  return out;
}

function sanitize(o = {}) {
  const num = (v, lo, hi, def) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : def);
  return {
    landscape: !!o.landscape,
    color: o.color !== false,
    copies: Math.round(num(o.copies, 1, 99, 1)),
    pageSize: PAPER[o.pageSize] || 'A4',
    margins: Object.hasOwn(MARGIN_IN, o.margins) ? o.margins : 'default',
    scale: Math.round(num(o.scale, 10, 200, 100)),
    headerFooter: o.headerFooter !== false,
    background: !!o.background,
    pages: typeof o.pages === 'string' ? o.pages.slice(0, 200) : '',
    duplex: ['simplex', 'longEdge', 'shortEdge'].includes(o.duplex) ? o.duplex : 'simplex',
  };
}

// header and footer like Chrome's: date and title at the top, address and "1/3" at the bottom
const HF = (inner) => `<div style="font-size:8px;font-family:system-ui,sans-serif;width:100%;display:flex;justify-content:space-between;padding:0 0.4in;color:#444">${inner}</div>`;
const pdfOptions = (o, ranges) => {
  const m = MARGIN_IN[o.margins];
  // with header and footer, Chromium needs room at the top and bottom for them
  const tb = o.headerFooter ? Math.max(m, 0.4) : m;
  return {
    landscape: o.landscape, printBackground: o.background, scale: o.scale / 100, pageSize: o.pageSize,
    margins: { top: tb, bottom: tb, left: m, right: m },
    pageRanges: ranges.map((r) => (r.from === r.to ? `${r.from + 1}` : `${r.from + 1}-${r.to + 1}`)).join(','),
    displayHeaderFooter: o.headerFooter,
    headerTemplate: HF('<span class="date"></span><span class="title" style="max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>'),
    footerTemplate: HF('<span class="url" style="max-width:80%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><span><span class="pageNumber"></span>/<span class="totalPages"></span></span>'),
  };
};
const countPages = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;

// total pages of the whole document (to validate "1-3, 5" and show "of N"), per tab and options
const totals = new Map();
async function totalPages(wc, o) {
  const key = `${wc.id}|${wc.getURL()}|${o.landscape}|${o.pageSize}|${o.margins}|${o.scale}|${o.headerFooter}`;
  if (!totals.has(key)) {
    const buf = await wc.printToPDF(pdfOptions(o, []));
    totals.set(key, countPages(buf));
    if (totals.size > 30) totals.delete(totals.keys().next().value);
  }
  return totals.get(key);
}

function register() {
  // the preview session keeps nothing and only opens files from the previews folder (the session only exists
  // once Electron is ready)
  app.whenReady().then(() => {
    session.fromPartition(PREVIEW_PARTITION).webRequest.onBeforeRequest((d, cb) => {
      if (d.url.startsWith('file:') && !decodeURIComponent(d.url).replace(/\\/g, '/').toLowerCase().includes(tmpDir().replace(/\\/g, '/').toLowerCase())) { cb({ cancel: true }); return; }
      cb({});
    });
  });

  handleUi('print:printers', async (_e, wcId) => {
    const wc = pageOf(wcId);
    const list = wc ? await wc.getPrintersAsync().catch(() => []) : [];
    return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
  });

  // the preview: a PDF in a temporary folder (this tab's previous one is deleted)
  const lastFile = new Map();
  const open = new Set(); // tabs with the print screen open
  // on Windows the PDF stays locked while the preview shows it: try deleting again a bit later
  const discard = (f, tries = 4) => fs.rm(f, { force: true }, (err) => { if (err && tries > 1) setTimeout(() => discard(f, tries - 1), 1500); });
  handleUi('print:preview', async (_e, wcId, opts) => {
    const wc = pageOf(wcId);
    if (!wc) return { error: 'gone' };
    open.add(wcId);
    const o = sanitize(opts);
    try {
      const total = await totalPages(wc, o);
      const ranges = parseRanges(o.pages, total);
      if (ranges === null) return { error: 'pages', total };
      const buf = await wc.printToPDF(pdfOptions(o, ranges));
      fs.mkdirSync(tmpDir(), { recursive: true });
      const file = path.join(tmpDir(), `${crypto.randomBytes(6).toString('hex')}.pdf`);
      fs.writeFileSync(file, buf);
      // the screen closed while the PDF was being generated: no file is left behind
      if (!open.has(wcId)) { discard(file); return { error: 'gone' }; }
      const old = lastFile.get(wcId);
      if (old) discard(old);
      lastFile.set(wcId, file);
      return { url: `file:///${file.replace(/\\/g, '/')}#toolbar=0&navpanes=0&view=Fit`, pages: countPages(buf), total };
    } catch (err) {
      return { error: 'failed', message: String(err?.message || err).slice(0, 200) };
    }
  });
  handleUi('print:done', (_e, wcId) => {
    const f = lastFile.get(wcId);
    if (f) discard(f);
    lastFile.delete(wcId);
    open.delete(wcId);
    return true;
  });

  // straight to the chosen printer, with the screen's options (without Windows' dialog)
  handleUi('print:run', async (_e, wcId, printer, opts) => {
    const wc = pageOf(wcId);
    if (!wc || typeof printer !== 'string') return { ok: false, reason: 'gone' };
    const o = sanitize(opts);
    const total = await totalPages(wc, o).catch(() => Infinity);
    const ranges = parseRanges(o.pages, total);
    if (ranges === null) return { ok: false, reason: 'pages' };
    const m = { default: 'default', none: 'none', minimum: 'printableArea' }[o.margins];
    return new Promise((resolve) => {
      wc.print({
        silent: true, deviceName: printer, copies: o.copies, landscape: o.landscape, color: o.color,
        pageSize: o.pageSize, margins: { marginType: m }, scaleFactor: o.scale, printBackground: o.background,
        duplexMode: o.duplex, ...(ranges.length ? { pageRanges: ranges } : {}),
        ...(o.headerFooter ? { header: wc.getTitle(), footer: wc.getURL() } : {}),
      }, (ok, reason) => resolve({ ok, reason: ok ? '' : String(reason || '') }));
    });
  });
  // Windows' print dialog (the printer driver's options)
  handleUi('print:system', (_e, wcId) => { const wc = pageOf(wcId); if (wc) wc.print({}, () => {}); return !!wc; });

  handleUi('print:pdf', async (e, wcId, opts) => {
    const wc = pageOf(wcId);
    if (!wc) return { ok: false };
    const o = sanitize(opts);
    const total = await totalPages(wc, o).catch(() => Infinity);
    const ranges = parseRanges(o.pages, total);
    if (ranges === null) return { ok: false, reason: 'pages' };
    const { BrowserWindow } = require('electron');
    const name = `${(wc.getTitle() || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'page'}.pdf`;
    const target = process.env.KONA_PDF_TARGET; // tests: without the save dialog
    const r = target ? { canceled: false, filePath: target } : await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: path.join(app.getPath('downloads'), name), filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, reason: 'canceled' };
    const buf = await wc.printToPDF(pdfOptions(o, ranges));
    fs.writeFileSync(r.filePath, buf);
    return { ok: true, path: r.filePath, pages: countPages(buf) };
  });

  // when Kona closes, leftover previews go away
  app.on('will-quit', () => { try { fs.rmSync(tmpDir(), { recursive: true, force: true }); } catch { /* in use */ } });
}

module.exports = { register, PREVIEW_PARTITION, parseRanges };
