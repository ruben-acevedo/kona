'use strict';
// "Take screenshot" (Ctrl+Shift+S, a page's right-click menu or ">"): a dark layer over the page. A click copies the element under
// the mouse, whole even where it goes past the screen, a drag copies an area, and two buttons copy what is on the screen
// or the whole page. Read and copied by main/features/screenshot.js.

const DRAG = 5; // px the mouse may shake in a click
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);
const shotEl = document.createElement('div');
shotEl.id = 'shot'; shotEl.hidden = true; shotEl.tabIndex = -1; shotEl.setAttribute('role', 'application');
shotEl.innerHTML = '<div class="sh-box" hidden></div><span class="sh-size" aria-hidden="true" hidden></span><div class="sh-bar"><button class="btn-secondary"></button><button class="btn-secondary"></button></div>';
document.body.append(shotEl);
const [shotBox, shotSize, shotBar] = shotEl.children, [shotVisible, shotFull] = shotBar.children;
// turn: changes when the layer closes, so late answers are dropped. mouse: where it is, in the page's view; from: where it was pressed;
// area: what is being dragged, in screen pixels; busy: the image is on its way; released: when Enter is let go
const shot = { turn: 0, id: 0, mouse: null, from: null, area: null, busy: false, released: null };

/** What a drag between two points marks, in whole screen pixels of a view of that size, whichever way it went. */
function areaBetween(a, b, [width, height], scale) {
  const at = (v, size) => Math.round(Math.max(0, Math.min(size, v)) * scale);
  const xs = [at(a.x, width), at(b.x, width)], ys = [at(a.y, height), at(b.y, height)];
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.abs(xs[1] - xs[0]), height: Math.abs(ys[1] - ys[0]) };
}

/** Only pages: not the new tab, Settings, Kona's warnings nor its windows over the page. */
const canCapture = (t) => !!t?.wv && !t.pending && !t.blocked && !isInternal(t.url) && !ovOpen() && !$('.sheet.show');

function takeScreenshot() {
  const t = active();
  if (!shotEl.hidden) { leaveShot(); return; }
  if (!canCapture(t)) return;
  closeMenu(true);
  const r = t.wv.getBoundingClientRect();
  Object.assign(shotEl.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  Object.assign(shot, { id: t.wv.getWebContentsId(), mouse: null, from: null, area: null, busy: false });
  shotEl.setAttribute('aria-label', tl('Take screenshot: click an element, drag an area or press Tab for the page buttons, Esc goes back'));
  shotVisible.textContent = tl('Visible page'); shotFull.textContent = tl('Full page');
  shotEl.classList.remove('busy');
  drawShot(null);
  shotEl.hidden = false;
  if (document.activeElement?.tagName === 'WEBVIEW') document.activeElement.blur(); // else the page keeps the keys (AD5)
  shotEl.focus({ preventScroll: true });
  sfx.play('open');
  followMouse(shot.turn);
}
/** Asks for the element under the mouse while the layer is open; also with the mouse still, as the page may move under it. */
async function followMouse(turn) {
  let asked = null, when = 0, scroll = null;
  while (turn === shot.turn) {
    const { mouse } = shot;
    if (!shot.busy && (mouse !== asked || Date.now() - when > 250)) {
      asked = mouse; when = Date.now();
      const got = await api?.ctxDo(shot.id, 'shotAim', { ...(mouse || { view: { left: shotEl.offsetLeft, top: shotEl.offsetTop, width: shotEl.offsetWidth, height: shotEl.offsetHeight } }), scale: devicePixelRatio }).catch(() => null);
      if (turn !== shot.turn) return;
      if (got && !shot.busy) {
        if (scroll !== null && got.scroll !== scroll) { leaveShot(); return; }
        scroll = got.scroll;
      }
      if (!shot.busy && !shot.area) drawShot(got && !onBar() ? got.box : null);
    }
    await new Promise((r) => setTimeout(r, 30));
  }
}
/** The clear box in the dark layer, with its size when it's being dragged. */
function drawShot(px, sized = false) {
  shotBox.hidden = !px; shotSize.hidden = !px || !sized;
  shotEl.classList.toggle('aimed', !!px);
  if (!px) return;
  const k = devicePixelRatio, w = shotEl.offsetWidth, h = shotEl.offsetHeight, over = 4; // its border goes just past the view when the element does
  const left = Math.max(-over, px.x / k), top = Math.max(-over, px.y / k), right = Math.min(w + over, (px.x + px.width) / k), bottom = Math.min(h + over, (px.y + px.height) / k);
  Object.assign(shotBox.style, { left: `${left}px`, top: `${top}px`, width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, bottom - top)}px` });
  if (!sized) return;
  shotSize.textContent = `${px.width} × ${px.height}`;
  const { offsetWidth: sw, offsetHeight: sh } = shotSize;
  shotSize.style.transform = `translate(${Math.max(8, Math.min(right - sw, w - sw - 8))}px, ${bottom + 8 + sh + 8 <= h ? bottom + 8 : Math.max(8, bottom - sh - 8)}px)`;
}
/** Takes it off the screen. Whatever was on its way isn't copied. refocus: the page gets the keyboard. */
function closeShot(refocus = false) {
  if (shotEl.hidden) return;
  shot.turn++;
  shot.from = shot.area = null; // the button may still be down
  shotEl.hidden = true;
  api?.ctxDo(shot.id, 'shotEnd');
  if (refocus) active()?.wv?.focus();
}
function leaveShot() { closeShot(true); sfx.play('close'); }
/** what: { x, y } of an element, { area }, or { page }: 'visible' or 'full'. */
async function copyShot(what) {
  const { turn, id } = shot;
  shot.busy = true;
  shotEl.classList.add('busy');
  const got = await api?.ctxDo(id, 'capture', { ...what, scale: devicePixelRatio }).catch(() => null);
  await shot.released; // held down, it would go on in the page
  if (turn !== shot.turn) return;
  closeShot(shotEl.contains(document.activeElement)); // a long page takes seconds: the person may be writing an address by now
  sfx.play(got ? 'select' : 'close');
  toast(!got ? tl('Couldn’t capture this page') : got.cut ? tl('Page too long: the image was cut') : tl('Screenshot copied'));
}

/** The mouse is on the buttons: it isn't looking for an element. */
const onBar = () => !shot.from && shotBar.matches(':hover');
const inShot = (e) => { const r = shotEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
shotEl.addEventListener('pointermove', (e) => {
  if (shot.busy) return;
  if (onBar()) { shot.mouse = null; drawShot(null); return; }
  shot.mouse = inShot(e);
  if (!shot.from) return;
  if (!shot.area) {
    if (Math.hypot(shot.mouse.x - shot.from.x, shot.mouse.y - shot.from.y) < DRAG) return;
    sfx.play('tick');
  }
  shot.area = areaBetween(shot.from, shot.mouse, [shotEl.offsetWidth, shotEl.offsetHeight], devicePixelRatio);
  drawShot(shot.area, true);
});
shotEl.addEventListener('pointerleave', () => { if (!shot.from && !shot.busy) { shot.mouse = null; drawShot(null); } });
shotEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || shot.busy || shotBar.contains(e.target)) return;
  shotEl.setPointerCapture(e.pointerId); // a drag goes on past the edges of the page
  shot.from = inShot(e);
});
shotEl.addEventListener('pointerup', (e) => {
  const { from, area } = shot;
  if (e.button !== 0 && from) { shot.from = shot.area = null; drawShot(null); return; } // the left one was let go while another was down
  if (e.button !== 0 || !from || shot.busy) return;
  shot.from = null;
  if (!area) { copyShot(from); guardSecondClick(e); return; }
  if (area.width && area.height) { copyShot({ area }); return; }
  shot.area = null; drawShot(null); // a line: nothing to copy
});
shotEl.addEventListener('pointercancel', () => { shot.from = shot.area = null; drawShot(null); });
shotEl.addEventListener('mousedown', (e) => e.preventDefault()); // keeps the keyboard
shotEl.addEventListener('contextmenu', (e) => e.preventDefault());
shotEl.addEventListener('wheel', () => { if (!shot.busy) leaveShot(); }, { passive: true });
shotEl.addEventListener('focusout', (e) => { if (!shot.busy && !shotEl.contains(e.relatedTarget)) closeShot(); }); // another window or a shortcut took the keyboard
addEventListener('resize', () => closeShot(true));
for (const [button, page] of [[shotVisible, 'visible'], [shotFull, 'full']]) button.addEventListener('click', (e) => {
  if (shot.busy) return;
  sfx.play('tick');
  drawShot(null);
  copyShot({ page });
  if (e.detail) guardSecondClick(e); // 0: the keyboard
});
shotEl.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return; // the browser's own shortcuts
  if (e.key === 'Enter' && !e.repeat) shot.released = new Promise((ok) => { for (const type of ['keyup', 'blur']) addEventListener(type, ok, { once: true }); });
  if (e.key === ' ' && shotBar.contains(e.target)) return; // it presses the button
  if (e.key === 'Escape' || (SCROLL_KEYS.has(e.key) && !shot.busy)) leaveShot();
  else if (e.key !== 'Tab') return;
  else if (!shot.busy) {
    const buttons = [shotVisible, shotFull], i = buttons.indexOf(document.activeElement);
    buttons.at(e.shiftKey ? Math.max(i, 0) - 1 : (i + 1) % 2).focus();
    sfx.play('tick');
  }
  e.preventDefault();
  e.stopPropagation();
});
