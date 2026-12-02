// Page preload (isolated world) for screen sharing: carries Kona's "Stop sharing"
// to the page (page-preload.js ends the capture tracks) and reports when the site stopped on its own.
const { ipcRenderer } = require('electron');

if (/^https?:$/.test(location.protocol)) {
  ipcRenderer.on('share:stop', () => window.dispatchEvent(new CustomEvent('__kona_share_stop')));
  window.addEventListener('__kona_share_ended', () => ipcRenderer.send('share:ended-page'));
}
