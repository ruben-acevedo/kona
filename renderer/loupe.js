'use strict';
// The loupe of "Identify color": a still picture of the page laid exactly over it, so nothing moves while aiming, and a
// lens that enlarges the pixels around the one that counts. Mouse or arrows (Shift: 10 at a time), click or Enter, Esc.

const LENS = 11, LENS_CELL = 12; // pixels across, and how big each is drawn
const loupeEl = document.createElement('div');
loupeEl.id = 'loupe'; loupeEl.hidden = true; loupeEl.tabIndex = -1; loupeEl.setAttribute('role', 'application');
loupeEl.innerHTML = '<canvas class="lp-still"></canvas><canvas class="lp-lens"></canvas><span class="lp-hex" aria-hidden="true"></span>';
const shieldEl = document.createElement('div');
shieldEl.id = 'loupe-shield'; shieldEl.hidden = true;
document.body.append(loupeEl, shieldEl);
const [stillEl, lensEl, loupeHex] = loupeEl.children;
const loupe = { done: null, x: 0, y: 0, mouse: '', shield: 0 }; // x, y: the chosen pixel of the picture

const loupePixel = () => [...stillEl.getContext('2d').getImageData(loupe.x, loupe.y, 1, 1).data.subarray(0, 3)];
function hideLoupeShield() { clearTimeout(loupe.shield); loupe.shield = 0; shieldEl.hidden = true; }
function armLoupeShield(ms) { clearTimeout(loupe.shield); loupe.shield = setTimeout(hideLoupeShield, ms); }
function guardSecondClick(e) {
  hideLoupeShield();
  // a double click on the loupe: the first chooses and hides it; without this, the second would land on the page
  Object.assign(shieldEl.style, { left: `${e.clientX - 16}px`, top: `${e.clientY - 16}px`, width: '32px', height: '32px' });
  shieldEl.hidden = false;
  armLoupeShield(500);
}

/**
 * still: { width, height, data } from the main process (stillOf); view: where the page is in the window; at: where to start, in the window.
 * done(rgb, point, byKey) once: the color chosen and its place in the window, or nothing when it was left with Esc.
 */
function openLoupe({ width, height, data }, view, at, done) {
  hideLoupeShield();
  const picture = new ImageData(width, height), to = picture.data;
  for (let i = 0; i < to.length; i += 4) {
    const white = 255 - data[i + 3]; // see-through where the page paints nothing: the white behind every page
    to[i] = data[i + 2] + white; to[i + 1] = data[i + 1] + white; to[i + 2] = data[i] + white; to[i + 3] = 255;
  }
  Object.assign(stillEl, { width, height });
  stillEl.getContext('2d', { willReadFrequently: true }).putImageData(picture, 0, 0);
  Object.assign(stillEl.style, { width: `${width / devicePixelRatio}px`, height: `${height / devicePixelRatio}px` });
  Object.assign(loupeEl.style, { left: `${view.left}px`, top: `${view.top}px`, width: `${view.width}px`, height: `${view.height}px` });
  lensEl.width = lensEl.height = LENS * Math.round(LENS_CELL * devicePixelRatio);
  lensEl.style.width = lensEl.style.height = `${lensEl.width / devicePixelRatio}px`;
  loupeEl.setAttribute('aria-label', tl('Loupe: the arrows move it, Enter chooses, Esc goes back'));
  Object.assign(loupe, { done, mouse: '' });
  loupeEl.hidden = false;
  loupeEl.focus({ preventScroll: true });
  aimAt((at.x - view.left) * devicePixelRatio, (at.y - view.top) * devicePixelRatio);
  dictSay.textContent = loupeHex.textContent;
}
function aimAt(x, y) {
  loupe.x = Math.max(0, Math.min(stillEl.width - 1, Math.floor(x)));
  loupe.y = Math.max(0, Math.min(stillEl.height - 1, Math.floor(y)));
  const g = lensEl.getContext('2d'), size = lensEl.width, cell = size / LENS, half = (LENS - 1) / 2;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#808080'; g.fillRect(0, 0, size, size); // past the edge of the page
  g.drawImage(stillEl, loupe.x - half, loupe.y - half, LENS, LENS, 0, 0, size, size);
  g.fillStyle = 'rgba(128, 128, 128, .35)';
  for (let i = 1; i < LENS; i++) { g.fillRect(i * cell, 0, 1, size); g.fillRect(0, i * cell, size, 1); }
  // the one that counts, in black and white: seen on any color
  g.lineWidth = 2; g.strokeStyle = '#000'; g.strokeRect(half * cell - 2, half * cell - 2, cell + 4, cell + 4);
  g.strokeStyle = '#fff'; g.strokeRect(half * cell, half * cell, cell, cell);
  loupeHex.textContent = colorFormats(loupePixel()).HEX;
  // the lens stays centered on its pixel, even past the page's edge; its HEX is always in the window
  const cx = (loupe.x + 0.5) / devicePixelRatio, cy = (loupe.y + 0.5) / devicePixelRatio, r = size / devicePixelRatio / 2;
  lensEl.style.transform = `translate(${cx - r}px, ${cy - r}px)`;
  const { offsetWidth: w, offsetHeight: h } = loupeHex, under = cy + r + 8;
  loupeHex.style.transform = `translate(${Math.max(8, Math.min(cx - w / 2, loupeEl.offsetWidth - w - 8))}px, ${under + h + 8 <= loupeEl.offsetHeight ? under : cy - r - 8 - h}px)`;
}
/** Takes it off the screen; the picture isn't kept. */
function closeLoupe() {
  if (loupeEl.hidden) return;
  loupeEl.hidden = true;
  loupe.done = null;
  stillEl.width = stillEl.height = 0;
}
function endLoupe(chosen, byKey = false) {
  const { done } = loupe, view = loupeEl.getBoundingClientRect();
  const answer = chosen ? [loupePixel(), { x: view.left + (loupe.x + 0.5) / devicePixelRatio, y: view.top + (loupe.y + 0.5) / devicePixelRatio }, byKey] : [];
  closeLoupe();
  done?.(...answer);
}
const aimMouse = (e) => { const r = loupeEl.getBoundingClientRect(); aimAt((e.clientX - r.left) * devicePixelRatio, (e.clientY - r.top) * devicePixelRatio); };
const atOf = (e) => `${Math.floor(e.clientX)},${Math.floor(e.clientY)}`; // PointerEvent is fractional, click/mousemove are integers
const onMove = (e) => {
  // the first one only tells where the mouse was: Chromium sends it by itself when something shows up under the pointer
  const at = atOf(e), moved = loupe.mouse && loupe.mouse !== at;
  loupe.mouse = at;
  if (moved) aimMouse(e);
};
loupeEl.addEventListener('pointermove', onMove);
loupeEl.addEventListener('mousemove', onMove);
loupeEl.addEventListener('pointerdown', (e) => {
  // a pen that touched without hovering first has no move before this, and Chromium synthesizes one before click
  if (e.pointerType === 'pen' && loupe.mouse !== atOf(e)) aimMouse(e);
});
loupeEl.addEventListener('mousedown', (e) => e.preventDefault()); // keeps the keyboard
// chooses what the lens shows, which the arrows may have moved away from the pointer; a finger never hovers, and a pen may not have
loupeEl.addEventListener('click', (e) => {
  if (e.pointerType === 'touch' || (e.pointerType === 'pen' && !loupe.mouse) || (loupe.mouse && loupe.mouse !== atOf(e))) aimMouse(e);
  endLoupe(true);
  guardSecondClick(e);
});
shieldEl.addEventListener('mousedown', (e) => { if (e.button !== 0) { hideLoupeShield(); return; } e.preventDefault(); armLoupeShield(500); });
shieldEl.addEventListener('click', (e) => { e.preventDefault(); armLoupeShield(50); });
shieldEl.addEventListener('dblclick', (e) => { e.preventDefault(); hideLoupeShield(); });
loupeEl.addEventListener('blur', () => { if (!loupeEl.hidden) closeMenu(true); }); // a shortcut took the keyboard elsewhere
loupeEl.addEventListener('contextmenu', (e) => e.preventDefault());
loupeEl.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return; // the browser's own shortcuts
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] || [0, 0], step = e.shiftKey ? 10 : 1;
  if (dx || dy) {
    aimAt(loupe.x + dx * step, loupe.y + dy * step);
    sfx.play('tick');
    dictSay.textContent = loupeHex.textContent;
  } else if (e.key === 'Enter') { if (!e.repeat) endLoupe(true, true); } // held since the card's button
  else if (e.key === 'Escape') endLoupe(false);
  else if (e.key !== 'Tab') return;
  e.preventDefault();
  e.stopPropagation();
});
