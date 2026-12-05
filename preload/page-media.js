// Global media control (N16): keeps the media buttons the page registers
// (navigator.mediaSession.setActionHandler: play, pause, previous/next track) so Kona's ♪ panel
// can trigger them, like Chrome's media control. Also reports what is playing (title,
// artist, artwork). Main frame only. Messages with the page use randomly named
// events, and the replaced function looks native (toString like Chrome's).
const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  const ev = `__kona_media_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

  contextBridge.executeInMainWorld({
    args: [ev],
    func: (ev) => {
      const ms = navigator.mediaSession;
      if (!ms || typeof ms.setActionHandler !== 'function') return;
      const handlers = new Map();
      const proto = Object.getPrototypeOf(ms);
      const original = proto.setActionHandler;
      const setActionHandler = function setActionHandler(action, handler) {
        const r = original.call(this, action, handler);
        if (typeof handler === 'function') handlers.set(action, handler); else handlers.delete(action);
        return r;
      };
      const prevToString = Function.prototype.toString;
      const fakes = new WeakSet();
      const toString = function toString() {
        return fakes.has(this) ? `function ${this.name}() { [native code] }` : prevToString.call(this);
      };
      fakes.add(setActionHandler);
      fakes.add(toString);
      Function.prototype.toString = toString;
      Object.defineProperty(proto, 'setActionHandler', { value: setActionHandler, writable: true, configurable: true, enumerable: true });

      const media = () => [...document.querySelectorAll('video, audio')];
      const abs = (src) => { try { return new URL(src, location.href).href; } catch { return ''; } };
      window.addEventListener(`${ev}:q`, () => {
        const m = ms.metadata;
        const art = (m?.artwork || []).map((a) => a?.src).filter(Boolean);
        window.dispatchEvent(new CustomEvent(`${ev}:r`, {
          detail: JSON.stringify({
            title: m?.title || '', artist: m?.artist || '', album: m?.album || '',
            artwork: art.length ? abs(art[art.length - 1]) : '',
            actions: [...handlers.keys()],
          }),
        }));
      });
      window.addEventListener(`${ev}:a`, (e) => {
        const action = String(e.detail);
        const h = handlers.get(action);
        if (h) { try { h({ action }); } catch { /* the page's problem */ } return; }
        // no registered button: plays/pauses the page's videos and audio
        if (action === 'pause') for (const el of media()) el.pause();
        if (action === 'play') media().find((el) => el.paused && el.currentSrc)?.play().catch(() => {});
      });
    },
  });

  let reply = null;
  window.addEventListener(`${ev}:r`, (e) => { reply = e.detail; });
  ipcRenderer.on('media:query', () => {
    reply = null;
    window.dispatchEvent(new CustomEvent(`${ev}:q`));
    let data = null;
    try { data = JSON.parse(reply); } catch { /* page without mediaSession */ }
    ipcRenderer.send('media:state', data);
  });
  ipcRenderer.on('media:action', (_e, action) => window.dispatchEvent(new CustomEvent(`${ev}:a`, { detail: String(action) })));
}

// Picture in picture (D11): main keeps the floating video window snapping to the screen edges while it's open.
// Every frame (embedded players too); the events bubble from the video to the document.
document.addEventListener('enterpictureinpicture', () => ipcRenderer.send('media:pip', true), true);
document.addEventListener('leavepictureinpicture', () => ipcRenderer.send('media:pip', false), true);
