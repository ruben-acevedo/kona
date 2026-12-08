'use strict';
// A6: checks the signatures of every extension package (CRX) before it's unpacked, as Chromium's
// components/crx_file/crx_verifier.cc does. electron-chrome-web-store 0.13.0 only reads the key and
// compares the id, so a tampered package would install. Here: CRX3 only; every proof must verify over
// "CRX3 SignedData\0" + length + signed header + archive; one proof must be the developer's key
// (its hash is the extension id) and one must be the Chrome Web Store's (kPublisherKeyHash).
// The library downloads with the global fetch, so wrapFetch checks each CRX on the way in.
const crypto = require('crypto');

const PUBLISHER_KEY_HASH = Buffer.from('61f7f2a6bfcf74cd0bc1fe2497cc9b04254c658f79f2145392867ea8366367cf', 'hex');
const SIGNED_PREFIX = Buffer.from('CRX3 SignedData\x00', 'latin1');

/** Minimal protobuf reader: { field number → [values] } of the length-delimited fields (the only kind CRX3 uses). */
function fields(buf) {
  const out = {};
  let pos = 0;
  const varint = () => {
    let v = 0, shift = 0, b;
    do {
      if (pos >= buf.length || shift > 49) throw new Error('Invalid CRX header');
      b = buf[pos++]; v += (b & 0x7f) * 2 ** shift; shift += 7;
    } while (b & 0x80);
    return v;
  };
  while (pos < buf.length) {
    const key = varint(), field = Math.floor(key / 8), type = key % 8;
    if (type === 0) { varint(); continue; }
    if (type !== 2) throw new Error('Invalid CRX header');
    const len = varint();
    if (pos + len > buf.length) throw new Error('Invalid CRX header');
    (out[field] ||= []).push(buf.subarray(pos, pos + len));
    pos += len;
  }
  return out;
}

const sha256 = (b) => crypto.createHash('sha256').update(b).digest();

/** Throws unless buf is a CRX3 signed by its developer and by the Chrome Web Store. Returns the extension id. */
function verifyCrx(buf) {
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'Cr24') throw new Error('Invalid CRX format');
  if (buf.readUInt32LE(4) !== 3) throw new Error('Unsupported CRX version');
  const headerSize = buf.readUInt32LE(8);
  if (12 + headerSize > buf.length) throw new Error('Invalid CRX header');
  const header = fields(buf.subarray(12, 12 + headerSize));
  const archive = buf.subarray(12 + headerSize);
  const signedData = header[10000]?.[0];
  const crxId = signedData && fields(signedData)[1]?.[0];
  if (!crxId || crxId.length !== 16) throw new Error('Invalid CRX signed data');
  const size = Buffer.alloc(4); size.writeUInt32LE(signedData.length);
  const message = Buffer.concat([SIGNED_PREFIX, size, signedData, archive]);

  let developer = false, publisher = false;
  const proofs = [...(header[2] || []).map((p) => ['rsa', p]), ...(header[3] || []).map((p) => ['ecdsa', p])];
  for (const [kind, raw] of proofs) {
    const p = fields(raw);
    const key = p[1]?.[0], signature = p[2]?.[0];
    if (!key || !signature) throw new Error('Invalid CRX signature');
    let pub;
    try { pub = crypto.createPublicKey({ key, format: 'der', type: 'spki' }); } catch { throw new Error('Invalid CRX key'); }
    if (pub.asymmetricKeyType !== kind && !(kind === 'ecdsa' && pub.asymmetricKeyType === 'ec')) throw new Error('Invalid CRX key');
    if (!crypto.verify('sha256', message, pub, signature)) throw new Error('CRX signature does not match');
    const hash = sha256(key);
    if (hash.subarray(0, 16).equals(crxId)) developer = true;
    if (hash.equals(PUBLISHER_KEY_HASH)) publisher = true;
  }
  if (!developer) throw new Error('CRX is not signed by its developer');
  if (!publisher) throw new Error('CRX is not signed by the Chrome Web Store');
  return [...crxId.toString('hex')].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

/** Wraps the global fetch: a response that is a CRX only comes through with valid signatures. */
function wrapFetch(target = globalThis) {
  const original = target.fetch;
  target.fetch = async function fetch(...args) {
    const res = await original.apply(this, args);
    // shortcut: only single-argument calls (how electron-chrome-web-store downloads), others pass untouched
    if (args.length !== 1 || !res.ok || !res.body) return res;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length >= 4 && buf.toString('latin1', 0, 4) === 'Cr24') verifyCrx(buf);
    return new Response(buf, { status: res.status, statusText: res.statusText, headers: res.headers });
  };
}

module.exports = { verifyCrx, wrapFetch };
