// Fingerprinting protection, the page side (main/security/farbling.js): the script goes into the page's own world
// before any of its scripts, as the ad blocker's scriptlets do. Asked for synchronously for that reason.
const { ipcRenderer, webFrame } = require('electron');

if (process.isMainFrame && /^https?:$/.test(location.protocol)) {
  const script = ipcRenderer.sendSync('farbling:start', location.href);
  if (script) webFrame.executeJavaScript(script).catch(() => { /* the page moved on */ });
}
