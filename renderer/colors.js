'use strict';
// What "Identify color" and the Style guide work out: a color's formats, the contrast of a text, the order of a page's colors, and its colors and fonts as CSS. Pure math, no DOM: also loaded by Node (tests/unit/colors.test.js).

const colorNumber = (v, digits) => String(+v.toFixed(digits)); // no trailing zeros
const colorLinear = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const colorHue = (deg, digits) => colorNumber(+(((deg % 360) + 360) % 360).toFixed(digits) % 360, digits);

/** "#RRGGBB", or "#RRGGBBAA" with an alpha below 255 as the fourth. */
const colorHex = (channels) => `#${channels.filter((v, i) => i < 3 || v < 255).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** { HEX, RGB, HSL, OKLCH } of an sRGB color given as [0-255, 0-255, 0-255]. */
function colorFormats([r, g, b]) {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : 60 * (max * 255 === r ? (g - b) / 255 / d : max * 255 === g ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4);
  // sRGB → linear → LMS → OKLab (Björn Ottosson's matrices)
  const [lr, lg, lb] = [r, g, b].map(colorLinear);
  const L = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const M = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const S = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const light = 0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S;
  const A = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S;
  const B = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S;
  const chroma = colorNumber(Math.hypot(A, B), 4);
  return {
    HEX: colorHex([r, g, b]),
    RGB: `rgb(${r}, ${g}, ${b})`,
    HSL: `hsl(${colorHue(h, 1)}, ${colorNumber(s * 100, 1)}%, ${colorNumber(l * 100, 1)}%)`,
    OKLCH: `oklch(${colorNumber(light * 100, 2)}% ${chroma} ${chroma === '0' ? 0 : colorHue(Math.atan2(B, A) * 180 / Math.PI, 2)})`,
  };
}

/* ───────────── Contrast (WCAG 2) ───────────── */
const lightOf = (rgb) => { const [r, g, b] = rgb.map(colorLinear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratioOf = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Hue and saturation of a color kept, at another lightness (0-1). */
function atLightness(rgb, l) {
  const max = Math.max(...rgb), min = Math.min(...rgb), span = max - min;
  const mid = (max + min) / 510, s = span ? span / 255 / (1 - Math.abs(2 * mid - 1)) : 0, reach = (1 - Math.abs(2 * l - 1)) * s;
  return rgb.map((v) => Math.round((l + (span ? (v - min) / span - 0.5 : 0) * reach) * 255));
}

/** The pixels behind a text ([r, g, b, r, g, b…]): the most common color, and the parts that count for the contrast, from the darkest to the lightest. */
function groundOf(pixels) {
  const groups = new Map(), all = [];
  for (let i = 0; i < pixels.length; i += 3) {
    const c = [pixels[i], pixels[i + 1], pixels[i + 2]], near = ((c[0] >> 4) << 8) | ((c[1] >> 4) << 4) | (c[2] >> 4), exact = c.join();
    all.push([lightOf(c), c]);
    const group = groups.get(near) || { n: 0, colors: new Map() };
    group.n++; group.colors.set(exact, (group.colors.get(exact) || 0) + 1);
    groups.set(near, group);
  }
  const most = (entries, count) => entries.reduce((a, b) => (count(b) > count(a) ? b : a));
  const back = most([...most([...groups.values()], (g) => g.n).colors], (e) => e[1])[0].split(',').map(Number);
  all.sort((a, b) => a[0] - b[0]);
  // half a percent at each end are strays, like the edge of a box; between them, even steps and every group of some size
  const trim = Math.round((all.length - 1) * 0.005);
  const at = (share) => all[Math.round((all.length - 1) * share)], steps = Array.from({ length: 33 }, (_, i) => at(0.005 + 0.99 * i / 32)[1]);
  const sized = [...groups.values()].filter((g) => g.n > trim).map((g) => most([...g.colors], (e) => e[1])[0].split(',').map(Number));
  const seen = new Map();
  for (const c of [back, ...steps, ...sized]) seen.set(c.join(), c);
  return { back, parts: [...seen.values()] };
}

/**
 * How readable a text is. over(back): its color on a background, which is another one on each if it's see-through.
 * → { text, back, ratio, level, varies, try }: on an uneven background the ratio is the worst part's, and varies when
 * the rating changes across it. try: when Low, the nearest color of the same hue that passes everywhere, or null.
 */
function textContrast(over, pixels, large) {
  const { back, parts } = groundOf(pixels), pass = large ? 3 : 4.5, best = large ? 4.5 : 7;
  const grade = (r) => (r >= best ? 'Excellent' : r >= pass ? 'Good' : 'Low');
  const worst = (c) => Math.min(...parts.map((p) => ratioOf(lightOf(c), lightOf(p))));
  const got = parts.map((p) => ratioOf(lightOf(over(p)), lightOf(p)));
  const text = over(back), ratio = Math.min(...got), level = grade(ratio), varies = grade(Math.max(...got)) !== level;
  const from = (Math.max(...text) + Math.min(...text)) / 510;
  let near = null;
  for (let step = 1; level === 'Low' && !near && step <= 510; step++) {
    near = [from - step / 510, from + step / 510].filter((l) => l >= 0 && l <= 1).map((l) => atLightness(text, l)).find((c) => worst(c) >= pass) || null;
  }
  return { text, back, ratio: Math.floor(ratio * 100) / 100, level, varies, try: near };
}

/* ───────────── Style guide ───────────── */
/** The HEX of each of a page's colors, the most used first. entries: [[CSS color, elements]…]; channels(css): [r, g, b, alpha], or null when it isn't a color. */
function styleColors(entries, channels) {
  const uses = new Map();
  for (const [css, n] of entries) {
    const c = channels(css);
    if (c?.[3]) uses.set(colorHex(c), (uses.get(colorHex(c)) || 0) + n); // the same one may be written in several ways
  }
  return [...uses].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
}

/** A name a site chose, as a CSS string; it doesn't close a <style> it is pasted in either. */
const cssString = (name) => `"${name.replace(/["\\<]/g, (c) => (c === '<' ? '\\3c ' : `\\${c}`))}"`;
/** All of a Style guide as CSS variables. */
const styleCss = (colors, fonts) => [':root {', ...colors.map((hex, i) => `  --color-${i + 1}: ${hex};`), ...fonts.map((name, i) => `  --font-${i + 1}: ${cssString(name)};`), '}'].join('\n');

if (typeof module !== 'undefined') module.exports = { colorFormats, textContrast, styleColors, cssString, styleCss };
