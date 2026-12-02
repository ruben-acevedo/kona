// Kona's password manager (like Chrome's): save when signing in to a site, fill when the
// person picks the account, generate a strong password, import/export CSV and manage in Settings.
//
// Security:
// - Passwords are kept per profile in <userData>/passwords/<profile>.json, each one encrypted with
//   Windows' protection (safeStorage → DPAPI): only the person's Windows account can read them.
// - The page never asks for a password: the preload (page-passwords.js, in an isolated world) reports that a
//   field was focused; the UI shows the accounts; when one is chosen, the main process checks that the
//   frame's origin matches the password's and only then sends it to that frame.
// - The origin is always that of the frame that sent the message (e.senderFrame), never a value from the page.
// - Revealing, copying and exporting passwords in the management screen ask for Windows Hello (60 s grace).
const { app, ipcMain, safeStorage, dialog, clipboard, webContents, BrowserWindow } = require('electron');
const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { handleUi } = require('../ipc');
const { tl } = require('../i18n');
const { siteOf } = require('../security/session-policy');

let partitionFor = () => 'persist:kona'; // webContents (window or tab) → its profile partition (O7)
let win = () => null;
let broadcast = () => {};

/* ───────────── Armazenamento ───────────── */
const dir = () => path.join(app.getPath('userData'), 'passwords');
const fileFor = (partition) => path.join(dir(), `${partition.replace(/[^a-z0-9-]/gi, '_')}.json`);
const stores = new Map();
function store(partition) {
  if (!stores.has(partition)) {
    let data = { entries: [], never: [] };
    try { data = { ...data, ...JSON.parse(fs.readFileSync(fileFor(partition), 'utf8')) }; } catch { /* new */ }
    // valid JSON with null or the wrong type (damaged file) must not replace the lists
    for (const k of ['entries', 'never']) if (!Array.isArray(data[k])) data[k] = [];
    stores.set(partition, data);
  }
  return stores.get(partition);
}
function save(partition) {
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = `${fileFor(partition)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store(partition)));
  fs.renameSync(tmp, fileFor(partition));
  broadcast('pw:changed');
}
const enc = (text) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text).toString('base64') : null);
const dec = (b64) => { try { return safeStorage.decryptString(Buffer.from(b64, 'base64')); } catch { return null; } };

const originOf = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.origin : null; } catch { return null; } };
const hostOf = (origin) => { try { return new URL(origin).hostname; } catch { return ''; } };
/** Accounts that fit an origin: the same origin first, then the same site (subdomains). */
function matches(origin, partition) {
  const host = hostOf(origin);
  const site = siteOf(host);
  return store(partition).entries
    .filter((e) => e.origin === origin || (siteOf(hostOf(e.origin)) === site && new URL(e.origin).protocol === new URL(origin).protocol))
    .sort((a, b) => (b.origin === origin) - (a.origin === origin) || (b.used || 0) - (a.used || 0));
}
const publicEntry = (e, origin) => ({ id: e.id, username: e.username, origin: e.origin, host: hostOf(e.origin), exact: !origin || e.origin === origin, used: e.used || 0, updated: e.updated || 0 });

/** Saves or updates an account. `persist: false` leaves the write to the caller (import). */
function upsert({ origin, username, password }, partition, { persist = true } = {}) {
  const s = store(partition);
  const now = Date.now();
  const old = s.entries.find((e) => e.origin === origin && e.username === username);
  const pass = enc(password);
  if (!pass) return null;
  if (old) Object.assign(old, { pass, updated: now });
  else s.entries.push({ id: crypto.randomUUID(), origin, username, pass, created: now, updated: now, used: 0 });
  s.never = s.never.filter((o) => o !== origin);
  if (persist) save(partition);
  return old ? 'updated' : 'saved';
}

/* ───────────── Windows Hello ───────────── */
let authUntil = 0;
const HELLO_PS = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
[void][Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
$avail = Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])
if ("$avail" -ne 'Available') { Write-Output "unavailable:$avail"; exit }
$r = Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync($env:KONA_HELLO_MSG)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])
Write-Output "$r"
`;
// No Windows Hello on the computer or the account: allowed through (L4 decision). Any other state
// (busy, blocked by policy…) is a temporary or deliberate failure and refuses.
const HELLO_ABSENT = new Set(['unavailable:DeviceNotPresent', 'unavailable:NotConfiguredForUser']);
/** Asks for Windows Hello (PIN, fingerprint or face). Without Windows Hello set up, allowed through. */
function verifyUser() {
  if (Date.now() < authUntil) return Promise.resolve(true);
  if (process.platform !== 'win32') return Promise.resolve(true);
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', HELLO_PS], { windowsHide: true, timeout: 120000, env: { ...process.env, KONA_HELLO_MSG: tl('Kona wants to show or export your saved passwords.') } }, (err, out) => {
      const r = String(out || '').trim();
      if (!err && r === 'Verified') { authUntil = Date.now() + 60000; resolve(true); return; }
      resolve(!err && HELLO_ABSENT.has(r));
    });
  });
}

/* ───────────── CSV ───────────── */
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
const csvCell = (v) => (/[",\n\r]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

/* ───────────── Pages (preload page-passwords.js) ───────────── */
const fromPage = (e) => e.sender.getType() === 'webview' && e.senderFrame && originOf(e.senderFrame.url);
const pending = new Map(); // webContents.id → { origin, username, password, t, frame }
let suggestSeq = 0;
const suggestions = new Map(); // id → { wcId, frame, origin } | { wcId, save }

// Each tab has at most one live list and one live save offer: the new one replaces the previous. The offers
// (which hold the password/card in the clear) also go away with the tab and after OFFER_TTL without an answer.
const OFFER_TTL = 10 * 60 * 1000;
function keepSuggestion(id, sg) {
  for (const [k, v] of suggestions) if (v.wcId === sg.wcId && !!v.save === !!sg.save) suggestions.delete(k);
  suggestions.set(id, sg);
  if (sg.save) setTimeout(() => suggestions.delete(id), OFFER_TTL).unref?.();
}
function forgetTab(wcId) {
  pending.delete(wcId);
  for (const [k, v] of suggestions) if (v.wcId === wcId) suggestions.delete(k);
}

function offerSave(wcId) {
  const p = pending.get(wcId);
  if (!p || !p.password) return;
  pending.delete(wcId);
  const P = partitionFor(webContents.fromId(wcId));
  if (!P) return;
  const s = store(P);
  // password generated by Kona and used at sign-up: saved directly, as Chrome does
  if (p.generated) {
    upsert({ origin: p.origin, username: p.username, password: p.password }, P);
    webContents.fromId(wcId)?.hostWebContents?.send('pw:saved', { host: hostOf(p.origin) });
    return;
  }
  if (s.never.includes(p.origin)) return;
  const same = s.entries.find((e) => e.origin === p.origin && e.username === p.username);
  if (same && dec(same.pass) === p.password) { same.used = Date.now(); save(P); return; } // already saved
  const host = webContents.fromId(wcId)?.hostWebContents;
  const id = ++suggestSeq;
  keepSuggestion(id, { wcId, save: p, P });
  host?.send('pw:offer-save', { id, wcId, host: hostOf(p.origin), username: p.username, update: !!same || (!p.username && matches(p.origin, P).length === 1) });
}

function registerPageChannels() {
  // sign-in field focused: the UI shows the accounts (without passwords) and the generator on sign-ups
  ipcMain.on('pw:focus', (e, info) => {
    const origin = fromPage(e);
    if (!origin || !info || typeof info !== 'object') return;
    const P = partitionFor(e.sender);
    if (!P) return;
    const s = store(P);
    const accounts = matches(origin, P).map((x) => publicEntry(x, origin));
    const offerGenerate = !!info.newPassword && info.fieldType === 'password';
    if (!accounts.length && !offerGenerate) return;
    const id = ++suggestSeq;
    keepSuggestion(id, { wcId: e.sender.id, frame: e.senderFrame, origin, P });
    e.sender.hostWebContents?.send('pw:suggest', {
      id, wcId: e.sender.id, top: e.senderFrame === e.sender.mainFrame, rect: info.rect, accounts,
      generate: offerGenerate ? generatePassword() : null, never: s.never.includes(origin),
    });
  });
  ipcMain.on('pw:blur', (e) => { e.sender.hostWebContents?.send('pw:suggest-hide', e.sender.id); });
  // sign-in submitted: kept to offer saving once the page moves on (navigates) or in 2 s (single-page sites)
  ipcMain.on('pw:submit', (e, data) => {
    const origin = fromPage(e);
    if (!origin || !data || typeof data.password !== 'string' || !data.password || data.password.length > 512) return;
    if (!settingsOffer(partitionFor(e.sender))) return;
    const prev = pending.get(e.sender.id);
    const username = String(data.username || '').slice(0, 256) || (prev && prev.origin === origin ? prev.username : '');
    const generated = !!(prev?.generated && prev.password === data.password);
    pending.set(e.sender.id, { origin, username, password: data.password, t: Date.now(), generated });
    const wcId = e.sender.id;
    setTimeout(() => offerSave(wcId), 2000);
  });
  // first step of two-screen sign-ins (e.g. Google): the username, without a password
  ipcMain.on('pw:username', (e, username) => {
    const origin = fromPage(e);
    if (!origin || typeof username !== 'string' || !username || username.length > 256) return;
    pending.set(e.sender.id, { origin, username, password: '', t: Date.now() });
  });
}

/* ───────────── "Offer to save passwords" setting (comes from the UI) ───────────── */
// per profile: each window sends its profile's setting (O7)
const offerOff = new Set(); // partitions with "Offer to save passwords" off
const settingsOffer = (P) => !offerOff.has(P);

function generatePassword() {
  // 15 characters, like Chrome: upper and lower case letters, digits and symbols, no ambiguous ones
  const sets = ['abcdefghijkmnpqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '-_.!@#$%'];
  const all = sets.join('');
  const pick = (s) => s[crypto.randomInt(s.length)];
  const chars = sets.map(pick);
  while (chars.length < 15) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join('');
}

function registerPasswords(opts) {
  win = opts.win;
  broadcast = opts.broadcast;
  partitionFor = opts.partitionFor;
  registerPageChannels();
  handleUi('pw:set-offer', (e, on) => { const P = partitionFor(e.sender); if (on) offerOff.delete(P); else offerOff.add(P); return true; });

  // choosing an account (or the generated password) in the list: fills only the frame that asked, if the origin matches
  handleUi('pw:fill', (_e, suggestId, accountId, generated) => {
    const sg = suggestions.get(Number(suggestId));
    if (!sg?.frame || sg.frame.isDestroyed?.()) return false;
    if (originOf(sg.frame.url) !== sg.origin) return false;
    if (generated) {
      if (typeof generated !== 'string' || generated.length > 64) return false;
      sg.frame.send('pw:fill', { password: generated, generated: true });
      pending.set(sg.wcId, { origin: sg.origin, username: '', password: generated, t: Date.now(), generated: true });
      return true;
    }
    const entry = matches(sg.origin, sg.P).find((x) => x.id === accountId);
    if (!entry) return false;
    const password = dec(entry.pass);
    if (password == null) return false;
    entry.used = Date.now(); save(sg.P);
    sg.frame.send('pw:fill', { username: entry.username, password });
    return true;
  });
  handleUi('pw:never-here', (_e, suggestId) => {
    const sg = suggestions.get(Number(suggestId));
    const origin = sg?.origin || sg?.save?.origin;
    if (!origin || !sg.P) return false;
    const s = store(sg.P);
    if (!s.never.includes(origin)) s.never.push(origin);
    save(sg.P);
    return true;
  });
  // "Save password?" bubble: save (with the username the person may have edited) or never on this site
  handleUi('pw:save-answer', (_e, id, answer, username) => {
    const sg = suggestions.get(Number(id));
    suggestions.delete(Number(id));
    if (!sg?.save) return false;
    if (answer === 'never') { const s = store(sg.P); if (!s.never.includes(sg.save.origin)) s.never.push(sg.save.origin); save(sg.P); return 'never'; }
    if (answer !== 'save') return false;
    const user = typeof username === 'string' ? username.slice(0, 256) : sg.save.username;
    return upsert({ origin: sg.save.origin, username: user, password: sg.save.password }, sg.P);
  });

  // Gerenciamento (Settings → Passwords)
  handleUi('pw:list', (e) => {
    const s = store(partitionFor(e.sender));
    return { entries: s.entries.map((e) => publicEntry(e)).sort((a, b) => a.host.localeCompare(b.host) || a.username.localeCompare(b.username)), never: [...s.never], encryption: safeStorage.isEncryptionAvailable() };
  });
  handleUi('pw:reveal', async (ev, id) => {
    const e = store(partitionFor(ev.sender)).entries.find((x) => x.id === id);
    if (!e || !(await verifyUser())) return null;
    return dec(e.pass);
  });
  handleUi('pw:copy', async (ev, id) => {
    const e = store(partitionFor(ev.sender)).entries.find((x) => x.id === id);
    if (!e || !(await verifyUser())) return false;
    clipboard.writeText(dec(e.pass) || '');
    return true;
  });
  handleUi('pw:edit', async (ev, id, { username, password } = {}) => {
    const P = partitionFor(ev.sender);
    const e = store(P).entries.find((x) => x.id === id);
    if (!e || !(await verifyUser())) return false;
    if (typeof username === 'string') e.username = username.slice(0, 256);
    if (typeof password === 'string' && password) { const p = enc(password.slice(0, 512)); if (p) e.pass = p; }
    e.updated = Date.now();
    save(P);
    return true;
  });
  handleUi('pw:delete', (e, id) => { const P = partitionFor(e.sender); const s = store(P); s.entries = s.entries.filter((x) => x.id !== id); save(P); return true; });
  handleUi('pw:never-remove', (e, origin) => { const P = partitionFor(e.sender); const s = store(P); s.never = s.never.filter((o) => o !== origin); save(P); return true; });
  handleUi('pw:import', async (e) => {
    const P = partitionFor(e.sender);
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender) || win(), { title: tl('Import passwords'), filters: [{ name: 'CSV', extensions: ['csv'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const rows = parseCsv(fs.readFileSync(r.filePaths[0], 'utf8').replace(/^﻿/, ''));
    const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
    const col = (...names) => names.map((n) => head.indexOf(n)).find((i) => i >= 0);
    const iUrl = col('url', 'login_uri', 'website', 'origin');
    const iUser = col('username', 'login_username', 'login', 'email');
    const iPass = col('password', 'login_password');
    if (iUrl === undefined || iPass === undefined) return { error: tl('This file doesn’t look like a passwords export (it needs “url” and “password” columns).') };
    let added = 0, updated = 0, skipped = 0;
    for (const row of rows) {
      const origin = originOf((row[iUrl] || '').trim());
      const password = row[iPass] || '';
      if (!origin || !password) { skipped++; continue; }
      const res = upsert({ origin, username: iUser === undefined ? '' : (row[iUser] || '').trim(), password }, P, { persist: false });
      if (res === 'saved') added++; else if (res === 'updated') updated++; else skipped++;
    }
    if (added || updated) save(P); // one write (and one notice) for the whole file
    return { added, updated, skipped };
  });
  handleUi('pw:export', async (e) => {
    const P = partitionFor(e.sender);
    if (!(await verifyUser())) return { error: 'auth' };
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender) || win(), { title: tl('Export passwords'), defaultPath: 'Kona Passwords.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (r.canceled || !r.filePath) return null;
    const lines = ['name,url,username,password,note'];
    for (const e of store(P).entries) lines.push([hostOf(e.origin), `${e.origin}/`, e.username, dec(e.pass) || '', ''].map(csvCell).join(','));
    fs.writeFileSync(r.filePath, `${lines.join('\n')}\n`);
    return { count: store(P).entries.length };
  });

  // navigated after submitting the sign-in: time to offer saving
  app.on('web-contents-created', (_e, contents) => {
    if (contents.getType() !== 'webview') return;
    contents.on('did-navigate', () => { const p = pending.get(contents.id); if (p?.password) setTimeout(() => offerSave(contents.id), 400); });
    contents.on('destroyed', () => forgetTab(contents.id));
  });
}

/** Deleted profile: its vault leaves the disk and memory, along with pending offers and lists. */
function forgetProfile(P) {
  stores.delete(P);
  offerOff.delete(P);
  for (const [k, v] of suggestions) if (v.P === P) suggestions.delete(k);
  fs.rmSync(fileFor(P), { force: true });
  fs.rmSync(`${fileFor(P)}.tmp`, { force: true });
}

module.exports = { registerPasswords, verifyUser, forgetProfile };
