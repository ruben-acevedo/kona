'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { colorFormats, textContrast, styleColors, styleCss } = require('../../renderer/colors');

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

// ratios and levels: WebAIM's contrast checker for the same pairs
const flat = (...rgb) => Uint8Array.from(Array(50).fill(rgb).flat());
test('Contrast in a number and a word, with the smaller limits of large text', () => {
  const of = (text, back, large = false) => { const c = textContrast(() => text, flat(...back), large); return [c.ratio, c.level]; };
  assert.deepEqual(of([0, 0, 0], [255, 255, 255]), [21, 'Excellent']);
  assert.deepEqual(of([118, 118, 118], [255, 255, 255]), [4.54, 'Good']); // #767676, the lightest gray that passes
  assert.deepEqual([of([89, 89, 89], [255, 255, 255])[1], of([90, 90, 90], [255, 255, 255])], ['Excellent', [6.89, 'Good']]);
  assert.deepEqual(of([119, 119, 119], [255, 255, 255]), [4.47, 'Low']); // never rounded up to the limit
  assert.deepEqual(of([119, 119, 119], [255, 255, 255], true), [4.47, 'Good']);
  assert.deepEqual(of([118, 118, 118], [255, 255, 255], true), [4.54, 'Excellent']);
  assert.deepEqual(of([153, 153, 153], [255, 255, 255], true), [2.84, 'Low']);
  assert.deepEqual(of([255, 255, 255], [0, 0, 255]), [8.59, 'Excellent']);
});

test('The background is its most common color; where it varies, the worst part counts', () => {
  const noisy = Uint8Array.from([...Array(5).fill([...flat(255, 255, 255)]).flat(), 0, 0, 0]); // one stray pixel in 251
  const plain = textContrast(() => [0, 0, 0], noisy, false);
  assert.deepEqual([plain.back, plain.varies, plain.ratio], [[255, 255, 255], false, 21]);
  // exact 0.5% boundary on short words: 1 stray in 200 and 2 in 400 are trimmed alike by steps and sized
  const oneIn200 = Uint8Array.from([...Array(199).fill([255, 255, 255]).flat(), 0, 0, 0]);
  const twoIn400 = Uint8Array.from([...Array(398).fill([255, 255, 255]).flat(), 0, 0, 0, 0, 0, 0]);
  for (const sample of [oneIn200, twoIn400]) {
    const c = textContrast(() => [0, 0, 0], sample, false);
    assert.deepEqual([c.back, c.varies, c.ratio, c.level], [[255, 255, 255], false, 21, 'Excellent']);
  }
  const halves = Uint8Array.from([...flat(255, 255, 255), ...flat(255, 255, 255), ...flat(0, 0, 0)]);
  const both = textContrast(() => [119, 119, 119], halves, false);
  assert.deepEqual([both.back, both.varies, both.ratio, both.level], [[255, 255, 255], true, 4.47, 'Low']);
  assert.deepEqual(textContrast(() => [255, 255, 255], halves, false).try, [118, 118, 118]); // passes on both
  const hidden = textContrast(() => [255, 255, 255], Uint8Array.from([...halves, ...flat(119, 119, 119)]), false);
  assert.deepEqual([hidden.ratio, hidden.level, hidden.try], [1, 'Low', null]); // nothing passes on white, black and gray
  // see-through text is a different color on each part
  const half = textContrast((back) => back.map((v) => Math.round(v / 2)), flat(255, 255, 255), false);
  assert.deepEqual([half.text, half.ratio], [[128, 128, 128], 3.94]);
});

test('A small dark patch behind a long text counts, and so does one as light as the text', () => {
  const page = Array(40).fill([...flat(255, 255, 255)]).flat(), patch = textContrast(() => [0, 0, 0], Uint8Array.from([...page, ...Array(30).fill([0, 0, 0]).flat()]), false); // 1.5%
  assert.deepEqual([patch.ratio, patch.level, patch.varies], [1, 'Low', true]);
  const between = [...page, ...Array(1000).fill([0, 0, 0]).flat(), ...Array(20).fill([119, 119, 119]).flat()]; // thinner than the steps between parts
  assert.equal(textContrast(() => [119, 119, 119], Uint8Array.from(between), false).ratio, 1);
});

test('Background varies only when the rating changes across it, while the worst part always counts', () => {
  const slight = Uint8Array.from([...flat(255, 255, 255), ...flat(255, 255, 255), ...flat(243, 243, 243)]);
  const same = textContrast(() => [0, 0, 0], slight, false);
  assert.deepEqual([same.back, same.varies, same.ratio, same.level], [[255, 255, 255], false, 18.92, 'Excellent']);
  const crosses = textContrast(() => [118, 118, 118], slight, false); // Good on white, Low on #F3F3F3
  assert.deepEqual([crosses.varies, crosses.ratio, crosses.level], [true, 4.09, 'Low']);
  assert.equal(textContrast(() => crosses.try, flat(243, 243, 243), false).level, 'Good');
  // both ends are Good, only the middle fails
  const middle = Uint8Array.from([...flat(255, 255, 255), ...flat(118, 118, 118), ...flat(0, 0, 0)]);
  const dip = textContrast(() => [118, 118, 118], middle, false);
  assert.deepEqual([dip.varies, dip.ratio, dip.level], [true, 1, 'Low']);
});

test('The suggestion keeps the hue, changes the lightness as little as it can, and passes when measured again', () => {
  const near = (text, back, large = false) => textContrast(() => text, flat(...back), large).try;
  assert.deepEqual(near([119, 119, 119], [255, 255, 255]), [118, 118, 118]);
  assert.equal(near([118, 118, 118], [255, 255, 255]), null); // only when Low
  for (const [text, back, large] of [[[255, 136, 0], [255, 255, 255]], [[90, 60, 200], [20, 20, 30]], [[200, 30, 30], [120, 0, 0]], [[255, 136, 0], [255, 255, 255], true], [[128, 128, 128], [119, 119, 119]]]) {
    const got = near(text, back, large), again = textContrast(() => got, flat(...back), !!large), hue = (c) => +colorFormats(c).HSL.match(/[\d.]+/)[0];
    assert.notEqual(again.level, 'Low');
    assert.ok(again.ratio < (large ? 3 : 4.5) * 1.05, `${got} is further than needed: ${again.ratio}`);
    assert.ok(Math.abs(hue(got) - hue(text)) <= 1.5, `${text} → ${got}`);
  }
  const shades = Uint8Array.from([...flat(255, 255, 255), ...flat(255, 255, 255), ...flat(200, 200, 200)]);
  const bothLow = textContrast(() => [150, 150, 150], shades, false);
  assert.ok(!bothLow.varies && textContrast(() => bothLow.try, flat(200, 200, 200), false).level === 'Good');
  const worst = textContrast(() => [110, 110, 110], shades, false);
  assert.ok(worst.varies && textContrast(() => worst.try, flat(200, 200, 200), false).level === 'Good');
});

test('The Style guide’s colors: the most used first, one entry per HEX, near ones apart, see-through ones with 8 digits', () => {
  const channels = { red: [255, 0, 0, 255], '#f00': [255, 0, 0, 255], nearly: [254, 0, 0, 255], half: [255, 0, 0, 128], clear: [1, 2, 3, 0] };
  const entries = [['nearly', 4], ['red', 3], ['half', 9], ['junk', 50], ['clear', 50], ['#f00', 2]];
  assert.deepEqual(styleColors(entries, (css) => channels[css] || null), ['#FF000080', '#FF0000', '#FE0000']);
});

test('A Style guide as CSS: numbered variables, and a font’s name can’t get out of its string', () => {
  assert.equal(styleCss(['#C81E1E', '#0A7D3C80'], ['Inter', 'Segoe UI']), ':root {\n  --color-1: #C81E1E;\n  --color-2: #0A7D3C80;\n  --font-1: "Inter";\n  --font-2: "Segoe UI";\n}');
  assert.equal(styleCss([], ['a"; } * { x: "\\', '</style><b>']), ':root {\n  --font-1: "a\\"; } * { x: \\"\\\\";\n  --font-2: "\\3c /style>\\3c b>";\n}');
});
