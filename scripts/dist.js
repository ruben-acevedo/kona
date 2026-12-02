// Builds the Windows installer from WSL:
//   0. installer/KonaSetup.cs (/define:UNINSTALL) → build-extra/Kona Uninstaller.exe: the uninstall
//      window, which goes inside the app (package.json → build.extraFiles) and Windows calls.
//   1. electron-builder → dist/Kona-<version>-update.exe: the NSIS installer (engine). Installs for
//      all users (Program Files, asks for administrator), creates shortcuts, registers the uninstall and is what automatic updates download.
//   2. installer/KonaSetup.cs → dist/Kona-Setup-<version>.exe: Kona's install window
//      (WPF, compiled with the csc.exe that ships with Windows), with the engine embedded and run silently.
//      It's the file people download.
//
//   npm run dist                     → builds everything (without publishing)
//   npm run dist -- --installer-only → only recompiles the install window (reuses the engine)
//   npm run dist -- --publish        → also publishes a GitHub Release (needs gh signed in):
//                                      Kona-Setup to download and the engine + latest.yml for updates
//
// Packaging runs on Linux. NSIS calls "wine" for a single step, which
// scripts/wine-shim/wine handles without Wine. Temporary files and cache live in %LOCALAPPDATA%\Kona-dev,
// in a path Windows sees as C:\ (csc.exe runs on Windows).
//
// Code signing: with a certificate, set CSC_LINK (.pfx file) and CSC_KEY_PASSWORD before
// running; electron-builder signs Kona.exe and the engine. The two windows (Kona-Setup and
// Kona Uninstaller) still need to be signed with the same certificate — see ROADMAP (E1).
// Without a certificate everything comes out unsigned (Windows SmartScreen warns on the 1st install).
// Without signing, package.json has "verifyUpdateCodeSignature": false: otherwise the installed Kona refuses
// every update (it would require the publisher's signature). Updates are still checked through the SHA-512
// in latest.yml, downloaded from GitHub over HTTPS. With a certificate, switch to signtoolOptions.publisherName.
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const pkg = require(path.join(ROOT, 'package.json'));
const electronWin = require('./electron-win'); // castLabs' Electron (with Widevine)
const localAppData = execFileSync('cmd.exe', ['/c', 'echo %LOCALAPPDATA%'], { cwd: '/mnt/c', encoding: 'utf8' }).trim();
const base = execFileSync('wslpath', ['-u', path.join(localAppData, 'Kona-dev')], { encoding: 'utf8' }).trim();
const electronDist = electronWin.dirFor(base);
const work = path.join(base, 'build');
const out = path.join(work, 'dist');
const publish = process.argv.includes('--publish');
const installerOnly = process.argv.includes('--installer-only');

if (!electronWin.isComplete(electronDist)) {
  console.error('Electron for Windows hasn’t been downloaded yet (or is incomplete): run "npm run windows" once.');
  process.exit(1);
}
if (!installerOnly) fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(work, 'tmp'), { recursive: true });

const env = {
  ...process.env,
  PATH: `${path.join(__dirname, 'wine-shim')}:${process.env.PATH}`,
  TMPDIR: path.join(work, 'tmp'),
  ELECTRON_BUILDER_CACHE: path.join(work, 'cache'),
};
if (publish) env.GH_TOKEN = env.GH_TOKEN || execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();

/* ── Compiling the windows (install / uninstall) ── */
const win = (p) => execFileSync('wslpath', ['-w', p], { encoding: 'utf8' }).trim();
const NET = '/mnt/c/Windows/Microsoft.NET/Framework64/v4.0.30319';
const v4 = `${pkg.version.split('-')[0]}.0`;

function compile({ outFile, uninstall = false, engine = null, estimatedBytes = 0 }) {
  const info = path.join(work, uninstall ? 'BuildInfoUninstall.cs' : 'BuildInfo.cs');
  fs.writeFileSync(info, `using System.Reflection;
[assembly: AssemblyTitle("Kona")]
[assembly: AssemblyDescription(${JSON.stringify(uninstall ? 'Kona Uninstaller' : 'Kona Setup')})]
[assembly: AssemblyProduct("Kona")]
[assembly: AssemblyCompany(${JSON.stringify(pkg.author.name)})]
[assembly: AssemblyCopyright(${JSON.stringify(pkg.build.copyright)})]
[assembly: AssemblyVersion("${v4}")]
[assembly: AssemblyFileVersion("${v4}")]
[assembly: AssemblyInformationalVersion("${pkg.version}")]
static class BuildInfo { public const long EstimatedBytes = ${estimatedBytes}L; }
`);
  const tmpOut = path.join(work, path.basename(outFile)); // csc writes to C:\ and then we copy
  const csc = spawnSync(`${NET}/csc.exe`, [
    '/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', '/codepage:65001',
    ...(uninstall ? ['/define:UNINSTALL'] : []),
    `/out:${win(tmpOut)}`,
    `/win32icon:${win(path.join(ROOT, 'assets', 'icon.ico'))}`,
    `/win32manifest:${win(path.join(ROOT, 'installer', 'app.manifest'))}`,
    `/resource:${win(path.join(ROOT, 'installer', 'windows-files.txt'))},windows-files.txt`,
    ...(engine ? [`/resource:${win(engine)},payload.exe`] : []),
    `/resource:${win(path.join(ROOT, 'assets', 'icon-256.png'))},icon.png`,
    `/reference:${win(`${NET}/WPF/PresentationFramework.dll`)}`,
    `/reference:${win(`${NET}/WPF/PresentationCore.dll`)}`,
    `/reference:${win(`${NET}/WPF/WindowsBase.dll`)}`,
    `/reference:${win(`${NET}/System.Xaml.dll`)}`,
    win(path.join(ROOT, 'installer', 'KonaSetup.cs')), win(info),
  ], { cwd: work, encoding: 'utf8' });
  if (csc.status !== 0) { console.error(csc.stdout, csc.stderr); process.exit(1); }
  if (tmpOut !== outFile) { fs.mkdirSync(path.dirname(outFile), { recursive: true }); fs.copyFileSync(tmpOut, outFile); }
}

const dirSize = (d) => fs.readdirSync(d, { withFileTypes: true })
  .reduce((n, e) => n + (e.isDirectory() ? dirSize(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);

/* ── 0 and 1. Uninstaller + NSIS engine ── */
if (!installerOnly) {
  fs.rmSync(path.join(ROOT, 'build-extra'), { recursive: true, force: true });
  compile({ outFile: path.join(ROOT, 'build-extra', 'Kona Uninstaller.exe'), uninstall: true });
  // Expand the same inventory embedded in the Windows dialogs into exact NSIS removal operations.
  const files = fs.readFileSync(path.join(ROOT, 'installer/windows-files.txt'), 'utf8').trim().split(/\r?\n/);
  const folders = new Set();
  for (const file of files) {
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) folders.add(dir);
  }
  const windowsPath = (file) => file.replaceAll('/', '\\');
  const commands = [
    ...Array.from(folders).sort().map(dir => `CreateDirectory "$PLUGINSDIR\\old-install\\${windowsPath(dir)}"`),
    ...files.filter(file => file !== 'Uninstall Kona.exe').map(file => `!insertmacro konaStageFile "${windowsPath(file)}"`),
    ...Array.from(folders).sort().reverse().map(dir => `RMDir "$INSTDIR\\${windowsPath(dir)}"`),
  ];
  fs.writeFileSync(path.join(ROOT, 'build-extra/remove-files.nsh'), commands.join('\n'));
  execFileSync('node', [path.join(__dirname, 'licenses.js')], { cwd: ROOT, stdio: 'inherit' }); // keeps assets/licenses.json up to date
  // electron-builder only builds the files; step 3 publishes, with everything ready and checked
  const r = spawnSync('npx', ['electron-builder', '--win', '--x64', '--publish', 'never',
    `-c.electronDist=${electronDist}`, `-c.electronVersion=${electronWin.PLAIN_VERSION}`, `-c.directories.output=${out}`], { cwd: ROOT, env, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
  const packed = path.join(out, 'win-unpacked');
  const actual = new Set(fs.readdirSync(packed, { recursive: true })
    .filter(file => fs.statSync(path.join(packed, file)).isFile()));
  // NSIS adds these during installation. The VMP sidecar is optional on unsigned development builds.
  actual.add('Uninstall Kona.exe');
  actual.add('uninstallerIcon.ico');
  actual.add('Kona.exe.sig');
  const difference = [...files.filter(file => !actual.has(file)), ...[...actual].filter(file => !files.includes(file))];
  if (difference.length) throw new Error(`Update installer/windows-files.txt to match the package: ${difference.join(', ')}`);
}

/* ── 2. Install window (Kona-Setup) ── */
const engine = path.join(out, `Kona-${pkg.version}-update.exe`);
const setupName = `Kona-Setup-${pkg.version}.exe`;
const setup = path.join(out, setupName);
compile({ outFile: setup, engine, estimatedBytes: dirSize(path.join(out, 'win-unpacked')) });

/* ── 3. Publish (--publish) ──
   Everything is built and checked first; the files go to a draft Release (invisible to
   updates and to the download link) and it's only published once all four are there. If something fails
   halfway, running `node scripts/dist.js --publish` again completes the same draft. */
const releaseNotes = (v) => `**To install Kona, download \`Kona-Setup-${v}.exe\`** below and run it.

Windows may show a blue "Windows protected your PC" screen the first time, because the installer isn't signed yet: click **More info → Run anyway**.

Already have Kona? It updates itself — no need to download anything.

<sub>The other files (\`Kona-${v}-update.exe\`, \`.blockmap\`, \`latest.yml\`) are used by the automatic updater.</sub>`;

function publishRelease() {
  const { owner, repo } = pkg.build.publish[0];
  const tag = `v${pkg.version}`;
  const gh = (args, opts = {}) => execFileSync('gh', [...args, '--repo', `${owner}/${repo}`], { cwd: ROOT, encoding: 'utf8', env, ...opts });
  const files = [setup, engine, `${engine}.blockmap`, path.join(out, 'latest.yml')];
  const missing = files.filter((f) => !fs.existsSync(f));
  if (missing.length) throw new Error(`Missing files: ${missing.map((f) => path.basename(f)).join(', ')}`);
  // latest.yml must point to this engine (version, name and hash)
  const yml = fs.readFileSync(files[3], 'utf8');
  const sha = require('crypto').createHash('sha512').update(fs.readFileSync(engine)).digest('base64');
  if (!yml.includes(`version: ${pkg.version}`) || !yml.includes(`path: ${path.basename(engine)}`) || !yml.includes(`sha512: ${sha}`)) {
    throw new Error('latest.yml doesn’t match the built engine');
  }
  let existing = null;
  try { existing = JSON.parse(gh(['release', 'view', tag, '--json', 'isDraft'], { stdio: ['ignore', 'pipe', 'ignore'] })); } catch { /* doesn't exist yet */ }
  if (existing && !existing.isDraft) throw new Error(`Release ${tag} is already published.`);
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  if (!existing) gh(['release', 'create', tag, '--draft', '--title', pkg.version, '--notes', releaseNotes(pkg.version), '--target', commit, ...files], { stdio: 'inherit' });
  else gh(['release', 'upload', tag, '--clobber', ...files], { stdio: 'inherit' });
  const assets = JSON.parse(gh(['release', 'view', tag, '--json', 'assets'])).assets.map((a) => a.name);
  const absent = files.map((f) => path.basename(f)).filter((n) => !assets.includes(n));
  if (absent.length) throw new Error(`The draft is missing: ${absent.join(', ')}`);
  gh(['release', 'edit', tag, '--draft=false', '--latest', '--notes', releaseNotes(pkg.version)], { stdio: 'inherit' });
  console.log(`\nPublished: https://github.com/${owner}/${repo}/releases/tag/${tag}`);
}
if (publish) {
  try { publishRelease(); } catch (e) {
    console.error(`\nNot published: ${e.message}\nThe Release is still a draft (or wasn't created); fix it and run again: node scripts/dist.js --publish`);
    process.exit(1);
  }
}

// brings the files to the project's dist/
const dest = path.join(ROOT, 'dist');
fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });
for (const f of fs.readdirSync(out)) if (/\.(exe|blockmap|yml)$/.test(f)) fs.copyFileSync(path.join(out, f), path.join(dest, f));
console.log('\nInstaller:', path.join(dest, setupName));
console.log('Engine (updates):', path.join(dest, path.basename(engine)));
