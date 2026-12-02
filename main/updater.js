// Automatic updates (installed app only). Looks for a new version in the GitHub Releases
// at startup and every 4 hours, downloads in the background and installs when Kona closes.
// The UI only gets a notice that the update is ready.
const { app } = require('electron');
const { onUi } = require('./ipc');

const EVERY = 4 * 60 * 60 * 1000;

function startUpdater(win) {
  if (!app.isPackaged || process.env.KONA_NO_UPDATE) return;
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch { return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', (info) => win()?.webContents.send('update:ready', { version: info.version }));
  // "Restart now" in the notice: closes, installs and opens Kona again (the tabs come back as they were)
  onUi('update:install', () => autoUpdater.quitAndInstall(true, true));
  autoUpdater.on('error', () => { /* no network or no published version: try again later */ });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 15000); // after the app finished opening
  setInterval(check, EVERY);
}

module.exports = { startUpdater };
