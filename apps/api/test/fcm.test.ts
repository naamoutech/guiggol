// Notifications de l'appli native (D-087) : Firebase Cloud Messaging HTTP v1, testé avec un faux Google.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fcmSender, fcmMessage, readServiceAccount } from '../src/infra/fcm.ts';
import { combinedPushSender, type PushSender } from '../src/app/push.service.ts';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const sa = { project_id: 'guiggol-test', client_email: 'push@guiggol-test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), private_key_id: 'kid1' };
const payload = { title: 'Awa', body: 'Coucou', url: '/messages', tag: 'chat', badge: 3 };

test('compte de service : JSON direct ou base64 ; incomplet = désactivé', () => {
  assert.equal(readServiceAccount(JSON.stringify(sa))?.project_id, 'guiggol-test');
  assert.equal(readServiceAccount(Buffer.from(JSON.stringify(sa)).toString('base64'))?.client_email, sa.client_email);
  assert.equal(readServiceAccount(JSON.stringify({ project_id: 'x' })), null);
  assert.equal(readServiceAccount(undefined), null);
  assert.equal(readServiceAccount('pas du json'), null);
});

test('message FCM : page à ouvrir, regroupement, chiffre de l’icône Android et iPhone', () => {
  const m = fcmMessage('tok', { ...payload, sticky: true });
  assert.deepEqual(m.data, { url: '/messages', tag: 'chat' });
  assert.equal(m.android.notification.notification_count, 3);
  assert.equal(m.android.notification.channel_id, 'guiggol_urgent');
  assert.equal(m.apns.payload.aps.badge, 3);
});

test('envoi : jeton d’accès signé RS256 (mis en cache), puis appareil désinstallé oublié', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  let send = 0;
  const http = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url === 'https://oauth2.googleapis.com/token') {
      const assertion = new URLSearchParams(String(init.body)).get('assertion')!;
      const [h, p, s] = assertion.split('.');
      assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s!, 'base64url')));
      const claims = JSON.parse(Buffer.from(p!, 'base64url').toString());
      assert.equal(claims.scope, 'https://www.googleapis.com/auth/firebase.messaging');
      assert.equal(claims.iss, sa.client_email);
      return new Response(JSON.stringify({ access_token: 'at-1', expires_in: 3600 }), { status: 200 });
    }
    assert.equal(url, 'https://fcm.googleapis.com/v1/projects/guiggol-test/messages:send');
    assert.equal((init.headers as Record<string, string>).authorization, 'Bearer at-1');
    send++;
    if (send === 1) return new Response('{}', { status: 200 });
    return new Response(JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }), { status: 404 });
  }) as typeof fetch;
  const s = fcmSender(sa, { http });
  assert.equal(await s.send({ endpoint: 'fcm:jeton-appareil-1', p256dh: '', auth: '' }, payload), 'ok');
  const body = JSON.parse(String(calls[1]!.init.body));
  assert.equal(body.message.token, 'jeton-appareil-1');
  assert.equal(await s.send({ endpoint: 'fcm:jeton-appareil-2', p256dh: '', auth: '' }, payload), 'gone');
  assert.equal(calls.filter(c => c.url.includes('oauth2')).length, 1, 'jeton d’accès réutilisé');
  assert.equal(await s.send({ endpoint: 'https://web.push/x', p256dh: 'a', auth: 'b' }, payload), 'error');
});

test('expéditeur combiné : fcm:… vers Firebase, le reste vers Web Push', async () => {
  const seen: string[] = [];
  const web: PushSender = { publicKey: 'vapid', send: async s => { seen.push('web:' + s.endpoint); return 'ok'; } };
  const fcm: PushSender = { publicKey: null, enabled: true, send: async s => { seen.push('fcm:' + s.endpoint); return 'ok'; } };
  const c = combinedPushSender(web, fcm);
  await c.send({ endpoint: 'fcm:abc', p256dh: '', auth: '' }, payload);
  await c.send({ endpoint: 'https://push.example/1', p256dh: 'a', auth: 'b' }, payload);
  assert.deepEqual(seen, ['fcm:fcm:abc', 'web:https://push.example/1']);
  assert.equal(c.enabled, true);
  assert.equal(combinedPushSender(web, null), web);
  const noWeb = combinedPushSender({ publicKey: null, send: async () => 'ok' }, fcm);
  assert.equal(await noWeb.send({ endpoint: 'https://push.example/1', p256dh: 'a', auth: 'b' }, payload), 'error');
});
