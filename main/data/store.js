// Kona's data on disk: JSON files read with tolerance (missing or damaged → fallback), written
// atomically (.tmp + rename, so a crash or power loss never leaves half a file), per-profile files
// and the profile partition rule. Every JSON file Kona keeps in userData goes through here.
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

/** A profile's partition: persist:kona (the first profile) or persist:kona-<id>. Private windows are not profiles. */
const isProfilePartition = (p) => typeof p === 'string' && /^persist:kona(-[a-z0-9]{4,32})?$/.test(p);
/** The partition as a file or folder name. */
const partitionFileName = (partition) => partition.replace(/[^a-z0-9-]/gi, '_');

/** The file's JSON, or `fallback` when it is missing, damaged or null. */
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) ?? fallback; } catch { return fallback; }
}
/** Writes atomically. Throws when the disk refuses: the caller decides whether that matters. */
function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}
/**
 * A save() that runs `write` `wait` ms after the last call; with `maxWait`, a stream of changes
 * can't postpone a pending write longer than that.
 */
function debounced(write, wait, maxWait = Infinity) {
  let timer = null;
  let pendingSince = 0;
  return () => {
    clearTimeout(timer);
    const now = Date.now();
    if (!pendingSince) pendingSince = now;
    timer = setTimeout(() => { pendingSince = 0; write(); }, Math.max(0, Math.min(wait, pendingSince + maxWait - now)));
  };
}

/**
 * Per-profile data in <userData>/<name>/<profile>.json, cached in memory. `lists` are the keys
 * that are always arrays (a damaged file with null or the wrong type there doesn't replace them).
 */
function profileStore(name, lists) {
  const fileFor = (partition) => path.join(app.getPath('userData'), name, `${partitionFileName(partition)}.json`);
  const cache = new Map();
  const get = (partition) => {
    if (!cache.has(partition)) {
      const raw = readJSON(fileFor(partition), {});
      const data = { ...(typeof raw === 'object' ? raw : {}) };
      for (const k of lists) if (!Array.isArray(data[k])) data[k] = [];
      cache.set(partition, data);
    }
    return cache.get(partition);
  };
  return {
    get,
    save: (partition) => writeJSON(fileFor(partition), get(partition)),
    /** Deleted profile: its file leaves the disk and memory. */
    forget(partition) {
      cache.delete(partition);
      fs.rmSync(fileFor(partition), { force: true });
      fs.rmSync(`${fileFor(partition)}.tmp`, { force: true });
    },
  };
}

/** Encrypted with Windows' protection (safeStorage → DPAPI); null when it isn't available. */
const encrypt = (text) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text).toString('base64') : null);
const decrypt = (b64) => { try { return safeStorage.decryptString(Buffer.from(b64, 'base64')); } catch { return null; } };

module.exports = { isProfilePartition, partitionFileName, readJSON, writeJSON, debounced, profileStore, encrypt, decrypt };
