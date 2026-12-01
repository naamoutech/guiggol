// Stockage privé (B-16, T-003) et contrôle des photos (position GPS, vrai type).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { presignV4, LocalStore, S3Store } from '../src/infra/storage.ts';
import { sniffPhoto, hasLocationMetadata } from '../src/core/image.ts';

test('SigV4 : exemple officiel AWS (URL pré-signée GET)', () => {
  const url = presignV4({
    method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/test.txt', region: 'us-east-1',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    date: new Date('2013-05-24T00:00:00Z'), expires: 86400,
  });
  assert.match(url, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});

test('R2 : URL en style chemin, bucket privé, durée courte', async () => {
  const s = new S3Store({ endpoint: 'https://acc.r2.cloudflarestorage.com', bucket: 'guiggol-media-private', accessKeyId: 'k', secretAccessKey: 's', now: () => new Date('2026-12-01T00:00:00Z') });
  const put = await s.presignPut('m/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'image/jpeg', 900);
  assert.match(put.url, /^https:\/\/acc\.r2\.cloudflarestorage\.com\/guiggol-media-private\/m\//);
  assert.match(put.url, /X-Amz-Expires=900/);
  assert.match(put.url, /X-Amz-Credential=k%2F20261201%2Fauto%2Fs3%2Faws4_request/);
});

test('stockage local : signature exigée, expirée refusée, type imposé, aucune lecture publique', async () => {
  let now = new Date('2026-12-01T00:00:00Z');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gstore-'));
  const store = new LocalStore({ dir, secret: 'x'.repeat(40), now: () => now });
  const srv = http.createServer((q, s) => void store.handle(q, s).then(ok => { if (!ok) { s.statusCode = 404; s.end(); } }));
  await new Promise<void>(ok => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const key = 'm/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  try {
    const put = await store.presignPut(key, 'image/jpeg', 60);
    assert.equal((await fetch(base + put.url, { method: 'PUT', headers: { 'content-type': 'image/png' }, body: 'x' })).status, 403, 'type différent du type signé');
    assert.equal((await fetch(base + put.url, { method: 'PUT', headers: put.headers, body: 'photo' })).status, 200);
    assert.equal((await fetch(`${base}/api/store/${key}`)).status, 403, 'sans signature : refusé');
    const get = await store.presignGet(key, 60);
    assert.equal((await fetch(base + get.replace('m=GET', 'm=PUT'))).status, 403, 'méthode modifiée');
    assert.equal(await (await fetch(base + get)).text(), 'photo');
    now = new Date(now.getTime() + 61_000);
    assert.equal((await fetch(base + get)).status, 403, 'lien expiré');
    assert.deepEqual(await store.head(key), { size: 5 });
    await store.delete(key);
    assert.equal(await store.head(key), null);
  } finally { srv.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

/** JPEG minimal avec un bloc EXIF ; `gps` ajoute la balise 0x8825 (pointeur GPS) dans l'IFD0. */
function jpeg(gps: boolean, order: 'II' | 'MM' = 'II') {
  const le = order === 'II';
  const entries = gps ? [[0x010f, 2, 1, 0], [0x8825, 4, 1, 26]] : [[0x010f, 2, 1, 0]];
  const tiff = Buffer.alloc(8 + 2 + entries.length * 12 + 4);
  tiff.write(order, 0, 'latin1');
  le ? tiff.writeUInt16LE(42, 2) : tiff.writeUInt16BE(42, 2);
  le ? tiff.writeUInt32LE(8, 4) : tiff.writeUInt32BE(8, 4);
  le ? tiff.writeUInt16LE(entries.length, 8) : tiff.writeUInt16BE(entries.length, 8);
  entries.forEach(([tag, type, count, val], i) => {
    const o = 10 + i * 12;
    if (le) { tiff.writeUInt16LE(tag!, o); tiff.writeUInt16LE(type!, o + 2); tiff.writeUInt32LE(count!, o + 4); tiff.writeUInt32LE(val!, o + 8); }
    else { tiff.writeUInt16BE(tag!, o); tiff.writeUInt16BE(type!, o + 2); tiff.writeUInt32BE(count!, o + 4); tiff.writeUInt32BE(val!, o + 8); }
  });
  const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const len = Buffer.alloc(2); len.writeUInt16BE(app1.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), len, app1, Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0xd9])]);
}

test('photo : position GPS détectée (JPEG, deux ordres d’octets), photo propre acceptée', () => {
  assert.equal(sniffPhoto(jpeg(true)), 'image/jpeg');
  assert.equal(hasLocationMetadata(jpeg(true), 'image/jpeg'), true);
  assert.equal(hasLocationMetadata(jpeg(true, 'MM'), 'image/jpeg'), true);
  assert.equal(hasLocationMetadata(jpeg(false), 'image/jpeg'), false);
  const plain = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);
  assert.equal(hasLocationMetadata(plain, 'image/jpeg'), false, 'JPEG réencodé par le navigateur (sans EXIF)');
});

test('photo : le vrai type vient des octets (un faux JPEG est refusé)', () => {
  assert.equal(sniffPhoto(Buffer.from('<svg onload=alert(1)>')), null);
  assert.equal(sniffPhoto(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), 'image/png');
  assert.equal(sniffPhoto(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')])), 'image/webp');
});
