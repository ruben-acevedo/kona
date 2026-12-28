'use strict';
// The formats "Identify color" shows. Pure math, no DOM: also loaded by Node (tests/unit/colors.test.js).

const colorNumber = (v, digits) => String(+v.toFixed(digits)); // no trailing zeros
const colorHue = (deg, digits) => colorNumber(+(((deg % 360) + 360) % 360).toFixed(digits) % 360, digits);

/** { HEX, RGB, HSL, OKLCH } of an sRGB color given as [0-255, 0-255, 0-255]. */
function colorFormats([r, g, b]) {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : 60 * (max * 255 === r ? (g - b) / 255 / d : max * 255 === g ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4);
  // sRGB → linear → LMS → OKLab (Björn Ottosson's matrices)
  const [lr, lg, lb] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const L = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const M = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const S = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const light = 0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S;
  const A = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S;
  const B = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S;
  const chroma = colorNumber(Math.hypot(A, B), 4);
  return {
    HEX: `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase(),
    RGB: `rgb(${r}, ${g}, ${b})`,
    HSL: `hsl(${colorHue(h, 1)}, ${colorNumber(s * 100, 1)}%, ${colorNumber(l * 100, 1)}%)`,
    OKLCH: `oklch(${colorNumber(light * 100, 2)}% ${chroma} ${chroma === '0' ? 0 : colorHue(Math.atan2(B, A) * 180 / Math.PI, 2)})`,
  };
}

if (typeof module !== 'undefined') module.exports = { colorFormats };
