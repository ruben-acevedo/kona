// Compatibility for extension APIs missing in Electron. electron-chrome-extensions completes the
// `chrome` object (chrome.commands, chrome.action…), but Electron also exposes `browser` (the name
// of the APIs in Firefox) without those additions; extensions like uBlock Origin Lite prefer `browser`
// and stopped at the first error (browser.commands undefined), leaving the popup empty. Here `browser`
// gets what's missing from `chrome`, and chrome.commands exists even without the library.
// Only runs in service workers and extension pages (chrome-extension://), never on sites.
const { contextBridge } = require('electron');

function shim() {
  const c = globalThis.chrome;
  if (!c) return;
  const event = () => ({ addListener() {}, removeListener() {}, hasListener() { return false; }, hasListeners() { return false; } });
  const commands = c.commands || { onCommand: event(), getAll: (cb) => { const r = Promise.resolve([]); if (cb) r.then(cb); return r; } };
  if (!c.commands && !Object.isFrozen(c)) c.commands = commands;
  const b = globalThis.browser;
  if (b && b !== c && !Object.isFrozen(b)) {
    // the complete versions (chrome.tabs that sees Kona's tabs etc.) apply to `browser` too
    for (const k of Object.keys(c)) if (b[k] !== c[k]) { try { b[k] = c[k]; } catch { /* somente leitura */ } }
    if (!b.commands) { try { b.commands = commands; } catch { /* somente leitura */ } }
  }
}

// extension service workers (their preload has no location) and chrome-extension:// pages
const isExtension = process.type === 'service-worker' || (typeof location !== 'undefined' && location.protocol === 'chrome-extension:');
if (isExtension) {
  try {
    if ('executeInMainWorld' in contextBridge) contextBridge.executeInMainWorld({ func: shim });
  } catch { /* context without access to the main world: carry on without */ }
}
