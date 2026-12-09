// Screen sharing (Meet, Teams, Zoom, Discord…), like Chrome: when a site asks
// (getDisplayMedia), the UI shows Kona's picker — entire screen, window or a Kona tab,
// with "Also share system audio" — and only what the person chooses is handed over. Asks every time.
// While sharing, the UI shows the "Sharing… · Stop sharing" bar (the stop request reaches
// the page through page-share.js, which ends the capture tracks).
const { desktopCapturer, webContents } = require('electron');
const { onUi } = require('../ipc');

let winFor = () => null; // window hosting a tab (webContents)
let broadcast = () => {}; // notice to every window

/**
 * Answers Electron. Declining is `null` (an empty object, with video requested, throws in the main
 * process). An error here can never bring Kona down: it becomes a refusal.
 */
function reply(callback, streams) {
  try { callback(streams); } catch (err) {
    console.error('screen share reply failed:', err?.message);
    if (streams) { try { callback(null); } catch { /* already answered */ } }
  }
}
const pending = new Map(); // id → { callback, sources, origin, wcId }
const active = new Map();  // id → { wcId, origin }
let seq = 0;

/** Wires the picker into a tab session (profile or private). */
function installShare(ses) {
  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    const frame = request.frame;
    let wc = null;
    try { wc = frame && webContents.fromFrame?.(frame); } catch { /* frame already closed */ }
    const origin = request.securityOrigin || (() => { try { return new URL(frame.url).origin; } catch { return ''; } })();
    const host = winFor(wc);
    if (!host || !request.videoRequested) { reply(callback, null); return; }
    // the picker opens right away; screens and windows (with thumbnails) arrive next — the 1st listing is slow
    const id = ++seq;
    const entry = { callback, sources: [], origin, wcId: wc?.id };
    pending.set(id, entry);
    host.webContents.send('share:pick', { id, origin, audio: !!request.audioRequested, sources: null });
    let sources = [];
    try {
      sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: true });
    } catch { /* no capture available */ }
    if (!pending.has(id)) return; // already cancelled
    entry.sources = sources;
    host.webContents.send('share:sources', {
      id,
      sources: sources
        .filter((s) => s.id.startsWith('screen') || !/(^| — )Kona$/.test(s.name)) // Kona's own window: use "Kona tab"
        .map((s) => ({ id: s.id, name: s.name, type: s.id.startsWith('screen') ? 'screen' : 'window', thumb: s.thumbnail.isEmpty() ? null : s.thumbnail.toDataURL(), icon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : null, display: s.display_id })),
    });
  }, { useSystemPicker: false });
}

function registerShare(opts) {
  winFor = opts.winFor;
  broadcast = opts.broadcast;
  // the picker's answer: { source } (screen/window), { tab } (a tab's webContents) or nothing (cancel)
  onUi('share:choice', (_e, id, choice) => {
    const p = pending.get(Number(id));
    if (!p) return;
    pending.delete(Number(id));
    if (!choice) { reply(p.callback, null); return; }
    let video = null;
    if (choice.source) video = p.sources.find((s) => s.id === choice.source) || null;
    else if (choice.tab) {
      const t = webContents.fromId(Number(choice.tab));
      if (t && !t.isDestroyed() && t.getType() === 'webview') video = t.mainFrame;
    }
    if (!video) { reply(p.callback, null); return; }
    const res = { video };
    if (choice.audio) res.audio = 'loopback'; // system audio (Windows)
    reply(p.callback, res);
    active.set(Number(id), { wcId: p.wcId, origin: p.origin });
    // closing or leaving the page ends the capture without any event from it
    const pageWc = p.wcId && webContents.fromId(p.wcId);
    if (pageWc && !pageWc.isDestroyed()) for (const ev of ['destroyed', 'did-navigate']) pageWc.once(ev, () => shareEndedFrom(p.wcId));
    broadcast('share:started', { id: Number(id), origin: p.origin, wcId: p.wcId, what: choice.source ? (choice.source.startsWith('screen') ? 'screen' : 'window') : 'tab' });
  });
  // "Stop sharing": the page ends the capture (page-share.js)
  onUi('share:stop', (_e, id) => {
    const a = active.get(Number(id));
    active.delete(Number(id));
    const wc = a?.wcId && webContents.fromId(a.wcId);
    if (wc && !wc.isDestroyed()) wc.send('share:stop');
    broadcast('share:ended', { id: Number(id) });
  });
}

/** The page reported that the capture ended (the site stopped sharing). */
function shareEndedFrom(wcId) {
  for (const [id, a] of active) {
    if (a.wcId === wcId) { active.delete(id); broadcast('share:ended', { id }); }
  }
}

module.exports = { installShare, registerShare, shareEndedFrom };
