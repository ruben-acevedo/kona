// Full extensions (electron-chrome-extensions, MIT): chrome.tabs / chrome.action /
// chrome.contextMenus APIs, popups and icons with badges. The UI draws the buttons and the list in
// Kona's style (renderer/extensions-bar.js); here live one manager per profile (session),
// tab tracking and the bridge to the UI.
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const { webContents } = require('electron');
const { onUi, handleUi } = require('./ipc');

const managers = new Map(); // partition → ElectronChromeExtensions
let win = () => null; // focused window
let winOfPartition = () => null; // a window of the profile (O7: each window has its own)
let winFor = () => null; // window hosting a tab

/** New tab requested by an extension (chrome.tabs.create): the UI creates it and returns the webview. */
const waiting = new Map();
let reqSeq = 0;
function createTabFromExtension(details, partition) {
  return new Promise((resolve, reject) => {
    const id = ++reqSeq;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error('tab not created')); }, 8000);
    waiting.set(id, (wcId) => {
      clearTimeout(timer);
      const wc = webContents.fromId(wcId);
      if (wc) resolve([wc, winFor(wc)]); else reject(new Error('tab not found'));
    });
    (winOfPartition(partition) || win())?.webContents.send('ext:tab-create', { id, url: details.url || '', active: details.active !== false });
  });
}
onUi('ext:tab-created', (_e, id, wcId) => { waiting.get(id)?.(Number(wcId)); waiting.delete(id); });

/** The UI hosting the tab. A tab already destroyed (on close) has none: nothing to notify. */
const hostOf = (wc) => { try { return wc.isDestroyed() ? null : wc.hostWebContents; } catch { return null; } };

let registering = false; // trackTab in progress: the "selection" coming from it isn't from an extension

/** Creates a profile session's manager (before loading its extensions). */
function attach(ses, partition) {
  if (managers.has(partition)) return managers.get(partition);
  const m = new ElectronChromeExtensions({
    session: ses,
    createTab: (details) => createTabFromExtension(details, partition),
    // only when an extension asks (chrome.tabs.update); the library also "selects" the 1st tab it
    // knows in a window, and that made a tab loading in the background steal the current one's turn
    selectTab: (wc) => { if (!registering) hostOf(wc)?.send('ext:tab-select', wc.id); },
    removeTab: (wc) => hostOf(wc)?.send('ext:tab-remove', wc.id),
    createWindow: async (details) => { // an extension's "new window" becomes a tab of the focused window
      const url = Array.isArray(details.url) ? details.url[0] : details.url;
      const [wc] = await createTabFromExtension({ url, active: true }, partition);
      return winFor(wc);
    },
  });
  // missing APIs (chrome.commands…), in the extensions' pages and service workers
  for (const type of ['frame', 'service-worker']) {
    ses.registerPreloadScript({ type, filePath: require('path').join(__dirname, 'extension-shims.js') });
  }
  managers.set(partition, m);
  return m;
}

const managerOf = (ses) => ElectronChromeExtensions.fromSession(ses);

/** Each tab (webview) of the session starts existing for chrome.tabs. */
function trackTab(contents) {
  const m = managerOf(contents.session);
  const w = winFor(contents);
  if (!m || !w) return;
  registering = true;
  try { m.addTab(contents, w); } finally { registering = false; }
}

/** Items extensions add to the right-click menu (chrome.contextMenus). */
const pendingClicks = new Map();
let clickSeq = 0;
function contextItems(contents, params) {
  const m = managerOf(contents.session);
  if (!m) return [];
  pendingClicks.clear();
  const map = (items) => items.filter((it) => it.visible !== false).map((it) => {
    if (it.type === 'separator') return { sep: true };
    const id = ++clickSeq;
    if (it.click) pendingClicks.set(id, () => it.click(it, winFor(contents), contents));
    return { id, label: it.label, enabled: it.enabled !== false, checked: it.type === 'checkbox' || it.type === 'radio' ? !!it.checked : undefined,
      submenu: it.submenu ? map(it.submenu.items || it.submenu) : undefined };
  });
  try { return map(m.getContextMenuItems(contents, params) || []); } catch { return []; }
}

function registerExtensions(opts) {
  win = opts.win;
  winFor = opts.winFor;
  winOfPartition = opts.winOfPartition || (() => null);
  handleUi('ext:tab-selected', (_e, wcId) => {
    const wc = webContents.fromId(Number(wcId));
    if (wc) managerOf(wc.session)?.selectTab(wc);
    return true;
  });
  handleUi('ext:menu-click', (_e, id) => { pendingClicks.get(Number(id))?.(); pendingClicks.clear(); return true; });
}

module.exports = { attach, trackTab, contextItems, registerExtensions, ElectronChromeExtensions };
