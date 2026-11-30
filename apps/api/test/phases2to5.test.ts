import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AuthService } from '../src/app/auth.service.ts';
import { CoupleService } from '../src/app/couple.service.ts';
import { IdentityService } from '../src/app/identity.service.ts';
import { MessagingService } from '../src/app/messaging.service.ts';
import { PrivacyService } from '../src/app/privacy.service.ts';
import { AccountService } from '../src/app/account.service.ts';
import { MemoryRepo, MemoryData, fakeHasher, CapturingSender, TestClock, SeqIds } from '../src/app/memory.ts';
import { MemoryStore } from '../src/core/rate-limit.ts';
import { AppError } from '../src/app/ports.ts';

const SECRET = 's'.repeat(40);
const rejects = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: unknown) => e instanceof AppError && e.code === code);

async function world() {
  const repo = new MemoryRepo(), data = new MemoryData(repo), clock = new TestClock(new Date('2026-12-01T10:00:00Z')), ids = new SeqIds(), sender = new CapturingSender();
  const identity = new IdentityService({ repo, clock, secret: SECRET, deleteImage: async () => {} });
  const isVerified = (id: string) => identity.isVerified(id);
  const auth = new AuthService({ repo, hasher: fakeHasher, sender, clock, ids, limits: new MemoryStore(), codeSecret: SECRET });
  const couple = new CoupleService({ repo, clock, ids, appOrigin: 'https://app.guiggol.com', isVerified });
  const published: { coupleId: string; type: string }[] = [];
  const msg = new MessagingService({ repo, data, clock, ids, isVerified, publish: (c, e) => published.push({ coupleId: c, type: e.type }) });
  const priv = new PrivacyService({ repo, data, clock, ids, isVerified });
  const acct = new AccountService({ repo, data, clock });
  const signup = async (email: string, name: string) => {
    await auth.startSignup({ identifier: email, country: 'FR', displayName: name, birthDate: '1990-01-01', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, ip: email });
    return (await auth.verifySignup({ identifier: email, country: 'FR', code: sender.last().code, device: 'x' })).userId;
  };
  const awa = await signup('awa@ex.com', 'Awa'), moussa = await signup('moussa@ex.com', 'Moussa'), tiers = await signup('tiers@ex.com', 'Tiers'), autre = await signup('autre@ex.com', 'Autre');
  await couple.createCouple(awa, '2022-01-01');
  const { link } = await couple.invite(awa); await couple.accept(moussa, link.split('#')[1]!);
  await couple.createCouple(tiers, null); const l2 = await couple.invite(tiers); await couple.accept(autre, l2.link.split('#')[1]!);
  return { repo, data, clock, msg, priv, acct, identity, published, awa, moussa, tiers, autre };
}

test('message : envoi, renvoi après coupure sans doublon, ordre stable, temps réel notifié', async () => {
  const w = await world(); const id = randomUUID();
  const a = await w.msg.send(w.awa, id, 'Je pense à toi');
  const again = await w.msg.send(w.awa, id, 'Je pense à toi');
  assert.equal(again.duplicate, true); assert.equal(again.message.id, a.message.id);
  await w.msg.send(w.moussa, randomUUID(), 'Moi aussi');
  const h = await w.msg.history(w.awa, null);
  assert.deepEqual(h.messages.map(m => m.body), ['Je pense à toi', 'Moi aussi']);
  assert.equal(w.published.filter(p => p.type === 'message.created').length, 2);
});

test('message : 50 reprises du même envoi = un seul message (T-006)', async () => {
  const w = await world(); const id = randomUUID();
  for (let i = 0; i < 50; i++) await w.msg.send(w.awa, id, 'Bonjour');
  assert.equal((await w.msg.history(w.moussa, null)).messages.length, 1);
});

test('message : refus si vide, trop long, identifiant client invalide, ou sans couple', async () => {
  const w = await world();
  await rejects(w.msg.send(w.awa, randomUUID(), '   '), 'invalid_body');
  await rejects(w.msg.send(w.awa, randomUUID(), 'x'.repeat(10_001)), 'invalid_body');
  await rejects(w.msg.send(w.awa, 'pas-un-uuid', 'Salut'), 'invalid_client_id');
  await w.acct.leaveCouple(w.moussa);
  await rejects(w.msg.send(w.moussa, randomUUID(), 'Salut'), 'no_couple');
});

test('un tiers ne lit pas la conversation d’un autre couple', async () => {
  const w = await world();
  const m = await w.msg.send(w.awa, randomUUID(), 'Privé');
  const h = await w.msg.history(w.tiers, null);
  assert.equal(h.messages.length, 0);
  await rejects(w.msg.markRead(w.tiers, m.message.id), 'not_found');
});

test('accusés : envoyé → livré → lu ; « lu » désactivé = rien n’est montré', async () => {
  const w = await world();
  const { message } = await w.msg.send(w.awa, randomUUID(), 'Coucou');
  assert.equal(await w.msg.statusFor(w.awa, message), 'sent');
  await w.msg.markDelivered(w.moussa, message.id);
  assert.equal(await w.msg.statusFor(w.awa, message), 'delivered');
  await w.data.setPrefs(w.moussa, { readReceipts: false });
  assert.deepEqual(await w.msg.markRead(w.moussa, message.id), { shown: false });
  assert.equal(await w.msg.statusFor(w.awa, message), 'delivered');
  await w.data.setPrefs(w.moussa, { readReceipts: true });
  await w.msg.markRead(w.moussa, message.id);
  assert.equal(await w.msg.statusFor(w.awa, message), 'read');
  await rejects(w.msg.markRead(w.awa, message.id), 'own_message');
});

test('pagination par curseur : 120 messages, pages de 50, aucun manque ni doublon', async () => {
  const w = await world();
  for (let i = 0; i < 120; i++) await w.msg.send(i % 2 ? w.awa : w.moussa, randomUUID(), `m${i}`);
  const seen: string[] = []; let before: number | null = null;
  do { const p = await w.msg.history(w.awa, before); seen.unshift(...p.messages.map(m => m.body)); before = p.nextBefore; } while (before !== null);
  assert.equal(seen.length, 120); assert.equal(new Set(seen).size, 120); assert.equal(seen[0], 'm0'); assert.equal(seen[119], 'm119');
});

test('synchronisation : rattrapage après coupure par curseur, chacun ne voit que ses événements', async () => {
  const w = await world();
  const start = (await w.msg.sync(w.moussa, 0)).cursor;
  const { message } = await w.msg.send(w.awa, randomUUID(), 'Pendant ta coupure');
  await w.msg.markDelivered(w.moussa, message.id);
  const s = await w.msg.sync(w.moussa, start);
  assert.deepEqual(s.events.map(e => e.type), ['message.created']);
  const sa = await w.msg.sync(w.awa, start);
  assert.deepEqual(sa.events.map(e => e.type), ['message.created', 'message.delivered']);
  assert.equal((await w.msg.sync(w.tiers, 0)).events.length, 0);
});

test('souvenir : personnel par défaut ; partage puis révocation ; le partenaire ne peut ni partager ni supprimer', async () => {
  const w = await world();
  const { id, visibility } = await w.priv.create(w.awa, 'memory', 'Notre premier voyage');
  assert.equal(visibility, 'personal');
  await rejects(w.priv.read(w.moussa, id), 'not_found');
  await w.priv.share(w.awa, id);
  assert.equal((await w.priv.read(w.moussa, id)).visibility, 'couple');
  await rejects(w.priv.share(w.moussa, id), 'not_owner');
  await rejects(w.priv.remove(w.moussa, id), 'forbidden');
  await rejects(w.priv.read(w.tiers, id), 'not_found');
  await w.priv.revoke(w.awa, id);
  await rejects(w.priv.read(w.moussa, id), 'not_found');
});

test('« Voir comme mon partenaire » : seulement les contenus partagés', async () => {
  const w = await world();
  const a = await w.priv.create(w.awa, 'memory', 'Partagé'), b = await w.priv.create(w.awa, 'memory', 'Privé');
  await w.priv.share(w.awa, a.id);
  assert.deepEqual(await w.priv.visibleTo(w.moussa, w.awa), [a.id]);
  assert.deepEqual((await w.priv.visibleTo(w.awa, w.awa)).sort(), [a.id, b.id].sort());
});

test('« Sauvegardé » seulement après vérification serveur (taille et empreinte)', async () => {
  const w = await world();
  const { id } = await w.priv.create(w.awa, 'media', 'photo.jpg');
  assert.equal((await w.priv.read(w.awa, id)).saved, false);
  await rejects(w.priv.confirmSaved(w.awa, id, { exists: true, sizeMatches: true, sha256Matches: false }), 'integrity_check_failed');
  assert.equal((await w.priv.read(w.awa, id)).saved, false);
  await w.priv.confirmSaved(w.awa, id, { exists: true, sizeMatches: true, sha256Matches: true });
  assert.equal((await w.priv.read(w.awa, id)).saved, true);
});

test('conflit : modification sur une version périmée refusée, jamais écrasée en silence', async () => {
  const w = await world();
  const { id } = await w.priv.create(w.awa, 'memory', 'Titre');
  await w.priv.rename(w.awa, id, 'Titre A', 1);
  await rejects(w.priv.rename(w.awa, id, 'Titre B', 1), 'conflict');
  assert.equal((await w.priv.read(w.awa, id)).title, 'Titre A');
});

test('quitter l’espace couple (D-024) : chacun garde le sien, partages révoqués, plus de messages', async () => {
  const w = await world();
  const { id } = await w.priv.create(w.awa, 'memory', 'À nous'); await w.priv.share(w.awa, id);
  const m = await w.priv.create(w.moussa, 'memory', 'De Moussa');
  await w.acct.leaveCouple(w.awa);
  await rejects(w.priv.read(w.moussa, id), 'not_found');
  assert.equal((await w.priv.read(w.awa, id)).title, 'À nous');
  assert.equal((await w.priv.read(w.moussa, m.id)).title, 'De Moussa');
  await rejects(w.msg.send(w.awa, randomUUID(), 'Salut'), 'no_couple');
});

test('suppression du compte (D-023) : confirmation par mot, messages effacés aussi chez le partenaire, session coupée', async () => {
  const w = await world();
  await w.msg.send(w.awa, randomUUID(), 'Message d’Awa'); await w.msg.send(w.moussa, randomUUID(), 'Message de Moussa');
  await rejects(w.acct.deleteAccount(w.awa, 'oui', 'SUPPRIMER'), 'confirmation_mismatch');
  await w.acct.deleteAccount(w.awa, 'supprimer', 'SUPPRIMER');
  assert.equal(await w.repo.getUser(w.awa), null);
  assert.ok(w.data.messages.filter(m => m.senderId === w.awa).every(m => m.deletedAt && m.body === ''));
  assert.ok(w.repo.sessions.filter(s => s.userId === w.awa).every(s => s.revokedAt));
  assert.equal(w.data.messages.find(m => m.senderId === w.moussa)!.body, 'Message de Moussa');
});

test('export : profil, ses souvenirs et ses messages seulement, au format documenté', async () => {
  const w = await world();
  await w.priv.create(w.awa, 'memory', 'Souvenir d’Awa'); await w.priv.create(w.moussa, 'memory', 'Souvenir de Moussa');
  await w.msg.send(w.awa, randomUUID(), 'De moi'); await w.msg.send(w.moussa, randomUUID(), 'De lui');
  const e = await w.acct.export(w.awa);
  assert.equal(e.format, 'guiggol-export-v1'); assert.equal(e.profile.name, 'Awa');
  assert.deepEqual(e.resources.map(r => r.title), ['Souvenir d’Awa']);
  assert.deepEqual(e.messages.map(m => m.body), ['De moi']);
});

test('après 10 jours sans certification : écrire, créer un souvenir ou partager est refusé ; lire reste possible', async () => {
  const w = await world();
  const { id } = await w.priv.create(w.awa, 'memory', 'Avant');
  w.clock.advance(10 * 24 * 3600_000 + 1000);
  await rejects(w.msg.send(w.awa, randomUUID(), 'Après'), 'certification_required');
  await rejects(w.priv.create(w.awa, 'memory', 'Après'), 'certification_required');
  await rejects(w.priv.share(w.awa, id), 'certification_required');
  assert.equal((await w.priv.read(w.awa, id)).title, 'Avant');
  assert.equal((await w.msg.history(w.awa, null)).messages.length, 0);
});
