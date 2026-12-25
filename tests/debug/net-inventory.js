// AC3 audit: every request Kona makes by itself. Fresh profile, Kona left on the new tab page for
// KONA_NET_IDLE ms (default 120 s), Chromium's net log on (all sessions); then lists host, path and count.
// KONA_NET_PRIVATE=1: the same, with only a private window left open.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.KONA_USER_DATA = path.join(os.tmpdir(), `kona-net-${process.pid}`);
require('../../main/main.js');
const { app, BrowserWindow, netLog } = require('electron');
const openPrivate = require('../fixtures/private-window');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('R', ...a);
const IDLE = Number(process.env.KONA_NET_IDLE || 120000);
app.whenReady().then(async () => {
  const file = path.join(os.tmpdir(), `kona-net-${process.pid}.json`);
  try {
    await netLog.startLogging(file, { captureMode: 'default' });
    let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
    if (process.env.KONA_NET_PRIVATE) { await sleep(3000); await openPrivate(w); w.close(); }
    await sleep(IDLE);
    await netLog.stopLogging();
    // the net log is JSON; URL_REQUEST_START_JOB carries the url and the method
    const j = JSON.parse(fs.readFileSync(file, 'utf8').replace(/,\s*$/, '').replace(/\]\s*,?\s*$/, ']') + (fs.readFileSync(file, 'utf8').trim().endsWith('}') ? '' : '}'));
    const types = Object.fromEntries(Object.entries(j.constants.logEventTypes).map(([k, v]) => [v, k]));
    const seen = new Map();
    for (const e of j.events) {
      if (types[e.type] !== 'URL_REQUEST_START_JOB' || !e.params?.url) continue;
      const u = e.params.url;
      if (!/^(https?|wss?):/.test(u)) continue;
      const k = `${e.params.method || 'GET'} ${u.replace(/\?.*/, (q) => (q.length > 1 ? '?…' : ''))}`;
      seen.set(k, (seen.get(k) || 0) + 1);
    }
    log(`${seen.size} distinct requests in ${IDLE / 1000} s${process.env.KONA_NET_PRIVATE ? ' (private)' : ''}:`);
    for (const [k, n] of [...seen].sort()) log(`${String(n).padStart(3)}× ${k}`);
  } catch (e) { log('error', e.stack); }
  try { fs.rmSync(file, { force: true }); } catch { /* in use */ }
  app.exit(0);
});
