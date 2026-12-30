// Context menu (right click). The menu is drawn by the UI, in Kona's style
// (renderer/context-menu.js); here live the "right click on a page" notice and the actions that
// need the page's or the UI's webContents: edit, copy image, save, print,
// inspect, control video/audio and the spell checker (which uses Windows' languages).
const { clipboard, dialog, webContents } = require('electron');
const { onUi, handleUi } = require('../ipc');
const { tl } = require('../i18n');
const { contextItems } = require('./extensions');
const { fontAt } = require('./font-info');
const { pageFont } = require('./page-font');
const { colorAt, stillOf } = require('./color-info');
const { imageAt } = require('./image-info');
const { saveImage } = require('./image-save');
const { styleGuideOf } = require('./style-guide');
const { outlineAt, capture, endCapture } = require('./screenshot');

let askNext = () => {};
let resultSite = async () => '';
const clicked = new WeakMap(); // page → its last right click: the frame (page or iframe), whether on selected text, and the address of its image or video; once "Image info" read it, also the picture to save

/** Chromium params fields the UI uses to build the menu. */
function pick(p) {
  return {
    x: p.x, y: p.y,
    linkURL: p.linkURL, linkText: p.linkText,
    srcURL: p.srcURL, mediaType: p.mediaType, hasImageContents: p.hasImageContents,
    mediaFlags: p.mediaFlags,
    pageURL: p.pageURL, frameURL: p.frameURL,
    selectionText: (p.selectionText || '').replace(/[^\S\n]+/g, ' ').replace(/\n\s*\n/g, '\n\n').slice(0, 20000), // the 400 characters of a quote card fit, even if each is an emoji made of many
    isEditable: p.isEditable, editFlags: p.editFlags,
    misspelledWord: p.misspelledWord, dictionarySuggestions: (p.dictionarySuggestions || []).slice(0, 5),
    inputFieldType: p.inputFieldType,
  };
}

/** Wires the right-click notice on a page (called for each webview). */
function watchPage(contents) {
  // scrolling the page closes the menu (before-mouse-event never tells of the wheel); listened to only from a menu to the next scroll
  const onInput = (_e, m) => {
    if (m.type !== 'mouseWheel') return;
    contents.off('input-event', onInput);
    contents.hostWebContents?.send('ctx:scroll');
  };
  contents.on('context-menu', async (_e, raw) => {
    const host = contents.hostWebContents;
    if (!host) return;
    clicked.set(contents, { frame: raw.frame, selected: !!raw.selectionText, src: raw.srcURL }); // before any wait: Chromium only tells it during the event
    // Chromium gives a webview's point in the window's coordinates: bring it into the page's (else the menu
    // opens a toolbar's height below the pointer and every "at this point" action misses)
    const [ox, oy] = await host.executeJavaScript(`(() => { const r = tabOfWebContents(${contents.id})?.wv?.getBoundingClientRect(); return r ? [r.left, r.top] : [0, 0]; })()`).catch(() => [0, 0]);
    const params = { ...raw, x: raw.x - Math.round(ox), y: raw.y - Math.round(oy) };
    // The menu is drawn over the page, so the page sees the mouse leave and hover-only players (YouTube's
    // previews) go away before an item is clicked: keep the element now, while it is still under the pointer.
    if (params.mediaType === 'video' || params.mediaType === 'audio') {
      const zoom = contents.getZoomFactor() || 1;
      await contents.executeJavaScript(`window[Symbol.for('kona.ctxMedia')] = (${FIND_MEDIA})(${Math.round(params.x / zoom)}, ${Math.round(params.y / zoom)}); 0`).catch(() => {});
    }
    // the site of the search result clicked, by its link or its picture (which Google opens without a link), to offer hiding it
    // (hidden-sites.js); an embedded frame has no results
    const site = (raw.linkURL || raw.mediaType === 'image') && !raw.frame?.parent ? await resultSite(contents) : '';
    contents.off('input-event', onInput); contents.on('input-event', onInput);
    host.send('ctx:page', { id: contents.id, params: { ...pick(params), resultSite: site, extItems: contextItems(contents, raw) } });
  });
}

// Video/audio at a point (only the page's main document): through every layer under it, then by bounds
const FIND_MEDIA = `(x, y) => document.elementsFromPoint(x, y).find((e) => e.matches('video, audio'))
  || [...document.querySelectorAll('video, audio')].find((e) => { const r = e.getBoundingClientRect(); return r.width && r.left <= x && x <= r.right && r.top <= y && y <= r.bottom; })`;
const MEDIA_JS = (x, y, act) => `(() => {
  const kept = window[Symbol.for('kona.ctxMedia')];
  const m = (kept && kept.isConnected ? kept : null) || (${FIND_MEDIA})(${x}, ${y});
  if (!m) return false;
  switch (${JSON.stringify(act)}) {
    case 'play': m.paused ? m.play() : m.pause(); break;
    case 'mute': m.muted = !m.muted; break;
    case 'loop': m.loop = !m.loop; break;
    case 'controls': m.controls = !m.controls; break;
    case 'pip': if (document.pictureInPictureElement === m) document.exitPictureInPicture(); else m.requestPictureInPicture(); break;
  }
  return true;
})()`;

function registerContextMenu(opts) {
  askNext = opts.askNextDownload;
  resultSite = opts.resultSite;
  const page = (id) => {
    const wc = webContents.fromId(Number(id));
    return wc && wc.getType() === 'webview' ? wc : null;
  };
  handleUi('ctx:do', async (e, id, act, data = {}) => {
    const wc = page(id);
    if (!wc) return false;
    const x = Math.round(data.x || 0), y = Math.round(data.y || 0);
    switch (act) {
      case 'undo': case 'redo': case 'cut': case 'copy': case 'paste': case 'selectAll':
        wc[act](); break;
      case 'pastePlain': wc.pasteAndMatchStyle(); break;
      case 'replace': if (typeof data.word === 'string') wc.replaceMisspelling(data.word); break;
      case 'learn': if (typeof data.word === 'string') wc.session.addWordToSpellCheckerDictionary(data.word); break;
      case 'copyImage': wc.copyImageAt(x, y); break;
      case 'save': // "Save … as": asks where to save, even with the automatic folder on
        if (typeof data.url === 'string' && /^(https?|data|blob):/i.test(data.url)) { askNext(data.url); wc.downloadURL(data.url); }
        break;
      case 'savePage': {
        const r = await dialog.showSaveDialog(opts.win(), {
          defaultPath: `${(wc.getTitle() || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'page'}.html`,
          filters: [{ name: tl('Webpage, complete'), extensions: ['html', 'htm'] }],
        });
        if (!r.canceled && r.filePath) await wc.savePage(r.filePath, 'HTMLComplete').catch(() => {});
        break;
      }
      case 'print': wc.print({}, () => {}); break;
      case 'inspect': wc.inspectElement(x, y); if (wc.isDevToolsOpened()) wc.devToolsWebContents?.focus(); break;
      case 'media': {
        const zoom = wc.getZoomFactor() || 1;
        await wc.executeJavaScript(MEDIA_JS(Math.round(x / zoom), Math.round(y / zoom), data.what), true).catch(() => {});
        break;
      }
      case 'font': {
        const zoom = wc.getZoomFactor() || 1;
        return fontAt(wc, clicked.get(wc)?.frame, x / zoom, y / zoom);
      }
      case 'pageFont': { // of a quote card
        const zoom = wc.getZoomFactor() || 1;
        return pageFont(wc, clicked.get(wc)?.frame, x / zoom, y / zoom, String(data.text));
      }
      case 'image': {
        const zoom = wc.getZoomFactor() || 1;
        const click = clicked.get(wc) || {}, found = await imageAt(wc, click, x / zoom, y / zoom);
        if (!found) return null;
        const { picture, ...told } = found;
        click.picture = picture;
        return told;
      }
      case 'saveImage': return saveImage(e.sender, clicked.get(wc)?.picture, data.as);
      case 'color': return colorAt(wc, clicked.get(wc) || {}, x, y);
      case 'still': return stillOf(wc, clicked.get(wc) || {});
      case 'styleGuide': return styleGuideOf(wc);
      case 'shotAim': return outlineAt(wc, data);
      case 'capture': return capture(wc, data);
      case 'shotEnd': endCapture(wc); break;
      default: return false;
    }
    return true;
  });
  // Editing in the UI's own fields (address bar, searches, settings)
  handleUi('ctx:ui', (e, act) => {
    const wc = e.sender;
    if (['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'].includes(act)) wc[act]();
    else if (act === 'pastePlain') wc.pasteAndMatchStyle();
    return true;
  });
  handleUi('clipboard:read', async () => String((await clipboard.readText()) || '').slice(0, 8192));
  onUi('clipboard:write', (_e, text) => { if (typeof text === 'string') clipboard.writeText(text.slice(0, 1048576)); });
}

module.exports = { registerContextMenu, watchPage };
