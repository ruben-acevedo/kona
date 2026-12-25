// Opens a private window from the window `w`, as Ctrl+Shift+N does, and waits until its UI can be used.
const { BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = async (w) => {
  const before = new Set(BrowserWindow.getAllWindows());
  await w.webContents.executeJavaScript("shortcut('n', true); 0");
  for (let i = 0; i < 100; i++) {
    const p = BrowserWindow.getAllWindows().find((x) => !before.has(x) && x.webContents.getURL().includes('index.html'));
    if (p && await p.webContents.executeJavaScript("library.isPrivate() && document.body.classList.contains('ready')").catch(() => false)) return p;
    await sleep(100);
  }
  throw new Error('the private window did not open');
};
