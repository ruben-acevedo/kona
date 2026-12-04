// Made-up websites for the screenshots (README and website), so they show no one else's site or photos.
// Each demo domain below is served from a folder here; every other address goes to the real internet.
// The domains don't exist (checked when they were picked), so the address bar shows a plausible address
// that belongs to no one. Photos: img/CREDITS.md.
// Usage, before main.js loads:  require('../demo-sites/serve.js')();
const { app, net } = require('electron');
const fs = require('fs');
const path = require('path');

const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json' };

const SITES = {
  'noastudio.design': 'studio',
  'alohaalmanac.travel': 'aloha',
  'saltandember.kitchen': 'food',
  'lumenfield.photo': 'photo',
};

function file(host, pathname) {
  const shared = /^\/(img|fonts)\//.test(pathname);
  const base = shared ? __dirname : path.join(__dirname, SITES[host]);
  let p = pathname === '/' ? '/index.html' : pathname;
  if (!path.extname(p)) p += '.html';
  const full = path.normalize(path.join(base, p));
  return full.startsWith(__dirname) ? full : null; // no climbing out of the folder
}

module.exports = function serveDemoSites() {
  const hook = (ses) => ses.protocol.handle('https', (req) => {
    const { hostname, pathname } = new URL(req.url);
    if (!SITES[hostname]) return net.fetch(req, { bypassCustomProtocolHandlers: true });
    const f = file(hostname, decodeURIComponent(pathname));
    if (!f || !fs.existsSync(f)) return new Response('Not found', { status: 404 });
    return new Response(fs.readFileSync(f), { headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } });
  });
  app.on('session-created', hook);
};
module.exports.SITES = SITES;
