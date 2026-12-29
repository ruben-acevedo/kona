'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const { pixelsOf, limited, strips, crop, onWhite, fileNameOf } = load('main/features/screenshot.js', { electron: {}, fs: {}, './font-info': {}, './downloads': {}, './image-save': {}, '../ipc': {} });

test('A box of the page becomes whole screen pixels, at any zoom and display scale', () => {
  assert.deepEqual(pixelsOf([10, 20, 110, 70], 1), { x: 10, y: 20, width: 100, height: 50 });
  assert.deepEqual(pixelsOf([10, 20, 110, 70], 1.5), { x: 15, y: 30, width: 150, height: 75 });
  assert.deepEqual(pixelsOf([10.4, 20.6, 30.4, 40.6], 1.25), { x: 13, y: 26, width: 25, height: 25 });
  assert.deepEqual(pixelsOf([5.1, 5.1, 5.3, 5.3], 1), { x: 5, y: 5, width: 1, height: 1 }); // a hairline still has a pixel
});

test('What passes the height limit is cut there, and a wide one sooner, so that it fits in memory', () => {
  assert.deepEqual(limited({ x: 0, y: 0, width: 1920, height: 16384 }), { x: 0, y: 0, width: 1920, height: 16384 });
  assert.deepEqual(limited({ x: 7, y: 9, width: 1920, height: 16385 }), { x: 7, y: 9, width: 1920, height: 16384 });
  assert.deepEqual(limited({ x: 0, y: 0, width: 8192, height: 16384 }), { x: 0, y: 0, width: 8192, height: 8192 });
  assert.equal(limited({ x: 0, y: 0, width: 50000, height: 10 }).width, 16384);
});

test('A box larger than the view is covered by strips no larger than it, without a gap or an overlap', () => {
  assert.deepEqual(strips({ x: 5, y: 300, width: 80, height: 250 }, [100, 100]),
    [{ x: 5, y: 300, width: 80, height: 100 }, { x: 5, y: 400, width: 80, height: 100 }, { x: 5, y: 500, width: 80, height: 50 }]);
  assert.deepEqual(strips({ x: 0, y: 0, width: 150, height: 100 }, [100, 100]), [{ x: 0, y: 0, width: 100, height: 100 }, { x: 100, y: 0, width: 50, height: 100 }]);
  for (const view of [[0, 0], [1, 1], [NaN, NaN]]) assert.throws(() => strips({ x: 0, y: 0, width: 150, height: 100 }, view), /no view/); // a page that lies about its size
});

/** A picture whose every pixel tells its place: B = x, G = y. */
function picture(width, height) {
  const part = (r) => ({
    crop: (c) => part({ x: r.x + c.x, y: r.y + c.y, width: c.width, height: c.height }), getSize: () => ({ width: r.width, height: r.height }),
    toBitmap: () => Buffer.from(Array.from({ length: r.width * r.height }, (_, i) => [r.x + (i % r.width), r.y + Math.floor(i / r.width), 0, 255]).flat()),
  });
  return part({ x: 0, y: 0, width, height });
}

test('An area is cut out of the picture of the page, and never past its edges', () => {
  const got = crop(picture(100, 60), { x: 90, y: 50, width: 40, height: 5 });
  assert.deepEqual([got.width, got.height, ...got.data.subarray(0, 4), ...got.data.subarray(-4)], [10, 5, 90, 50, 0, 255, 99, 54, 0, 255]);
  assert.deepEqual([...crop(picture(100, 60), { x: -5, y: -5, width: 6, height: 6 }).data], [0, 0, 0, 255]);
  assert.equal(crop(picture(100, 60), { x: 100, y: 0, width: 5, height: 5 }), null);
});

test('What the page leaves see-through gets the white behind every page', () => {
  assert.deepEqual([...onWhite(Buffer.from([0, 0, 0, 0, 0, 0, 128, 128, 1, 2, 3, 255]))], [255, 255, 255, 255, 127, 127, 255, 255, 1, 2, 3, 255]);
});

test('A saved picture is named after its site and when it was taken, with only what Windows takes in a name', () => {
  const at = new Date(2026, 11, 29, 7, 5, 9), name = (url) => fileNameOf(url, at);
  assert.equal(name('https://www.example.com/a/b?c=1#d'), 'example.com 2026-12-29 07.05.09.png');
  assert.equal(name('http://127.0.0.1:8080/'), '127.0.0.1 2026-12-29 07.05.09.png');
  assert.equal(name('https://xn--caf-dma.com/'), 'café.com 2026-12-29 07.05.09.png');
  assert.equal(name('http://[::1]:3000/'), '1 2026-12-29 07.05.09.png');
  assert.equal(name('https://aux.com/'), 'aux_com 2026-12-29 07.05.09.png'); // "aux." is a device
  for (const url of ['file:///C:/x.html', 'data:text/html,x', '']) assert.equal(name(url), 'Screenshot 2026-12-29 07.05.09.png');
  assert.ok(name(`https://${'a.'.repeat(120)}com/`).length < 150);
});
