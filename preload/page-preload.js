// Page (tab) preload. Runs before each page's scripts.
//
// Chrome exposes window.chrome.app, .csi and .loadTimes on every page. In Electron the object comes
// empty, and Google sign-in uses that to spot an embedded browser: it refuses with
// "This browser or app may not be secure". We recreate those three as in Chrome.
const { contextBridge } = require('electron');

contextBridge.executeInMainWorld({
  func: () => {
    const c = window.chrome || {};
    if (c.app && c.csi && c.loadTimes) return;
    // native-looking functions (toString like Chrome's internal functions)
    const toStr = Function.prototype.toString;
    const natives = new WeakSet();
    const native = (name, fn) => {
      Object.defineProperty(fn, 'name', { value: name });
      natives.add(fn);
      return fn;
    };
    const patched = native('toString', function toString() {
      return natives.has(this) ? `function ${this.name}() { [native code] }` : toStr.call(this);
    });
    Function.prototype.toString = patched;
    const define = (obj, key, value) => Object.defineProperty(obj, key, { value, writable: true, configurable: true, enumerable: true });

    if (!c.app) {
      define(c, 'app', {
        isInstalled: false,
        InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
        RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
        getDetails: native('getDetails', () => null),
        getIsInstalled: native('getIsInstalled', () => false),
        installState: native('installState', (cb) => { if (typeof cb === 'function') setTimeout(() => cb('not_installed')); }),
        runningState: native('runningState', () => 'cannot_run'),
      });
    }
    const nav = () => performance.getEntriesByType('navigation')[0];
    const t0 = performance.timeOrigin;
    if (!c.csi) {
      define(c, 'csi', native('csi', () => ({
        startE: Math.round(t0),
        onloadT: Math.round(t0 + (nav()?.domContentLoadedEventEnd || performance.now())),
        pageT: performance.now(),
        tran: 15,
      })));
    }
    if (!c.loadTimes) {
      define(c, 'loadTimes', native('loadTimes', () => {
        const n = nav();
        const s = (ms) => (ms ? (t0 + ms) / 1000 : 0);
        const proto = n?.nextHopProtocol || 'http/1.1';
        const spdy = ['h2', 'h3'].includes(proto);
        const paint = performance.getEntriesByName('first-paint')[0]?.startTime;
        return {
          requestTime: s(n?.startTime || 0.001), startLoadTime: s(n?.startTime || 0.001), commitLoadTime: s(n?.responseStart),
          finishDocumentLoadTime: s(n?.domContentLoadedEventEnd), finishLoadTime: s(n?.loadEventEnd),
          firstPaintTime: s(paint), firstPaintAfterLoadTime: 0, navigationType: 'Other',
          wasFetchedViaSpdy: spdy, wasNpnNegotiated: spdy, npnNegotiatedProtocol: spdy ? proto : 'unknown',
          wasAlternateProtocolAvailable: false, connectionInfo: proto,
        };
      }));
    }
    if (!window.chrome) Object.defineProperty(window, 'chrome', { value: c, writable: true, configurable: false, enumerable: true });
  },
});

// Passkeys: Kona doesn't have the autofill list where Chrome suggests passkeys without interrupting
// ("conditional mediation"). Without it, Google sign-in's silent request turned into Windows'
// passkey dialog, opening on its own. Here pages are told that this mode doesn't exist
// (and a conditional request waits, without opening a dialog, until the page cancels it). Passkeys
// keep working when the person chooses "Use a passkey".
contextBridge.executeInMainWorld({
  func: () => {
    const PKC = window.PublicKeyCredential;
    if (PKC && typeof PKC.isConditionalMediationAvailable === 'function') {
      const fn = function isConditionalMediationAvailable() { return Promise.resolve(false); };
      Object.defineProperty(PKC, 'isConditionalMediationAvailable', { value: fn, writable: true, configurable: true });
    }
    const creds = navigator.credentials;
    if (creds && typeof creds.get === 'function') {
      const get = creds.get.bind(creds);
      const wrapped = function get_(options) {
        if (options && options.mediation === 'conditional' && options.publicKey) {
          return new Promise((_resolve, reject) => {
            const signal = options.signal;
            if (signal) {
              if (signal.aborted) { reject(new DOMException('The operation was aborted.', 'AbortError')); return; }
              signal.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')), { once: true });
            }
          });
        }
        return get(options);
      };
      Object.defineProperty(wrapped, 'name', { value: 'get' });
      try { Object.defineProperty(Object.getPrototypeOf(creds), 'get', { value: wrapped, writable: true, configurable: true }); } catch { /* no access: carry on without */ }
    }
  },
});

// Screen sharing: keeps the captures opened by the page so Kona's "Stop sharing" can
// end them (event coming from page-share.js) and reports when they have all ended.
contextBridge.executeInMainWorld({
  func: () => {
    const md = navigator.mediaDevices;
    if (!md || typeof md.getDisplayMedia !== 'function') return;
    const original = md.getDisplayMedia.bind(md);
    const live = new Set(); // capture tracks, clones included
    const check = () => { if (live.size && ![...live].some((t) => t.readyState === 'live')) { live.clear(); window.dispatchEvent(new CustomEvent('__kona_share_ended')); } };
    // track.stop() (how Meet & co. stop presenting) never fires 'ended': it must be watched too
    const watch = (t) => {
      live.add(t);
      t.addEventListener('ended', () => setTimeout(check, 0));
      const stop = t.stop; const clone = t.clone;
      Object.defineProperty(t, 'stop', { value: function () { stop.call(this); setTimeout(check, 0); }, writable: true, configurable: true });
      Object.defineProperty(t, 'clone', { value: function () { return watch(clone.call(this)); }, writable: true, configurable: true });
      return t;
    };
    const getDisplayMedia = function getDisplayMedia(constraints) {
      return original(constraints).then((stream) => { stream.getTracks().forEach(watch); return stream; });
    };
    Object.defineProperty(md, 'getDisplayMedia', { value: getDisplayMedia, writable: true, configurable: true });
    window.addEventListener('__kona_share_stop', () => {
      for (const t of [...live]) { t.stop(); t.dispatchEvent(new Event('ended')); }
      live.clear();
    });
  },
});

// While "Take screenshot" draws a part of the page out of view, Chromium tells the page of a new size at each piece, and an open menu
// would close. Here because listeners are called in the order they were added: the page's own come later. For `wait` ms from the last call.
if (process.isMainFrame) {
  const both = [window, visualViewport], size = () => [innerWidth, innerHeight, devicePixelRatio].join();
  let kept = null, turn = 0;
  for (const t of both) t.addEventListener('resize', (e) => { if (kept) e.stopImmediatePropagation(); });
  globalThis.konaDeaf = (wait) => {
    kept ||= size();
    const mine = ++turn;
    setTimeout(() => requestAnimationFrame(() => { // a page out of view hears nothing until it is seen again
      if (mine !== turn) return;
      const changed = kept !== size();
      kept = null;
      if (changed) for (const t of both) t.dispatchEvent(new Event('resize'));
    }), wait);
  };
}
