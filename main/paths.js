// Folders of the app, so modules don't count "../.." to reach them.
//   main/      main process (this folder; by feature in security/, data/, features/)
//   preload/   scripts that run inside the UI and the web pages (preloads, injected scripts)
//   renderer/  the interface
//   assets/    icons, licenses
const path = require('path');

const ROOT = path.join(__dirname, '..');

module.exports = {
  ROOT,
  asset: (...p) => path.join(ROOT, 'assets', ...p),
  preload: (file) => path.join(ROOT, 'preload', file),
  renderer: (...p) => path.join(ROOT, 'renderer', ...p),
};
