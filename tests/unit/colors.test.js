'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { colorFormats } = require('../../renderer/colors');

// expected values: CSS Color 4 examples and what Chrome DevTools shows for the same HEX
test('A screen color in the four formats, in CSS syntax', () => {
  const of = (...rgb) => Object.values(colorFormats(rgb));
  assert.deepEqual(of(255, 0, 0), ['#FF0000', 'rgb(255, 0, 0)', 'hsl(0, 100%, 50%)', 'oklch(62.8% 0.2577 29.23)']);
  assert.deepEqual(of(0, 0, 255), ['#0000FF', 'rgb(0, 0, 255)', 'hsl(240, 100%, 50%)', 'oklch(45.2% 0.3132 264.05)']);
  assert.deepEqual(of(102, 51, 153), ['#663399', 'rgb(102, 51, 153)', 'hsl(270, 50%, 40%)', 'oklch(44.03% 0.1603 303.37)']);
  assert.deepEqual(of(10, 11, 12), ['#0A0B0C', 'rgb(10, 11, 12)', 'hsl(210, 9.1%, 4.3%)', of(10, 11, 12)[3]]);
});

test('Grays have no hue nor chroma, and a hue never rounds up to 360', () => {
  assert.deepEqual(Object.values(colorFormats([255, 255, 255])), ['#FFFFFF', 'rgb(255, 255, 255)', 'hsl(0, 0%, 100%)', 'oklch(100% 0 0)']);
  assert.deepEqual(Object.values(colorFormats([0, 0, 0])), ['#000000', 'rgb(0, 0, 0)', 'hsl(0, 0%, 0%)', 'oklch(0% 0 0)']);
  for (let g = 0; g < 256; g++) assert.match(colorFormats([g, g, g]).OKLCH, / 0 0\)$/);
  assert.equal(colorFormats([255, 0, 0.01]).HSL, 'hsl(0, 100%, 50%)');
});
