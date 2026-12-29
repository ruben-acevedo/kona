/* ───────────── UI sounds ─────────────
   Short, discreet sounds (PS5/iPhone style), synthesized with Web Audio: no files,
   no decoding, and each sound costs a few oscillators that switch themselves off in ~0.2 s.
   The AudioContext is created when the browser is idle, so the first sound isn't delayed.
   Can be turned off in Customize (settings.sounds). */
const sfx = (() => {
  let ctx = null;
  let master = null;
  let noise = null; // 50 ms of white noise, generated once (base of the key sound)
  let lastTick = 0;
  let lastKey = 0;
  let lastSelect = 0;
  let lastBig = 0; // last open/close sound: a "select" right after would be a duplicate sound
  let lastBigName = '';
  let lastAny = 0; // last sound of any kind
  let lastStrong = 0; // last sound that isn't a tick or a key (the "own sound" of whoever handled a click)

  function ensure() {
    if (ctx) return ctx;
    ctx = new AudioContext({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  (window.requestIdleCallback || setTimeout)(() => { try { ensure(); } catch { /* no audio */ } });

  /** A tone with a fast attack and exponential decay. f1 → f2 glides the frequency. */
  function tone(t, { f1, f2 = f1, dur, gain, type = 'sine', attack = 0.004 }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
    o.onended = () => g.disconnect();
  }

  const SOUNDS = {
    // passing over an item: a short, high "tick"
    tick: (t) => {
      tone(t, { f1: 1850, dur: 0.035, gain: 0.032 });
      tone(t, { f1: 3700, dur: 0.018, gain: 0.008 });
    },
    // choosing / changing an option: two partials, a little fuller
    select: (t) => {
      tone(t, { f1: 1046, dur: 0.09, gain: 0.05 });
      tone(t, { f1: 1568, dur: 0.07, gain: 0.025 });
    },
    // opening a panel: two rising notes, soft
    open: (t) => {
      tone(t, { f1: 587, f2: 700, dur: 0.14, gain: 0.04, type: 'triangle', attack: 0.008 });
      tone(t + 0.055, { f1: 880, f2: 1046, dur: 0.18, gain: 0.032, attack: 0.008 });
    },
    // typing: a short "tock" of filtered noise, like the iPhone keyboard (varies a little per key)
    key: (t) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.playbackRate.value = 0.85 + Math.random() * 0.3;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600 + Math.random() * 500;
      bp.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
      src.connect(bp).connect(g).connect(master);
      src.start(t);
      src.stop(t + 0.035);
      src.onended = () => g.disconnect();
      tone(t, { f1: 1500, dur: 0.012, gain: 0.012 });
    },
    // opening a tab: a soft rising bubble, with a light high shimmer at the end
    tabOpen: (t) => {
      tone(t, { f1: 392, f2: 660, dur: 0.2, gain: 0.045, attack: 0.012 });
      tone(t + 0.06, { f1: 1320, dur: 0.16, gain: 0.012, attack: 0.01 });
    },
    // closing a tab: the same bubble falling, lower and shorter
    tabClose: (t) => {
      tone(t, { f1: 620, f2: 330, dur: 0.17, gain: 0.036, attack: 0.01 });
      tone(t, { f1: 1240, f2: 660, dur: 0.07, gain: 0.006, attack: 0.006 });
    },
    // closing: a falling note, lower
    close: (t) => {
      tone(t, { f1: 784, f2: 523, dur: 0.13, gain: 0.026, type: 'triangle', attack: 0.006 });
    },
  };

  function play(name) {
    if (typeof settings !== 'undefined' && settings.sounds === false) return;
    if (document.body.classList.contains('warming')) return;
    try {
      ensure();
      if (ctx.state === 'suspended') ctx.resume();
      const now = performance.now();
      // moving the mouse quickly over a list doesn't turn into a machine gun of ticks
      if (name === 'tick') { if (now - lastTick < 40) return; lastTick = now; }
      if (name === 'key') { if (now - lastKey < 18) return; lastKey = now; }
      if (name === 'select' && now - lastBig < 150) return;
      // a click that already plays its own sound doesn't play two "select" in a row
      if (name === 'select') { if (now - lastSelect < 90) return; lastSelect = now; }
      // the same "big" sound requested twice at the same instant (e.g. closeSheet + its caller) plays once
      if (name !== 'tick' && name !== 'key' && name !== 'select') {
        if (name === lastBigName && now - lastBig < 120) return;
        lastBig = now; lastBigName = name;
      }
      lastAny = now;
      if (name !== 'tick' && name !== 'key') lastStrong = now;
      SOUNDS[name]?.(ctx.currentTime + 0.002);
      window.__sfxLog?.push(name); // tests only
    } catch { /* no audio: carry on in silence */ }
  }

  /* Everything that is Kona's (not a web page) has sound. Instead of a list of buttons (which forgot
     the new ones), it applies to any UI control: buttons, menu and list items, tabs,
     cards, select lists and checkboxes. Text fields don't tick on hover
     (hovering chooses nothing): they play "select" on entering and "key" on typing. */
  const CONTROL = [
    'button:not(:disabled)', 'select:not(:disabled)', '[role^="menuitem"]:not([aria-disabled="true"])', '[role="option"]', '[role="switch"]',
    '.tab:not(.active)', '#toolbar .addr', '.sb-item', '.sb-tab', '.sb-row', '.fav-item', '.ov-card', '.pf-row',
    '.share-item', '.pop-item', '.ext-pop-row', '.om-row', '.pw-opt',
    'label:has(> input:is([type="checkbox"], [type="radio"]))', 'label:has(> :is(select, input:is([type="checkbox"], [type="radio"])):not(:disabled))',
  ].join(', ');
  // click: whatever already plays its own sound (opens a panel, opens/closes a tab…) doesn't get a "select" on top
  const CLICK = CONTROL;
  const FIELD = 'input:not([type]), input:is([type="text"], [type="search"], [type="url"], [type="email"], [type="tel"], [type="number"], [type="password"]), textarea';

  let hovered = null;
  // Only a moving mouse ticks: when the UI repaints under a still mouse (switching
  // tabs, opening a subview), Chromium also fires "pointerover", and the tick would come out twice.
  // (the "pointerover" of a real movement comes before "pointermove": the position is still different)
  let px = -1, py = -1;
  document.addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; }, true);
  document.addEventListener('pointerover', (e) => {
    const el = e.target.closest?.(CONTROL) || null;
    const real = e.clientX !== px || e.clientY !== py;
    if (el && el !== hovered && !el.matches(FIELD) && real) play('tick');
    hovered = el;
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.(CLICK);
    // a label's text field or a select list play through focus/"change"; clicking the list only opens the options
    if (!el || el.matches('select, #toolbar .addr') || e.target.matches?.(FIELD)) return;
    // a checkbox label produces a second "click" on the box itself: counts once
    if (e.target.matches?.('input:is([type="checkbox"], [type="radio"])') && e.target.closest('label')) return;
    const t0 = performance.now();
    // after whoever handles the click: if it already played a sound (open, close, new tab…), don't repeat
    // (a tick doesn't count: when repainting, the new item under the mouse plays the "hover" tick)
    setTimeout(() => { if (lastStrong < t0) play('select'); }, 30);
  }, true);
  // select lists and checkboxes changed by keyboard (or through the options list)
  document.addEventListener('change', (e) => {
    if (!e.target.matches?.('select, input:is([type="checkbox"], [type="radio"])')) return;
    if (performance.now() - lastStrong < 60) return; // the click just played
    play('select');
  }, true);

  /* Text fields (the search bar and all the others): select on entering, key on typing */
  const ADDR = '#toolbar .addr input';
  document.addEventListener('focusin', (e) => { if (e.target.matches?.(FIELD)) play('select'); });
  document.addEventListener('keydown', (e) => {
    if (!e.target.matches?.(FIELD) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') play('key');
    else if (e.key === 'Enter' && e.target.matches(ADDR)) play('select');
  }, true);

  /* Keyboard (N20): moving with Tab or the arrows plays the same tick as the mouse passing over.
     Enter/Space on a button become a "click" and play its sound. If focus came from a window that
     just opened ("open" sound), the tick doesn't play on top. */
  let viaKeyboard = false;
  document.addEventListener('keydown', () => { viaKeyboard = true; }, true);
  document.addEventListener('pointerdown', () => { viaKeyboard = false; }, true);
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    // containers (menu, sidebar, window without buttons) get focus with tabindex -1: the sound is their "open"
    if (!viaKeyboard || el === document.body || el.tagName === 'WEBVIEW' || el.matches?.(FIELD)) return;
    if (el.tabIndex < 0 && !el.matches?.(CONTROL)) return; // focused container (menu, window): the sound is its "open"
    if (performance.now() - lastBig < 150) return;
    play('tick');
  });

  /** Nothing played in the last `ms`? (e.g. a notice that appears on its own gets a tick) */
  const quietFor = (ms) => performance.now() - lastAny > ms;

  return { play, quietFor };
})();
