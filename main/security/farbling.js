'use strict';
// Fingerprinting protection by noise ("farbling", AC3b), as Brave does it: what fingerprinting scripts read to tell a
// browser apart (canvas pixels, audio samples, processor cores, plugins, speech voices) comes out slightly different
// on each site and in each session, so the same person can't be followed from one site to another or across visits.
// The values stay realistic, so sites keep working; the same site gets the same values for the whole session.
// Brave does this inside Blink; Kona, like Brave for iOS (whose WebKit allows no such change), does it in JavaScript,
// in the page's own world before its scripts run:
// - canvas (getImageData, toDataURL, toBlob, convertToBlob, WebGL readPixels): Brave's PerturbPixels, ported
//   (third_party/blink/renderer/core/farbling/brave_session_cache.cc): some bits of some pixels flip, chosen from
//   a hash of the picture keyed with the site's secret;
// - audio (AnalyserNode, AudioBuffer): scaled by a factor between 0.999 and 1 (Brave's desktop "balanced" level);
// - hardwareConcurrency, plugins and speech voices: Brave for iOS's ios/browser/brave_shields/resources/farbling.ts.
// shortcut: Web Workers and frames that start loading before the page has run (they get it at commit) keep the
// real values; Brave reaches them from inside Blink. Cover workers if a fingerprinting script is seen using them.
const crypto = require('crypto');
const { app, ipcMain, webFrameMain } = require('electron');
const paths = require('../paths');

const SESSION = crypto.randomBytes(32); // a new one each time Kona starts: the values change between sessions
const WEB = /^https?:/;
let gate = () => false; // (webContents, the tab's address) → protection on there? (session-policy.js)

/* ───────────── What each site gets (Brave's MakeFarblingArgs) ───────────── */
const PLUGIN_PARTS = [['Chrome', 'Chromium', 'Brave', 'Web', 'Browser', 'OpenSource', 'Online', 'JavaScript', 'WebKit', 'Web-Kit', 'WK', ''],
  ['PDF', 'Portable Document Format', 'portable-document-format', 'document', 'doc', 'PDF and PS', 'com.adobe.pdf', ''],
  ['Viewer', 'Renderer', 'Display', 'Plugin', 'plug-in', 'plug in', 'extension', '']];
const VOICES = ['Hubert', 'Vernon', 'Rudolph', 'Clayton', 'Irving', 'Wilson', 'Alva', 'Harley', 'Beauregard', 'Cleveland', 'Cecil', 'Reuben', 'Sylvester', 'Jasper'];

/** The values for one site in one profile: the same all session long. */
function argsFor(partition, site) {
  const token = crypto.createHmac('sha256', SESSION).update(`${partition} ${site}`).digest();
  let n = 0;
  const next = () => crypto.createHmac('sha256', token).update(String(n++)).digest().readUInt32LE(0) / 0x100000000; // [0, 1)
  const pick = (list) => list[Math.floor(next() * (list.length - 1))]; // as Brave's NextElement (never the last)
  const name = () => PLUGIN_PARTS.map(pick).filter(Boolean).join(' ');
  const plugins = Array.from({ length: 1 + Math.floor(next() * 2) }, () => ({
    name: name(), filename: '', description: name(),
    mimeTypes: Array.from({ length: 1 + Math.floor(next() * 2) }, () => ({ suffixes: 'pdf', type: 'application/pdf', description: name() })),
  }));
  return {
    seed: [0, 4, 8, 12].map((i) => token.readUInt32LE(i)), // the canvas key
    fudge: 0.999 + next() / 1000,
    voice: pick(VOICES), voiceScale: next(), cores: next(), plugins,
  };
}

/* ───────────── In the page (its main world) ───────────── */
function farble(args) {
  const natives = new WeakMap(); // Kona's stand-in → the browser's own function (for toString)
  const done = new WeakSet(); // windows already covered
  const M = 0xffffffffffffffffn;
  const lfsr = (v) => ((v >> 1n) | (((v << 62n) ^ (v << 61n)) & (~(~0n << 63n) << 62n) & M)) & M; // Brave's lfsr_next

  /** Brave's PerturbPixels: a 32-byte key from the pixels and the site's secret picks which bits flip. */
  function perturb(data) {
    const pixels = Math.floor(data.length / 4);
    if (!pixels) return;
    // shortcut: Brave keys an HMAC-SHA256; here four keyed 32-bit lanes (murmur-style): the secret is what matters
    const h = args.seed.slice();
    for (let i = 0; i < data.length; i++) {
      const lane = i & 3;
      h[lane] = Math.imul(h[lane] ^ data[i], 0x5bd1e995) >>> 0;
      h[lane] = (h[lane] ^ (h[lane] >>> 13)) >>> 0;
    }
    const key = [];
    for (let r = 0; r < 8; r++) {
      let x = (h[r & 3] ^ Math.imul(r + 1, 0x9e3779b9) ^ h[(r + 1) & 3]) >>> 0;
      x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0; x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0; x = (x ^ (x >>> 16)) >>> 0;
      key.push(x & 255, (x >>> 8) & 255, (x >>> 16) & 255, x >>> 24);
    }
    let v = key.slice(0, 8).reduce((acc, b, i) => acc | (BigInt(b) << BigInt(8 * i)), 0n);
    const count = BigInt(pixels);
    for (const k of key) {
      let bit = k;
      for (let j = 0; j < 16; j++) {
        if (j % 8 === 0) bit = k;
        const at = 4 * Number(v % count) + Number(v % 3n);
        data[at] ^= bit & 1;
        bit >>= 1;
        v = lfsr(v);
      }
    }
  }

  function apply(win) {
    if (!win || done.has(win)) return;
    done.add(win);
    const define = (obj, prop, desc) => Object.defineProperty(obj, prop, { ...Object.getOwnPropertyDescriptor(obj, prop), ...desc });
    /** Replaces a method; the stand-in has the original's name and length and reads as native code. */
    const method = (proto, name, make) => {
      const orig = proto && proto[name];
      if (typeof orig !== 'function') return;
      const fn = make(orig);
      Object.defineProperty(fn, 'length', { value: orig.length });
      natives.set(fn, orig);
      define(proto, name, { value: fn });
    };
    const getter = (proto, name, make) => {
      const d = proto && Object.getOwnPropertyDescriptor(proto, name);
      if (!d?.get) return;
      const fn = make(d.get);
      natives.set(fn, d.get);
      define(proto, name, { get: fn });
    };
    method(win.Function.prototype, 'toString', (orig) => ({ toString() { return Reflect.apply(orig, natives.get(this) || this, []); } }).toString);

    // canvas
    const { HTMLCanvasElement: Canvas, OffscreenCanvas: Offscreen, CanvasRenderingContext2D: Ctx2D, OffscreenCanvasRenderingContext2D: OffCtx } = win;
    for (const C of [Ctx2D, OffCtx]) method(C?.prototype, 'getImageData', (orig) => ({ getImageData(...a) { const img = Reflect.apply(orig, this, a); perturb(img.data); return img; } }).getImageData);
    /** A copy of the canvas with the noise in, to export instead of it. */
    const noisy = (canvas, make) => {
      const { width, height } = canvas;
      if (!width || !height) return null;
      const copy = make(width, height);
      const ctx = copy.getContext('2d');
      ctx.drawImage(canvas, 0, 0);
      const img = Reflect.apply(natives.get(ctx.getImageData) || ctx.getImageData, ctx, [0, 0, width, height]); // without the noise twice
      perturb(img.data);
      ctx.putImageData(img, 0, 0);
      return copy;
    };
    const element = (w, h) => Object.assign(win.document.createElement('canvas'), { width: w, height: h });
    for (const name of ['toDataURL', 'toBlob']) {
      method(Canvas?.prototype, name, (orig) => ({ [name](...a) { let copy = null; try { copy = noisy(this, element); } catch { /* tainted or lost */ } return Reflect.apply(orig, copy || this, a); } })[name]);
    }
    method(Offscreen?.prototype, 'convertToBlob', (orig) => ({ convertToBlob(...a) { let copy = null; try { copy = noisy(this, (w, h) => new Offscreen(w, h)); } catch { /* lost */ } return Reflect.apply(orig, copy || this, a); } }).convertToBlob);
    for (const G of [win.WebGLRenderingContext, win.WebGL2RenderingContext]) {
      method(G?.prototype, 'readPixels', (orig) => ({ readPixels(...a) { const r = Reflect.apply(orig, this, a); if (a[6] instanceof Uint8Array || a[6] instanceof Uint8ClampedArray) perturb(a[6]); return r; } }).readPixels);
    }

    // audio: scaled a little (Brave's balanced level)
    const scale = (arr) => { if (arr) for (let i = 0; i < arr.length; i++) arr[i] *= args.fudge; };
    for (const name of ['getFloatFrequencyData', 'getByteFrequencyData', 'getByteTimeDomainData', 'getFloatTimeDomainData']) {
      method(win.AnalyserNode?.prototype, name, (orig) => ({ [name](...a) { const r = Reflect.apply(orig, this, a); scale(a[0]); return r; } })[name]);
    }
    const scaled = new WeakMap(); // AudioBuffer → channels already scaled (getChannelData hands out the buffer itself)
    method(win.AudioBuffer?.prototype, 'getChannelData', (orig) => ({ getChannelData(...a) {
      const data = Reflect.apply(orig, this, a);
      if (!scaled.has(this)) scaled.set(this, new Set());
      if (!scaled.get(this).has(a[0])) { scaled.get(this).add(a[0]); scale(data); }
      return data;
    } }).getChannelData);
    method(win.AudioBuffer?.prototype, 'copyFromChannel', (orig) => ({ copyFromChannel(...a) { const r = Reflect.apply(orig, this, a); if (!scaled.get(this)?.has(a[1])) scale(a[0]); return r; } }).copyFromChannel);

    // processor cores: between 2 and the real number
    getter(win.Navigator?.prototype, 'hardwareConcurrency', (orig) => ({ get hardwareConcurrency() {
      const real = Reflect.apply(orig, this, []);
      return real <= 2 ? real : 2 + Math.round((real - 2) * args.cores);
    } }).__lookupGetter__('hardwareConcurrency'));

    // plugins: one to three made-up PDF viewers after the real ones (Brave for iOS)
    try {
      const plugins = win.navigator.plugins;
      const proto = Object.getPrototypeOf(plugins);
      const real = plugins.length;
      const fakes = args.plugins.map((p) => {
        const plugin = Object.create(win.Plugin.prototype, { description: { value: p.description }, name: { value: p.name }, filename: { value: p.filename }, length: { value: p.mimeTypes.length } });
        p.mimeTypes.forEach((m, i) => {
          const mime = Object.create(win.MimeType.prototype, { suffixes: { value: m.suffixes }, type: { value: m.type }, description: { value: m.description } });
          Object.defineProperty(mime, 'enabledPlugin', { value: plugin });
          plugin[i] = mime; plugin[m.type] = mime;
        });
        plugin.item = (i) => plugin[i];
        return plugin;
      });
      fakes.forEach((p, i) => { proto[real + i] = p; proto[p.name] = p; });
      method(proto, 'item', (orig) => ({ item(i, ...rest) { return i < real ? Reflect.apply(orig, this, [i, ...rest]) : fakes[i - real] ?? null; } }).item);
      method(proto, 'namedItem', (orig) => ({ namedItem(name, ...rest) { return Reflect.apply(orig, this, [name, ...rest]) || fakes.find((p) => p.name === name) || null; } }).namedItem);
      getter(proto, 'length', (orig) => ({ get length() { return Reflect.apply(orig, this, []) + fakes.length; } }).__lookupGetter__('length'));
    } catch { /* no plugins here */ }

    // speech voices: a made-up one, speaking with a real voice (Brave for iOS)
    try {
      const Utterance = win.SpeechSynthesisUtterance;
      const synth = win.speechSynthesis;
      if (Utterance && synth) {
        let original, fake, given;
        const d = Object.getOwnPropertyDescriptor(Utterance.prototype, 'voice');
        const get = ({ get voice() { return given || Reflect.apply(d.get, this, []); } }).__lookupGetter__('voice');
        const set = ({ set voice(v) { if (v && v === fake && original) { given = v; Reflect.apply(d.set, this, [original]); } else { given = undefined; Reflect.apply(d.set, this, [v]); } } }).__lookupSetter__('voice');
        natives.set(get, d.get); natives.set(set, d.set);
        define(Utterance.prototype, 'voice', { get, set });
        method(Object.getPrototypeOf(synth), 'getVoices', (orig) => ({ getVoices(...a) {
          const voices = Reflect.apply(orig, this, a);
          if (!fake) {
            original = voices[Math.round(args.voiceScale * voices.length)];
            if (original) fake = Object.create(Object.getPrototypeOf(original), { name: { value: args.voice }, voiceURI: { value: original.voiceURI }, lang: { value: original.lang }, localService: { value: original.localService }, default: { value: false } });
          }
          if (fake) voices.push(fake);
          return voices;
        } }).getVoices);
      }
    } catch { /* no speech here */ }

    // frames the page makes itself (about:blank, same origin) are their own window, with the browser's own functions
    for (const name of ['contentWindow', 'contentDocument']) {
      getter(win.HTMLIFrameElement?.prototype, name, (orig) => ({ get [name]() {
        const r = Reflect.apply(orig, this, []);
        try { apply(name === 'contentWindow' ? r : r?.defaultView); } catch { /* another origin */ }
        return r;
      } }).__lookupGetter__(name));
    }
  }
  apply(window);
}

/** The script for a page or frame of a site. */
const scriptFor = (partition, site) => `(${farble})(${JSON.stringify(argsFor(partition, site))});`;

/* ───────────── Wiring ───────────── */
const attached = new WeakSet();
function attach(ses) {
  if (attached.has(ses)) return;
  attached.add(ses);
  ses.registerPreloadScript({ type: 'frame', filePath: paths.preload('page-farbling.js') });
}

/** gateFn(webContents, the tab's address) → { partition, site } when protection is on there, else null. */
function init(gateFn) {
  gate = gateFn;
  // synchronous on purpose: before the page's first script
  ipcMain.on('farbling:start', (e, url) => {
    let out = '';
    try { const on = WEB.test(String(url)) && gate(e.sender, String(url)); if (on) out = scriptFor(on.partition, on.site); } catch { /* tab closed */ }
    e.returnValue = out;
  });
  app.on('web-contents-created', (_e, wc) => {
    if (wc.getType() !== 'webview') return;
    // sub-frames have no preload: theirs goes in at commit, with the values of the site in the tab (as Brave's root frame)
    wc.on('did-frame-navigate', (_e2, url, _code, _status, isMainFrame, processId, routingId) => {
      if (isMainFrame || !WEB.test(url)) return;
      let on = null; try { on = gate(wc, wc.getURL()); } catch { return; }
      if (on) webFrameMain.fromId(processId, routingId)?.executeJavaScript(scriptFor(on.partition, on.site)).catch(() => { /* the frame moved on */ });
    });
  });
}

module.exports = { attach, init, argsFor, farble, scriptFor };
