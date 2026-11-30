import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NotificationService, inQuietHours } from '../src/app/notification.service.ts';
import { MemoryRepo, MemoryData } from '../src/app/memory.ts';

const noon = new Date('2026-12-01T12:00:00Z');

test('aperçu discret par défaut : le contenu du message n’apparaît pas', async () => {
  const d = new MemoryData(new MemoryRepo()); const n = new NotificationService(d);
  const r = await n.build('u', 'messages', 'fr', { now: noon, offsetMinutes: 0, quiet: null, preview: 'Mot doux secret' });
  assert.equal(r.send, true); assert.ok(r.send && r.body === 'Nouveau message de votre partenaire');
  await d.setPrefs('u', { previews: true });
  const r2 = await n.build('u', 'messages', 'fr', { now: noon, offsetMinutes: 0, quiet: null, preview: 'Mot doux secret' });
  assert.ok(r2.send && r2.body === 'Mot doux secret');
});

test('catégories désactivées : rien n’est envoyé ; nouveautés coupées par défaut', async () => {
  const d = new MemoryData(new MemoryRepo()); const n = new NotificationService(d);
  assert.deepEqual(await n.build('u', 'news', 'fr', { now: noon, offsetMinutes: 0, quiet: null }), { send: false, reason: 'category_off' });
  await d.setPrefs('u', { messages: false });
  assert.equal((await n.build('u', 'messages', 'en', { now: noon, offsetMinutes: 0, quiet: null })).send, false);
});

test('plages silencieuses (22 h à 7 h, heure locale) : rappels reportés, messages sans son', async () => {
  const d = new MemoryData(new MemoryRepo()); const n = new NotificationService(d);
  const night = new Date('2026-12-01T23:30:00Z');
  assert.equal(inQuietHours(night, 0, { start: 22, end: 7 }), true);
  assert.equal(inQuietHours(night, -120, { start: 22, end: 7 }), false); // 21 h 30 à ce fuseau
  assert.deepEqual(await n.build('u', 'reminders', 'fr', { now: night, offsetMinutes: 0, quiet: { start: 22, end: 7 } }), { send: false, reason: 'quiet_hours' });
  const m = await n.build('u', 'messages', 'zh', { now: night, offsetMinutes: 0, quiet: { start: 22, end: 7 } });
  assert.ok(m.send && m.silent && m.body === '伴侣发来新消息');
});
