// A6: with the real Chrome Web Store. Inside the real Kona (global fetch wrapped), installing an extension
// verifies its CRX signatures and installs; the same package with one byte changed is refused.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-crx-${process.pid}`);
require('../../main/main.js');
const { app, session } = require('electron');
const { installExtension } = require('electron-chrome-web-store');
const log = (...a) => console.log('R', ...a);
const ID = 'eimadpbcbfnmbkopoojfekhnkhdbieeh'; // Dark Reader
app.whenReady().then(async () => {
  try {
    const ses = session.fromPartition('persist:crx-test');
    const dir = path.join(app.getPath('userData'), 'crx-test');
    const ext = await installExtension(ID, { session: ses, extensionsPath: dir });
    log(ext?.id === ID ? 'PASS' : 'FAIL', 'real extension installs through the check', ext?.name);
    const url = `https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx3&x=id%3D${ID}%26uc&prodversion=${process.versions.chrome}`;
    const crx = Buffer.from(await (await fetch(url)).arrayBuffer());
    crx[crx.length - 200] ^= 1;
    // through the wrapped global fetch (as the library downloads): the tampered bytes must not come through
    try { await fetch(`data:application/x-chrome-extension;base64,${crx.toString('base64')}`); log('FAIL', 'tampered package came through fetch'); } catch (e) { log('PASS', 'tampered package refused by fetch:', e.message); }
  } catch (e) { log('error', e.stack); }
  app.exit(0);
});
