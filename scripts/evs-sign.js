// castLabs VMP registration (package.json → build.afterSign, after electron-builder writes the icon and version into the .exe): signs the packaged Kona.exe so that
// Netflix and other Widevine services agree to play. Uses the author's free EVS account, already signed in
// at ~/.config/evs (tool in ~/.local/kona-evs: python -m venv + pip install castlabs-evs).
//
// Without the tool, the build goes on with a warning (Widevine works, but Netflix refuses).
// KONA_REQUIRE_VMP=1 makes the build fail in that case (for published versions).
//
// Order: VMP must be the last change to the .exe. When there's a code signing certificate
// (Authenticode), the VMP signature must come AFTER it — move this step to after signtool.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PY = path.join(os.homedir(), '.local', 'kona-evs', 'bin', 'python');

exports.default = async function evsSign(context) {
  if (context.electronPlatformName !== 'win32') return;
  if (!fs.existsSync(PY)) {
    const msg = 'castLabs EVS not found: Kona ships without VMP registration (Netflix won’t play).';
    if (process.env.KONA_REQUIRE_VMP) throw new Error(msg);
    console.warn(`\n⚠ ${msg}\n`);
    return;
  }
  // -H: the main executable (without the hint, the tool may pick "Kona Uninstaller.exe")
  const hint = ['-H', context.packager.appInfo.productFilename];
  for (const f of fs.readdirSync(context.appOutDir)) if (/uninstaller\.exe\.sig$/i.test(f)) fs.rmSync(path.join(context.appOutDir, f));
  for (const args of [['sign-pkg', ...hint, context.appOutDir], ['verify-pkg', ...hint, context.appOutDir]]) {
    const r = spawnSync(PY, ['-m', 'castlabs_evs.vmp', '-n', ...args], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`castLabs EVS: "${args[0]}" failed (code ${r.status})`);
  }
};
