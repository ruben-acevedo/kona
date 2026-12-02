'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { load, memoryFiles, mockIpc } = require('./helpers');

const pdf = (pages) => Buffer.from(Array.from({ length: pages }, () => '/Type /Page\n').join('') + '/Type /Pages');

function setup({ pages = 3, target, tab = {} } = {}) {
  const ipc = mockIpc(), fs = memoryFiles(), app = new EventEmitter(), printed = [], pdfs = [], gate = {};
  fs.rm = (file, _o, done) => { fs.files.delete(file); done(gate.rmError ? new Error('busy') : null); };
  fs.rmSync = (file) => fs.files.delete(file);
  Object.assign(app, { getPath: (k) => k, whenReady: () => Promise.resolve() });
  let filter;
  const wc = { id: 8, isDestroyed: () => false, getType: () => 'webview', getTitle: () => tab.title ?? 'My: page?', getURL: () => 'https://p.test/',
    printToPDF: async (opts) => { pdfs.push(opts); if (gate.fail) throw new Error('x'.repeat(300)); if (gate.wait) await gate.wait; return pdf(opts.pageRanges ? opts.pageRanges.split(',').reduce((n, r) => { const [a, b = a] = r.split('-').map(Number); return n + b - a + 1; }, 0) : pages); },
    print: (opts, done) => { printed.push(opts); done(!gate.printFails, gate.printFails ? undefined : ''); }, getPrintersAsync: async () => { throw new Error('none'); } };
  const electron = { app, dialog: { showSaveDialog: async () => gate.save }, session: { fromPartition: () => ({ webRequest: { onBeforeRequest: (fn) => { filter = fn; } } }) },
    webContents: { fromId: (id) => (id === 8 ? wc : null) }, BrowserWindow: { fromWebContents: () => null } };
  const timers = [];
  const print = load('main/features/print.js', { electron, fs, '../ipc': ipc }, { process: { env: target ? { KONA_PDF_TARGET: target } : {} }, setTimeout: (fn) => { timers.push(fn); return 1; } });
  print.register();
  return { ipc, fs, app, printed, pdfs, gate, timers, wc, filter: () => filter, call: (k, ...a) => ipc.call('print:' + k, { sender: {} }, ...a) };
}

test('Print preview validates every kind of page range against the document length', async () => {
  const t = setup();
  const range = async (pages) => (await t.call('preview', 8, { pages })).error || 'ok';
  assert.deepEqual([await range('abc'), await range('0'), await range('5-3'), await range('9'), await range('1-0')], ['pages', 'pages', 'pages', 'pages', 'pages']);
  assert.deepEqual([await range('2-'), await range('1,3'), await range(' 1 - 2 ; 3'), await range('')], ['ok', 'ok', 'ok', 'ok']);
  assert.equal((await t.call('preview', 8, { pages: '2-' })).pages, 2);
  assert.equal((await t.call('preview', 9, {})).error, 'gone');
});

test('Print options fall back to safe defaults for unexpected values', async () => {
  const t = setup();
  await t.call('run', 8, 'P', { copies: 'x', scale: 5000, margins: 'huge', pageSize: 'Poster', duplex: 'diagonal', landscape: 1, color: false, headerFooter: false, background: 1, pages: 7 });
  assert.deepEqual([t.printed[0].copies, t.printed[0].scaleFactor, t.printed[0].margins.marginType, t.printed[0].pageSize, t.printed[0].duplexMode], [1, 200, 'default', 'A4', 'simplex']);
  assert.deepEqual([t.printed[0].landscape, t.printed[0].color, t.printed[0].printBackground, 'header' in t.printed[0]], [true, false, true, false]);
  await t.call('run', 8, 'P', { margins: 'minimum', copies: 0, scale: 1 });
  assert.deepEqual([t.printed[1].margins.marginType, t.printed[1].copies, t.printed[1].scaleFactor, t.printed[1].header], ['printableArea', 1, 10, 'My: page?']);
  const none = t.pdfs.at(-1);
  assert.equal(none.pageRanges, '');
  await t.call('preview', 8, { margins: 'none', headerFooter: false, pages: '1-2,3' });
  assert.deepEqual(t.pdfs.at(-1).margins, { top: 0, bottom: 0, left: 0, right: 0 });
  assert.equal(t.pdfs.at(-1).pageRanges, '1-2,3');
});

test('Print runs report refusals, failures and a missing printer or tab', async () => {
  const t = setup();
  assert.deepEqual(await t.call('run', 9, 'P', {}), { ok: false, reason: 'gone' });
  assert.deepEqual(await t.call('run', 8, 5, {}), { ok: false, reason: 'gone' });
  assert.deepEqual(await t.call('run', 8, 'P', { pages: '9' }), { ok: false, reason: 'pages' });
  t.gate.printFails = true;
  assert.deepEqual(await t.call('run', 8, 'P', {}), { ok: false, reason: '' });
  assert.deepEqual(await t.call('printers', 9), []);
  assert.deepEqual(await t.call('printers', 8), []);
  assert.equal(t.call('system', 9), false);
  assert.equal(t.call('system', 8), true);
});

test('Preview files are replaced, discarded when the screen closes early and cleaned up on failure or quit', async () => {
  const t = setup();
  const first = await t.call('preview', 8, {});
  assert.match(first.url, /^file:\/\/\/temp\/kona-print\/[a-f0-9]{12}\.pdf#/);
  await t.call('preview', 8, { scale: 120 });
  assert.equal(t.fs.files.size, 1);
  t.gate.rmError = true;
  await t.call('preview', 8, { scale: 130 });
  assert.ok(t.timers.length > 0);
  t.timers.shift()();
  t.call('done', 8);
  t.call('done', 8);
  let release;
  t.gate.wait = new Promise((r) => { release = r; });
  const slow = t.call('preview', 8, { scale: 140 });
  await new Promise((r) => setImmediate(r));
  t.call('done', 8);
  release();
  assert.equal((await slow).error, 'gone');
  t.gate.wait = null;
  t.gate.fail = true;
  const failed = await t.call('preview', 8, { scale: 150 });
  assert.deepEqual([failed.error, failed.message.length], ['failed', 200]);
  t.app.emit('will-quit');
  t.fs.rmSync = () => { throw new Error('in use'); };
  t.app.emit('will-quit');
});

test('Save as PDF uses the test target or the save dialog and names files from the page title', async () => {
  const direct = setup({ target: 'out.pdf' });
  const saved = await direct.call('pdf', 8, { pages: '2' });
  assert.deepEqual([saved.ok, saved.path, saved.pages], [true, 'out.pdf', 1]);
  assert.equal(direct.fs.files.has('out.pdf'), true);
  assert.deepEqual(await direct.call('pdf', 9, {}), { ok: false });
  assert.deepEqual(await direct.call('pdf', 8, { pages: 'x' }), { ok: false, reason: 'pages' });
  const dialog = setup();
  dialog.gate.save = { canceled: false, filePath: 'chosen.pdf' };
  assert.equal((await dialog.call('pdf', 8, {})).path, 'chosen.pdf');
  dialog.gate.save = { canceled: true };
  assert.equal((await dialog.call('pdf', 8, {})).reason, 'canceled');
  dialog.gate.save = { canceled: false };
  assert.equal((await dialog.call('pdf', 8, {})).reason, 'canceled');
  const blank = setup({ tab: { title: '' } });
  blank.gate.save = { canceled: true };
  await blank.call('pdf', 8, {});
});

test('The preview session only loads local files from the preview folder', async () => {
  const t = setup();
  await new Promise((r) => setImmediate(r));
  const decide = (url) => { let result; t.filter()({ url }, (r) => { result = r; }); return result; };
  assert.deepEqual(decide('https://x.test/'), {});
  assert.deepEqual(decide('file:///temp/kona-print/a.pdf'), {});
  assert.deepEqual(decide('file:///etc/passwd'), { cancel: true });
  assert.deepEqual(decide('file:///C:%5Ctemp%5CKona-Print%5Ca.pdf'), {});
});
