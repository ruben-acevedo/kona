'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { verifyCrx, wrapFetch } = require('../../main/security/crx-verify');

// protobuf: length-delimited field
const field = (n, b) => {
  const out = [];
  let v = n * 8 + 2; while (v > 127) { out.push((v & 127) | 128); v = Math.floor(v / 128); } out.push(v);
  let l = b.length; while (l > 127) { out.push((l & 127) | 128); l = Math.floor(l / 128); } out.push(l);
  return Buffer.concat([Buffer.from(out), b]);
};
/** A CRX3 signed by the given keys (the first one is the developer's). */
function makeCrx(keys, archive = Buffer.from('PK fake zip')) {
  const der = (k) => k.publicKey.export({ type: 'spki', format: 'der' });
  const crxId = crypto.createHash('sha256').update(der(keys[0])).digest().subarray(0, 16);
  const signed = field(1, crxId);
  const size = Buffer.alloc(4); size.writeUInt32LE(signed.length);
  const msg = Buffer.concat([Buffer.from('CRX3 SignedData\x00', 'latin1'), size, signed, archive]);
  const header = Buffer.concat([...keys.map((k) => field(2, Buffer.concat([field(1, der(k)), field(2, crypto.sign('sha256', msg, k.privateKey))]))), field(10000, signed)]);
  const pre = Buffer.alloc(12); pre.write('Cr24', 0, 'latin1'); pre.writeUInt32LE(3, 4); pre.writeUInt32LE(header.length, 8);
  return Buffer.concat([pre, header, archive]);
}
const rsa = () => crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });

test('CRX check refuses packages without the Web Store signature, tampered or malformed ones', () => {
  const crx = makeCrx([rsa(), rsa()]);
  assert.throws(() => verifyCrx(crx), /not signed by the Chrome Web Store/);
  const tampered = Buffer.from(crx); tampered[tampered.length - 1] ^= 1;
  assert.throws(() => verifyCrx(tampered), /signature does not match/);
  const v2 = Buffer.from(crx); v2.writeUInt32LE(2, 4);
  assert.throws(() => verifyCrx(v2), /Unsupported CRX version/);
  assert.throws(() => verifyCrx(Buffer.from('PK not a crx')), /Invalid CRX format/);
  const cut = crx.subarray(0, 40);
  assert.throws(() => verifyCrx(cut), /Invalid CRX/);
});

test('A CRX downloaded through fetch only comes through when valid; other responses pass untouched', async () => {
  const bodies = { '/crx': makeCrx([rsa()]), '/page': Buffer.from('hello') };
  const target = { fetch: async (url) => new Response(bodies[url]) };
  wrapFetch(target);
  await assert.rejects(target.fetch('/crx'), /not signed by the Chrome Web Store/);
  assert.equal(await (await target.fetch('/page')).text(), 'hello');
  assert.equal(await (await target.fetch('/crx', {})).arrayBuffer().then((b) => b.byteLength), bodies['/crx'].length);
});
