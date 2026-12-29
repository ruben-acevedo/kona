// "Image info" (right click on an image): its real size, the size it's shown at, and the weight and format of its file.
// Read from what the page already has, through the DevTools protocol (font-info.js): nothing is downloaded again.
const { askPage, withoutLoading } = require('./font-info');

const ADDRESS = String.raw`(e) => e.currentSrc || e.src || (e.href?.baseVal ? new URL(e.href.baseVal, e.baseURI).href : '')`;
// The image at a point, under see-through layers and in open shadow trees too: the one with the address Chromium told of
// the click, that may be another by now. (Chromium tells no address when it's too long, over 2 MB.)
const pickImage = (src) => String.raw`(x, y, url) => {
  if (url && url !== location.href) return null;
  const src = ${JSON.stringify(src)}, address = ${ADDRESS}, found = [];
  const dive = (root) => {
    for (const e of root.elementsFromPoint(x, y)) {
      if (e.getRootNode() !== root) continue;
      if (e.shadowRoot) dive(e.shadowRoot);
      if (e.matches('img, input[type="image" i], image')) found.push(e);
    }
  };
  dive(document);
  return found.find((e) => !src || address(e) === src) || null;
}`;
// real: the pixels of the file, whatever density srcset gives them (naturalWidth is divided by it); null for an SVG
// without a size of its own. part: how much of its box the image fills, over 1 where the box cuts it. file: its bytes,
// in base64, that tell the size of a button's image, where the element can't. drawing: the proportions of an SVG file
// (proportions): without a size of its own it's drawn as big as fits, and naturalWidth is made up. null when the
// element has another image by now.
const MEASURE = String.raw`async function (url, file, drawing) {
  if ((${ADDRESS})(this) !== url) return null;
  const img = this instanceof HTMLImageElement, svg = this instanceof SVGElement, st = getComputedStyle(this), px = (...names) => names.reduce((n, k) => n + parseFloat(st[k]), 0);
  const { width: w, height: h } = svg ? this.getBBox() : { width: this.clientWidth - px('paddingLeft', 'paddingRight'), height: this.clientHeight - px('paddingTop', 'paddingBottom') };
  const natural = [this.naturalWidth, this.naturalHeight], ratio = svg && this.preserveAspectRatio.baseVal, fit = !svg ? st.objectFit : ratio.align < 2 ? 'fill' : ratio.meetOrSlice === 1 ? 'contain' : 'cover';
  const bytes = () => new Blob([Uint8Array.from(atob(file || ''), (c) => c.charCodeAt())]);
  const real = await createImageBitmap(img || svg ? this : bytes()).then((b) => { const size = [b.width, b.height]; b.close(); return size; }, () => null);
  const free = !real && drawing, [nw, nh] = free || (img ? natural : real || []);
  const inside = Math.min(w / nw, h / nh), scale = { contain: inside, cover: Math.max(w / nw, h / nh) || 0, 'scale-down': free ? inside : Math.min(1, inside), none: free ? inside : 1 }[fit];
  return { real, part: free && Number.isNaN(scale) ? null : scale > 0 && scale < Infinity ? [nw * scale / w, nh * scale / h] : [1, 1] };
}`;

const FORMATS = [['PNG', /^\x89PNG/], ['JPG', /^\xff\xd8\xff/], ['GIF', /^GIF8/], ['WebP', /^RIFF.{4}WEBP/s], ['AVIF', /^.{4}ftyp.{0,48}avi[fs]/s], ['BMP', /^BM/], ['ICO', /^\0\0[\x01\x02]\0/]];
/** The start of a file, or all of it, as text to search. UTF-16 is told by its opening mark, or by the zero beside the first "<". */
function textOf(file, end) {
  const start = file.toString('hex', 0, 2), wide = /^(fffe|3c00)$/.test(start) ? 'utf-16le' : /^(feff|003c)$/.test(start) ? 'utf-16be' : '';
  return wide ? new TextDecoder(wide).decode(file.subarray(0, end)) : file.toString('latin1', 0, end);
}
/** By the bytes received: the address and even the server may say another. */
function formatOf(file) {
  const start = file.toString('latin1', 0, 64);
  return FORMATS.find(([, sign]) => sign.test(start))?.[0] || (/<(\w+:)?svg[\s>]/i.test(textOf(file)) ? 'SVG' : null);
}

/** [width, height] of the viewBox of an SVG file that has no size of its own, or [] when what it fills of its box can't be told by it. */
function proportions(file, url) {
  if (url.includes('#')) return []; // it may open a <view> of the file, with other proportions
  const start = textOf(file, 16384).replace(/<!--.*?(-->|$)/gs, ''); // a hostile file would hold these searches for seconds if read whole
  const [root] = /<(\w+:)?svg(\s("[^"]*"|'[^']*'|[^>"'])*)?>/i.exec(start) || [''];
  const value = (name) => new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 's').exec(root)?.[2].trim();
  const sized = ['width', 'height'].some((n) => value(n) && !/^auto$|%$/.test(value(n))) || /(^|[\s;])(width|height)\s*:/.test(value('style'));
  const [, , w, h] = (value('viewBox') || '').split(/[\s,]+/).map(Number);
  return !sized && w > 0 && h > 0 && !/^none/.test(value('preserveAspectRatio')) ? [w, h] : [];
}

/** { real, shown: [width, height], bytes, format, picture } of an image, each null when it can't be known; null when nothing of the image can.
    picture: what "Save as PNG" and "Save as JPG" (image-save.js) draw, when the whole file is there. */
async function imageOf(send, objectId, { frameId }) {
  const ask = async (functionDeclaration, ...values) => (await send('Runtime.callFunctionOn', { objectId, functionDeclaration, arguments: values.map((value) => ({ value })), awaitPromise: true, returnByValue: true })).result.value;
  const [url, button] = await ask(`function () { return [(${ADDRESS})(this), this instanceof HTMLInputElement]; }`);
  const [box, [, tree, got] = []] = await Promise.all([
    send('DOM.getBoxModel', { objectId }).catch(() => null), // none when it isn't drawn
    withoutLoading(send, ['Page.enable'], ['Page.getResourceTree'], ['Page.getResourceContent', { frameId, url }]).catch(() => undefined), // an image that didn't load
  ]);
  const file = got && Buffer.from(got.content, got.base64Encoded ? 'base64' : 'utf8');
  const format = file ? formatOf(file) : null;
  const svg = format === 'SVG';
  const measured = await ask(MEASURE, url, button ? file?.toString('base64') : '', svg ? proportions(file, url) : null);
  if (!measured || (!measured.real && !file?.length)) return null;
  const quad = box?.model.content;
  const side = (i, part) => Math.round(Math.hypot(quad[i + 2] - quad[i], quad[i + 3] - quad[i + 1]) * part); // turned or scaled by the page too
  const sized = (most) => { const size = quad && measured.part?.map((p, i) => side(i * 2, Math.min(most, p))); return size?.every(Boolean) ? size : null; };
  const whole = file && (url.startsWith('data:') || arrived(tree.frameTree, frameId, url));
  // an SVG is as big as the page draws it, whole even where its box cuts it
  const picture = whole ? { file, url, svg, size: svg ? sized(Infinity) : null } : null;
  return { real: measured.real, shown: sized(1), bytes: whole ? file.length : null, format, picture };
}
/** Whether a file of a frame came to its end: until then Chromium gives its size as 0. */
function arrived({ frame, resources, childFrames = [] }, frameId, url) {
  const bare = (address) => address.split('#')[0];
  return frame.id === frameId ? resources.some((r) => bare(r.url) === bare(url) && r.contentSize > 0) : childFrames.some((c) => arrived(c, frameId, url));
}

/** That, of the clicked image: at a point of the page (CSS pixels), in the frame clicked there. */
const imageAt = (wc, { frame, src }, x, y) => askPage(wc, frame, x, y, imageOf, pickImage(src));

module.exports = { imageAt };
