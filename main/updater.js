// Automatic updates (installed app only). Looks for a new version in the GitHub Releases
// at startup and every 4 hours, downloads in the background and installs when Kona closes.
// Settings › About can check on request and shows where things stand; errors go to updater.log.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { onUi, handleUi } = require('./ipc');

const EVERY = 4 * 60 * 60 * 1000;
const LOG_MAX = 64 * 1024;

/** Appends a line to updater.log in the profile folder, starting over when it grows too big. */
function log(msg) {
  try {
    const file = path.join(app.getPath('userData'), 'updater.log');
    if ((fs.statSync(file, { throwIfNoEntry: false })?.size || 0) > LOG_MAX) fs.rmSync(file);
    fs.appendFileSync(file, `${new Date().toISOString()} ${msg}\n`);
  } catch { /* a log that can't be written mustn't break updates */ }
}

function startUpdater(win) {
  // idle · checking · latest · downloading · ready · error · dev (not the installed app)
  let state = { status: 'idle' };
  let autoUpdater = null;
  if (app.isPackaged && !process.env.KONA_NO_UPDATE) {
    try { ({ autoUpdater } = require('electron-updater')); } catch (err) { log(`load failed: ${err.message}`); }
  }
  const fail = (err) => {
    const message = String(err?.message || err || 'unknown error').split('\n')[0].slice(0, 200);
    log(`error: ${err?.stack || message}`);
    state = { status: 'error', error: message };
  };
  const check = async () => {
    if (state.status === 'checking' || state.status === 'downloading' || state.status === 'ready') return;
    state = { status: 'checking' };
    try {
      await autoUpdater.checkForUpdates();
      if (state.status === 'checking') state = { status: 'latest' }; // no event came: nothing newer
    } catch (err) { fail(err); }
  };
  // Settings › About: { check: true } looks now; otherwise just the current state
  handleUi('update:check', async (_e, opts = {}) => {
    if (!autoUpdater) return { status: 'dev' };
    if (opts?.check) await check();
    return state;
  });
  if (!autoUpdater) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (info) => { state = { status: 'downloading', version: info.version }; log(`downloading ${info.version}`); });
  autoUpdater.on('update-not-available', () => { state = { status: 'latest' }; });
  autoUpdater.on('update-downloaded', (info) => {
    state = { status: 'ready', version: info.version };
    log(`ready ${info.version}`);
    win()?.webContents.send('update:ready', { version: info.version });
  });
  autoUpdater.on('error', fail); // no network or no published version: try again later
  // "Restart now": closes, installs and opens Kona again (the tabs come back as they were)
  onUi('update:install', () => autoUpdater.quitAndInstall(true, true));
  setTimeout(check, 15000); // after the app finished opening
  setInterval(check, EVERY);
}

module.exports = { startUpdater };
