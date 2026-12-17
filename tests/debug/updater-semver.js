// The updater with the semver it really loads: which copy electron-updater resolves, that crafted long
// ranges no longer stall the parser (GHSA-rfgr-cjwv-66j6), and a real check against Kona's GitHub Releases
// (no download): the current version is "latest", an older one sees the update. Needs internet; no window.
const os = require('os'); const fs = require('fs'); const path = require('path');
const { app } = require('electron');
const tmp = path.join(os.tmpdir(), `kona-updater-${process.pid}`);
app.setPath('userData', tmp);
let fails = 0;
const check = (ok, msg) => { console.log(ok ? 'OK  ' : 'FAIL', msg); if (!ok) fails++; };

app.whenReady().then(async () => {
  try {
    const pkg = require('../../package.json');
    const updaterDir = path.dirname(require.resolve('electron-updater/package.json'));
    const semverPkg = require.resolve('semver/package.json', { paths: [updaterDir] });
    const semver = require(path.dirname(semverPkg));
    const version = require(semverPkg).version;
    console.log('semver loaded by electron-updater:', version, '·', path.relative(path.join(__dirname, '..', '..'), semverPkg));
    check(semver.gte(version, '7.8.6'), `patched semver (${version} >= 7.8.6)`);
    check(!fs.existsSync(path.join(updaterDir, 'node_modules', 'semver')), 'no private (old) copy inside electron-updater');

    for (const [name, text] of [['32000 × "="', '='.repeat(32000)], ['32000 × "v"', 'v'.repeat(32000)], ['"1.0.0 " + 32000 × "="', `1.0.0 ${'='.repeat(32000)}`]]) {
      const t = Date.now();
      try { semver.validRange(text); } catch { /* an invalid range may throw; only the time matters */ }
      const ms = Date.now() - t;
      check(ms < 200, `crafted range ${name} parsed in ${ms}ms`);
    }

    // The same updater the app uses, pointed at the real releases; nothing is downloaded or installed
    const yml = path.join(tmp, 'dev-app-update.yml');
    fs.mkdirSync(tmp, { recursive: true });
    const pub = pkg.build.publish[0];
    fs.writeFileSync(yml, `provider: ${pub.provider}\nowner: ${pub.owner}\nrepo: ${pub.repo}\n`);
    const { autoUpdater } = require('electron-updater');
    autoUpdater.forceDevUpdateConfig = true;
    autoUpdater.updateConfigPath = yml;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.logger = null;
    const events = [];
    for (const ev of ['update-available', 'update-not-available', 'error']) autoUpdater.on(ev, (info) => events.push(`${ev}${info?.version ? ` ${info.version}` : info?.message ? ` ${info.message.split('\n')[0]}` : ''}`));
    const look = async (as) => {
      events.length = 0;
      autoUpdater.currentVersion = semver.parse(as);
      const r = await autoUpdater.checkForUpdates();
      return { latest: r?.updateInfo?.version, available: r?.isUpdateAvailable, events: events.join(', ') };
    };

    const now = await look(pkg.version);
    console.log(`as ${pkg.version}:`, JSON.stringify(now));
    check(!!semver.valid(now.latest), `GitHub answered with a valid latest version (${now.latest})`);
    check(now.available === semver.gt(now.latest, pkg.version), `as ${pkg.version}: ${now.available ? 'update available' : 'already the latest'} (${now.events})`);

    const old = await look('0.6.0');
    console.log('as 0.6.0:', JSON.stringify(old));
    check(old.available === true && old.events.startsWith('update-available'), `as 0.6.0: sees the update to ${old.latest} (${old.events})`);
  } catch (err) {
    check(false, `script error: ${err?.stack || err}`);
  }
  console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temp folder */ }
  app.exit(fails ? 1 : 0);
});
