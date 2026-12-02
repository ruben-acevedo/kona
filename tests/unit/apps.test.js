'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load, memoryFiles, mockIpc } = require('./helpers');

const REQ = { name: 'My <App>', startUrl: 'https://app.test/start', scope: 'https://app.test/', partition: 'persist:kona-work', icon: 'data:image/png;base64,YQ==', themeColor: 't'.repeat(60), desktop: true };

function setup({ platform = 'linux', packaged = true, images = {}, env = {}, files = {}, shortcutOk = true, fetch } = {}) {
  const fs = memoryFiles(), ipc = mockIpc(), opened = [], browser = [], broadcasts = [], closed = [], links = [];
  Object.entries(files).forEach(([k, v]) => fs.files.set(k, v));
  fs.mkdirSync = () => {};
  fs.readdirSync = () => [];
  fs.rmdirSync = () => {};
  const image = (size = { width: 64, height: 64 }, empty = false) => ({ getSize: () => size, isEmpty: () => empty, toDataURL: () => 'data:image/png;base64,X',
    resize() { return this; }, crop() { return this; }, toPNG: () => Buffer.from('png') });
  const wc = { getType: () => 'webview', getURL: () => 'https://app.test/x', session: { fetch }, executeJavaScript: async () => null };
  const electron = { app: { getPath: (k) => k, isPackaged: packaged, getAppPath: () => '/app' },
    nativeImage: { createFromPath: () => images.path || image({ width: 1, height: 1 }, true), createFromDataURL: () => images.data || image(),
      createFromBuffer: () => images.buffer || image({ width: 100, height: 40 }) },
    shell: { writeShortcutLink: (...a) => { links.push(a); if (shortcutOk === 'throw') throw new Error('denied'); return shortcutOk; } },
    webContents: { fromId: (id) => (id === 1 ? wc : null) } };
  const apps = load('main/features/apps.js', { fs, electron, '../ipc': ipc }, { process: { platform, env, execPath: '/kona' } });
  apps.register({ openAppWindow: (a, u) => opened.push([a.id, u]), openInBrowser: (u) => browser.push(u),
    appWindows: () => [{ close: () => closed.push(1) }], broadcast: (...a) => broadcasts.push(a) });
  return { apps, fs, ipc, opened, browser, broadcasts, closed, links, wc, call: (k, ...a) => ipc.call('app:' + k, {}, ...a), image };
}

test('App arguments and Windows identities are derived from a validated id', () => {
  const { apps } = setup({ packaged: false });
  assert.equal(apps.appIdFrom(['x', '--kona-app=0123456789ab']), '0123456789ab');
  assert.equal(apps.appIdFrom(['--kona-app=../etc']), null);
  assert.equal(apps.appIdFrom(), null);
  assert.equal(apps.appUserModelId('abc'), 'com.ruben-acevedo.kona.app.abc');
  assert.equal(apps.launchArgs('abc'), '"/app" --kona-app=abc');
  assert.equal(setup().apps.launchArgs('abc'), '--kona-app=abc');
});

test('Install rejects incomplete requests and stores a sanitized app with its icons', async () => {
  const t = setup();
  for (const bad of [null, { ...REQ, startUrl: 'ftp://x' }, { ...REQ, scope: 'nope' }, { ...REQ, partition: 'bad' }, { ...REQ, scope: 'https://other.test/' },
    { ...REQ, name: '<>' }, { ...REQ, icon: 'http://x/icon.png' }]) assert.equal(await t.call('install', bad), null);
  const empty = setup({ images: { data: { isEmpty: () => true } } });
  assert.equal(await empty.call('install', REQ), null);
  const flat = setup({ images: { data: { getSize: () => ({ width: 0, height: 0 }), isEmpty: () => false } } });
  assert.equal(await flat.call('install', REQ), null);
  const info = await t.call('install', { ...REQ, open: true, openUrl: 'https://app.test/deep' });
  assert.equal(info.name, 'My App');
  assert.equal(info.icon, '');
  assert.equal(t.fs.files.size, 3);
  assert.deepEqual(t.opened, [[info.id, 'https://app.test/deep']]);
  assert.deepEqual(t.call('list').map((a) => a.id), [info.id]);
  assert.equal(t.call('get', info.id).partition, REQ.partition);
  const wide = setup({ images: { data: t.image({ width: 80, height: 40 }) } });
  assert.ok(await wide.call('install', { ...REQ, open: false, themeColor: 3 }));
  assert.deepEqual(wide.opened, []);
  const again = await t.call('install', { ...REQ, openUrl: 'https://elsewhere.test/' });
  assert.equal(again.id, info.id);
  assert.equal(t.opened.at(-1)[1], REQ.startUrl);
});

test('Windows shortcuts are created per app, replaced on reinstall and removed on uninstall', async () => {
  const t = setup({ platform: 'win32', packaged: false });
  const info = await t.call('install', REQ);
  assert.equal(t.links.length, 2);
  assert.match(t.links[0][0], /Kona Apps/);
  assert.equal(t.links[0][2].args, `"/app" --kona-app=${info.id}`);
  assert.equal(t.links[1][0], path.join('desktop', 'My App.lnk'));
  await t.call('install', { ...REQ, desktop: false });
  assert.equal(t.links.length, 3);
  assert.equal(t.call('uninstall', info.id), true);
  assert.equal(t.call('uninstall', info.id), false);
  assert.equal(t.closed.length, 1);
  assert.equal(t.broadcasts.at(-1)[0], 'apps:changed');
  const bad = setup({ platform: 'win32', shortcutOk: 'throw', env: { KONA_SHORTCUT_DIR: 'tmp' } });
  const error = console.error; console.error = () => {};
  try { assert.ok(await bad.call('install', REQ)); } finally { console.error = error; }
  const refused = setup({ platform: 'win32', shortcutOk: false, env: { KONA_SHORTCUT_DIR: 'tmp' } });
  const installed = await refused.call('install', REQ);
  assert.equal(refused.links.length, 2);
  assert.ok(refused.links[0][0].startsWith(path.join('tmp', 'Start Menu')));
  assert.equal(refused.call('uninstall', installed.id), true);
});

test('Inspect merges page icons with the manifest and only trusts same-site start addresses', async () => {
  const page = { url: 'https://app.test/dir/page', title: 'Page', manifest: 'https://app.test/m.json', theme: '#fff', appName: '',
    icons: [{ href: 'https://app.test/a.png', sizes: '', type: '' }, { href: 'https://app.test/v.svg', sizes: 'any', type: 'image/svg+xml' }] };
  const manifest = { short_name: 'Short', start_url: 'https://evil.test/', scope: 'https://evil.test/', theme_color: '#000',
    icons: [{ src: 'big.png', sizes: '512x512' }, { src: 'mono.png', sizes: '48x48', purpose: 'monochrome' }, { src: 'http://[bad', sizes: '1x1' }] };
  const fetched = [];
  const fetch = async (url) => { fetched.push(url); return url.endsWith('m.json') ? { ok: true, json: async () => manifest }
    : url.endsWith('big.png') ? { ok: false } : { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; };
  const t = setup({ fetch });
  t.wc.executeJavaScript = async () => page;
  const info = await t.call('inspect', 1);
  assert.deepEqual([info.name, info.startUrl, info.scope, info.themeColor, info.hasManifest], ['Short', 'https://app.test/', 'https://app.test/', '#000', true]);
  assert.equal(info.icon, 'data:image/png;base64,X');
  assert.ok(!fetched.some((u) => u.endsWith('.svg') || u.includes('mono')));
  assert.equal(t.call('inspect', 9), null);
  t.wc.executeJavaScript = async () => { throw new Error('gone'); };
  assert.equal(await t.call('inspect', 1), null);
  t.wc.executeJavaScript = async () => ({ ...page, url: 'about:blank' });
  assert.equal(await t.call('inspect', 1), null);
  t.wc.executeJavaScript = async () => ({ ...page, manifest: '', icons: [], title: '' , url: 'https://noname.test/' });
  assert.equal((await t.call('inspect', 1)).name, 'noname.test');
  const broken = setup({ fetch: async () => ({ ok: true, json: async () => { throw new Error('bad json'); }, arrayBuffer: async () => { throw new Error('x'); } }) });
  broken.wc.executeJavaScript = async () => page;
  assert.equal((await broken.call('inspect', 1)).hasManifest, false);
  const offline = setup({ fetch: async () => { throw new Error('offline'); } });
  offline.wc.executeJavaScript = async () => page;
  assert.equal((await offline.call('inspect', 1)).icon, null);
});

test('App checks, opening, browser hand-off and stored records tolerate invalid input', async () => {
  const stored = JSON.stringify([{ id: '0123456789ab', name: 'Old', partition: 'persist:kona', scope: 'https://app.test/', startUrl: 'https://app.test/' }, { id: 'bad' }, null]);
  const t = setup({ files: { [path.join('userData', 'apps.json')]: stored } });
  assert.deepEqual(t.call('list').map((a) => a.id), ['0123456789ab']);
  assert.deepEqual(await t.call('check', 1, 'persist:kona'), { manifest: true, installed: '0123456789ab' });
  assert.deepEqual(await t.call('check', 1, 'persist:kona-other'), { manifest: false, installed: null });
  t.wc.executeJavaScript = async () => { throw new Error('closed'); };
  assert.deepEqual(await t.call('check', 1, 'persist:kona-other'), { manifest: false, installed: null });
  assert.equal(await t.call('check', 9, 'persist:kona'), null);
  assert.equal(t.call('open', 'missing'), false);
  assert.equal(t.call('open', '0123456789ab', 'https://app.test/in'), true);
  assert.equal(t.call('open', '0123456789ab', 'https://out.test/'), true);
  assert.deepEqual(t.opened.map((o) => o[1]), ['https://app.test/in', 'https://app.test/']);
  t.ipc.call('app:browser', {}, 'https://x.test'); t.ipc.call('app:browser', {}, 5);
  assert.deepEqual(t.browser, ['https://x.test', '']);
  assert.equal(t.call('get', 'missing'), null);
  assert.equal(setup({ files: { [path.join('userData', 'apps.json')]: '{bad' } }).call('list').length, 0);
  t.fs.writeFileSync = () => { throw new Error('disk full'); };
  const error = console.error; console.error = () => {};
  try { assert.equal(t.call('uninstall', '0123456789ab'), true); } finally { console.error = error; }
});
