// "Save as PNG" and "Save as JPG" (the image page of the info card): the file the page already has, drawn again in another format.
const { BrowserWindow, WebContentsView, dialog } = require('electron');
const path = require('path');
const { randomUUID } = require('crypto');
const { writeFile, rename, rm } = require('fs/promises');

const WAIT = 30000; // an SVG can be made to never finish drawing
const TYPES = { png: 'image/png', jpg: 'image/jpeg' };

// A bitmap made from the bytes is the first frame of an animation. An SVG has to be drawn by an <img>, and one inside another
// SVG is laid out at the size asked as in a page: a canvas would stretch it there.
const DRAW = String.raw`async ({ data, url, svg, size, type }) => {
  const load = (src) => new Promise((ok, no) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => no(new Error('not an image')); img.src = src; });
  const address = 'data:image/svg+xml;base64,' + data + new URL(url).hash; // the part after # can choose what it draws
  let image = svg ? await load(address) : await createImageBitmap(new Blob([Uint8Array.fromBase64(data)]));
  const [w, h] = size || [image.naturalWidth || image.width, image.naturalHeight || image.height];
  if (svg) {
    Object.assign(image.style, { display: 'block', width: w + 'px', height: h + 'px' });
    image = await load('data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><foreignObject width="100%" height="100%">' + new XMLSerializer().serializeToString(image) + '</foreignObject></svg>'));
  }
  const canvas = new OffscreenCanvas(w, h), cx = canvas.getContext('2d');
  if (type === 'image/jpeg') { cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); }
  cx.drawImage(image, 0, 0);
  return new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.92 })).arrayBuffer());
}`;

/** The bytes of a picture (image-info.js) in a format of TYPES. Drawn in an empty page of its own, in the sandbox and with no network use:
    in the clicked one, the site's rules (CSP) could refuse it. */
async function convert(picture, as) {
  const view = new WebContentsView({ webPreferences: { partition: 'kona-image', sandbox: true } });
  const { webContents } = view;
  let timer;
  try {
    const draw = async () => {
      await webContents.loadURL('about:blank');
      return webContents.executeJavaScript(`(${DRAW})(${JSON.stringify({ ...picture, data: picture.file.toString('base64'), file: undefined, type: TYPES[as] })})`);
    };
    return Buffer.from(await Promise.race([draw(), new Promise((_ok, no) => { timer = setTimeout(no, WAIT, new Error('too slow')); })]));
  } finally { clearTimeout(timer); view.webContents.close(); } // through the view, that has to live until here
}

/** The name of the file in an address, without its extension ("photo.svg.png" has two). */
function nameOf(url) {
  if (!/^https?:/i.test(url)) return 'image';
  let name = new URL(url).pathname.split('/').pop();
  try { name = decodeURIComponent(name); } catch { /* a stray % */ }
  // no % either: Windows' dialog would put the value of a variable (%USERNAME%) in its place
  return name.replace(/[\\/:*?"<>|%\p{C}]+/gu, ' ').trim().replace(/(\.(png|apng|jpe?g|jfif|webp|avif|gif|svg|bmp|ico))+$/i, '').slice(0, 120).trim() || 'image';
}

/** Asks where and saves. true: saved; false: it failed; null: the person gave up. */
async function saveImage(sender, picture, as) {
  if (!picture || !Object.hasOwn(TYPES, as)) return false;
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(sender), { defaultPath: `${nameOf(picture.url)}.${as}`, filters: [{ name: as.toUpperCase(), extensions: as === 'jpg' ? ['jpg', 'jpeg'] : ['png'] }] });
  if (r.canceled || !r.filePath) return null;
  try { await writeWhole(r.filePath, await convert(picture, as)); return true; } catch { return false; }
}

/** Writes a file at once: a full disk leaves neither half of it nor the one it would replace broken. */
async function writeWhole(file, data) {
  const half = path.join(path.dirname(file), `${randomUUID()}.part`); // without the name chosen, that may be as long as a name can be
  try { await writeFile(half, data); await rename(half, file); } catch (e) { await rm(half, { force: true }).catch(() => {}); throw e; }
}

module.exports = { saveImage, writeWhole };
