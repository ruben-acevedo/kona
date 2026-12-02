// IPC from Kona's UI only. Any other origin is ignored: pages, extensions and frames.
// Pages have no access to ipcRenderer, but the check keeps a bug or an extension from
// reaching the channels that delete data, open folders or change permissions.
const { ipcMain } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const UI_URL = pathToFileURL(path.join(__dirname, 'renderer', 'index.html')).href.toLowerCase();

function fromUi(e) {
  const f = e.senderFrame;
  return !!f && e.sender.getType() === 'window' && f === e.sender.mainFrame
    && f.url.split(/[?#]/)[0].toLowerCase() === UI_URL;
}

const onUi = (channel, fn) => ipcMain.on(channel, (e, ...args) => { if (fromUi(e)) fn(e, ...args); });
const handleUi = (channel, fn) => ipcMain.handle(channel, (e, ...args) => (fromUi(e) ? fn(e, ...args) : null));

module.exports = { onUi, handleUi, fromUi };
