// The Windows Electron used by Kona (to run, test and package): castLabs' build,
// the same as the official Electron plus Widevine (the protected-video component that Netflix, Spotify,
// Prime Video and Disney+ require). Downloaded straight from castLabs' Releases and checked against the SHA-256
// they publish. The project's npm keeps the official Electron (for WSL/Linux).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TAG = 'v45.2.1+wvcus';
const VERSION = TAG.slice(1);                 // 45.2.1+wvcus
const PLAIN_VERSION = VERSION.split('+')[0];  // 45.2.1 (for electron-builder)
const ASSET = `electron-${TAG}-win32-x64.zip`;
const BASE_URL = `https://github.com/castlabs/electron-releases/releases/download/${encodeURIComponent(TAG)}`;

const dirFor = (base) => path.join(base, `electron-${VERSION}`);

async function download(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status} ao baixar ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

// Files without which Electron doesn't open. Extraction is atomic (a temporary folder renamed at the
// end), but a folder left halfway by an older version of this script is refused too.
const REQUIRED = ['electron.exe', 'resources.pak', 'icudtl.dat', 'v8_context_snapshot.bin', 'snapshot_blob.bin',
  'ffmpeg.dll', 'version', 'locales/en-US.pak', 'resources/default_app.asar'];
/** Does the folder have the whole Electron? (used here, by `npm run windows` and by the packager) */
const isComplete = (dir) => REQUIRED.every((f) => fs.existsSync(path.join(dir, f)));

/** Makes sure castLabs' Electron is in <base>/electron-<version>; returns the folder. */
async function ensure(base) {
  const dir = dirFor(base);
  if (isComplete(dir)) return dir;
  if (fs.existsSync(dir)) console.log('The cached Electron is incomplete; downloading again.');
  console.log(`Downloading Electron ${VERSION} (castLabs, with Widevine) for Windows (first time only)…`);
  const sums = (await download(`${BASE_URL}/SHASUMS256.txt`)).toString('utf8');
  const expected = (sums.split('\n').find((l) => l.trim().endsWith(ASSET)) || '').trim().split(/\s+/)[0];
  if (!/^[a-f0-9]{64}$/.test(expected)) throw new Error(`SHA-256 for ${ASSET} not found`);
  const zip = await download(`${BASE_URL}/${ASSET}`);
  const got = crypto.createHash('sha256').update(zip).digest('hex');
  if (got !== expected) throw new Error(`SHA-256 doesn't match for ${ASSET}`);
  const AdmZip = require('adm-zip');
  // extracts alongside and only swaps at the end: an interrupted extraction never becomes the "ready" cache
  const tmp = `${dir}.partial-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  new AdmZip(zip).extractAllTo(tmp, true);
  if (!isComplete(tmp)) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error(`${ASSET} came without essential files`); }
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);
  return dir;
}

module.exports = { VERSION, PLAIN_VERSION, dirFor, ensure, isComplete };
