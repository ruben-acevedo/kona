// Global media control (N16): follows the tabs playing video or audio (from every window) and
// serves the UI's ♪ panel: play/pause, previous/next track and go to the tab. The page's own
// buttons (navigator.mediaSession) arrive through page-media.js; without them, play/pause acts on the
// page's videos and audio.
const { ipcMain, webContents } = require('electron');
const { onUi, handleUi } = require('../ipc');

const sessions = new Map(); // webContents.id → { wcId, url, title, artist, artwork, playing, actions, priv }
let broadcast = () => {};
let winFor = () => null;

let pushTimer = null;
function push() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => broadcast('media:list', [...sessions.values()]), 60);
}
const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');

/** A tab (webview) starts being followed. */
function watchMedia(contents) {
  const query = () => { if (!contents.isDestroyed()) contents.send('media:query'); };
  const touch = (playing) => {
    const s = sessions.get(contents.id) || {
      wcId: contents.id, title: '', artist: '', artwork: '', actions: [],
      priv: !contents.session.isPersistent(), // private mode: only its own window shows it
    };
    s.url = contents.getURL();
    s.pageTitle = contents.getTitle();
    s.playing = playing;
    sessions.set(contents.id, s);
    push();
    query();
  };
  contents.on('media-started-playing', () => touch(true));
  contents.on('media-paused', () => { if (sessions.has(contents.id)) touch(false); });
  contents.on('page-title-updated', () => { const s = sessions.get(contents.id); if (s) { s.pageTitle = contents.getTitle(); query(); push(); } });
  // another page: what was playing ended
  contents.on('did-start-navigation', (e) => {
    if (e.isMainFrame && !e.isSameDocument && sessions.delete(contents.id)) push();
  });
  contents.once('destroyed', () => { if (sessions.delete(contents.id)) push(); });
}

function registerMedia(opts) {
  broadcast = opts.broadcast;
  winFor = opts.winFor;
  // what the page reported (title, artist, artwork, the buttons it has)
  ipcMain.on('media:state', (e, d) => {
    const s = sessions.get(e.sender.id);
    if (!s || !d || typeof d !== 'object') return;
    s.title = str(d.title);
    s.artist = str(d.artist);
    s.artwork = /^https?:\/\//i.test(d.artwork || '') ? str(d.artwork, 2000) : '';
    s.actions = Array.isArray(d.actions) ? d.actions.filter((a) => typeof a === 'string').slice(0, 20) : [];
    // playing/paused comes from Chromium's notices (they also cover audio outside the page)
    push();
  });
  handleUi('media:list', () => [...sessions.values()]);
  onUi('media:control', (_e, wcId, action) => {
    const s = sessions.get(Number(wcId));
    const wc = s && webContents.fromId(s.wcId);
    if (!wc || wc.isDestroyed()) return;
    if (action === 'focus') {
      const w = winFor(wc);
      if (!w) return;
      if (w.isMinimized()) w.restore();
      w.show();
      w.focus();
      w.webContents.send('ext:tab-select', wc.id); // the UI activates that webContents' tab
      return;
    }
    if (action === 'toggle') action = s.playing ? 'pause' : 'play';
    if (!['play', 'pause', 'previoustrack', 'nexttrack'].includes(action)) return;
    wc.send('media:action', action);
    setTimeout(() => { if (!wc.isDestroyed()) wc.send('media:query'); }, 400);
  });
  // the track can change without a pause (playlist): while something plays, check every so often
  setInterval(() => {
    for (const s of sessions.values()) if (s.playing) webContents.fromId(s.wcId)?.send('media:query');
  }, 4000).unref?.();
}

module.exports = { watchMedia, registerMedia };
