import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AuthService } from '../src/app/auth.service.ts';
import { CoupleService } from '../src/app/couple.service.ts';
import { IdentityService } from '../src/app/identity.service.ts';
import { MessagingService } from '../src/app/messaging.service.ts';
import { AdminService, type AdminSession } from '../src/app/admin.service.ts';
import { ReportService } from '../src/app/report.service.ts';
import { MemoryRepo, MemoryData, MemoryAdmin, fakeHasher, CapturingSender, TestClock, SeqIds } from '../src/app/memory.ts';
import { MemoryStore } from '../src/core/rate-limit.ts';
import { AppError } from '../src/app/ports.ts';

const SECRET = 's'.repeat(40);
const rejects = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: unknown) => e instanceof AppError && e.code === code);

async function world() {
  const repo = new MemoryRepo(), data = new MemoryData(repo), clock = new TestClock(new Date('2026-12-01T10:00:00Z')), ids = new SeqIds(), sender = new CapturingSender();
  const identity = new IdentityService({ repo, clock, secret: SECRET, deleteImage: async () => {} });
  const isVerified = (id: string) => identity.isVerified(id);
  const admin = new MemoryAdmin(repo, isVerified);
  const auth = new AuthService({ repo, hasher: fakeHasher, sender, clock, ids, limits: new MemoryStore(), codeSecret: SECRET });
  const couple = new CoupleService({ repo, clock, ids, appOrigin: 'https://app.guiggol.com', isVerified });
  const msg = new MessagingService({ repo, data, clock, ids, isVerified });
  const svc = new AdminService({ repo, data, admin, clock, isVerified });
  const reports = new ReportService({ repo, data, admin, clock, ids });
  let n = 0;
  const signup = async (email: string, name: string) => {
    await auth.startSignup({ identifier: email, country: 'FR', displayName: name, birthDate: '1990-01-01', password: 'motdepasse-solide', locale: 'fr', acceptedTerms: true, ip: email });
    const r = await auth.verifySignup({ identifier: email, country: 'FR', code: sender.last().code, device: 'x' });
    return r.userId;
  };
  const certify = (id: string, name: string) => identity.decide(id, 'img', { documentType: 'passport', country: 'FR', number: `FR${String(++n).padStart(7, '0')}`, fullName: name, birthDate: '1990-01-01', authentic: true }, 'provider');
  const boss = await signup('tontonreutcod@gmail.com', 'Tonton'), awa = await signup('awa@ex.com', 'Awa'), moussa = await signup('moussa@ex.com', 'Moussa'), modo = await signup('modo@ex.com', 'Modo');
  await certify(boss, 'Tonton Boss'); await certify(modo, 'Modo Rateur');
  admin.roles.push({ userId: boss, role: 'super_admin' }); // amorçage : bootstrap_super_admin en base
  await couple.createCouple(awa, null); const { link } = await couple.invite(awa); await couple.accept(moussa, link.split('#')[1]!);
  const S = (userId: string, twoFactorVerified = true): AdminSession => ({ userId, twoFactorVerified, sessionRevoked: false });
  return { repo, data, admin, auth, msg, svc, reports, certify, boss, awa, moussa, modo, S };
}

test('super admin : chiffres agrégés et fiche de compte, sans aucun contenu', async () => {
  const w = await world();
  await w.msg.send(w.awa, randomUUID(), 'Message très privé');
  const m = await w.svc.metrics(w.S(w.boss));
  assert.deepEqual(m, { users: 4, activeUsers: 4, couples: 1, verified: 2, openReports: 0 });
  const f = await w.svc.accountStatus(w.S(w.boss), w.awa);
  assert.equal(f.inCouple, true); assert.equal(f.verified, false);
  assert.ok(!JSON.stringify(f).includes('privé'));
});

test('lire un contenu privé : refusé même au super admin, et la tentative est journalisée', async () => {
  const w = await world();
  await rejects(w.svc.readPrivateContent(w.S(w.boss), 'msg-1'), 'private_content_forbidden');
  const last = w.admin.log.at(-1)!;
  assert.equal(last.action, 'read_private_content'); assert.equal(last.allowed, false); assert.equal(last.actorId, w.boss);
});

test('double authentification obligatoire ; un utilisateur sans rôle est refusé et journalisé', async () => {
  const w = await world();
  await rejects(w.svc.metrics(w.S(w.boss, false)), 'two_factor_required');
  await rejects(w.svc.metrics(w.S(w.awa)), 'no_role');
  assert.equal(w.admin.log.filter(e => !e.allowed).length, 2);
});

test('rôles : seul le super admin nomme ; personne certifiée exigée ; le dernier super admin reste', async () => {
  const w = await world();
  await rejects(w.svc.grantRole(w.S(w.boss), w.awa, 'moderator'), 'certification_required');
  await w.svc.grantRole(w.S(w.boss), w.modo, 'moderator');
  await rejects(w.svc.grantRole(w.S(w.modo), w.awa, 'moderator'), 'not_permitted');
  await rejects(w.svc.metrics(w.S(w.modo)), 'not_permitted');
  await rejects(w.svc.revokeRole(w.S(w.boss), w.boss, 'super_admin'), 'last_super_admin');
});

test('suspension : sessions coupées, connexion refusée ; restauration ; pas sur soi ni sur un super admin', async () => {
  const w = await world();
  const login = () => w.auth.login({ identifier: 'awa@ex.com', country: 'FR', password: 'motdepasse-solide', device: 'x', ip: '1' });
  const { token } = await login();
  await w.svc.grantRole(w.S(w.boss), w.modo, 'moderator');
  await w.svc.suspend(w.S(w.modo), w.awa, 'Signalements répétés');
  await rejects(w.auth.authenticate(token), 'unauthenticated');
  await rejects(login(), 'account_suspended');
  await rejects(w.svc.suspend(w.S(w.modo), w.boss, 'x'), 'cannot_suspend_super_admin');
  await rejects(w.svc.suspend(w.S(w.boss), w.boss, 'x'), 'cannot_suspend_self');
  await rejects(w.svc.restore(w.S(w.modo), w.awa), 'not_permitted');
  await w.svc.restore(w.S(w.boss), w.awa);
  assert.ok((await login()).token);
});

test('signalement : seul celui qui voit le message signale ; extrait limité ; pas de doublon ; danger = aide', async () => {
  const w = await world();
  const { message } = await w.msg.send(w.moussa, randomUUID(), 'x'.repeat(800));
  await rejects(w.reports.report(w.modo, message.id, 'insult'), 'not_found');
  await rejects(w.reports.report(w.moussa, message.id, 'insult'), 'own_message');
  const r = await w.reports.report(w.awa, message.id, 'danger');
  assert.deepEqual(r, { duplicate: false, help: true });
  assert.equal((await w.reports.report(w.awa, message.id, 'danger')).duplicate, true);
  assert.equal(w.admin.reps[0]!.excerpt.length, 500);
});

test('modération : 1 signalement confirmé = rappel, 2 = exclusion du Cercle ; pas de juge et partie', async () => {
  const w = await world();
  await w.svc.grantRole(w.S(w.boss), w.modo, 'moderator');
  const m1 = await w.msg.send(w.moussa, randomUUID(), 'un'), m2 = await w.msg.send(w.moussa, randomUUID(), 'deux');
  await w.reports.report(w.awa, m1.message.id, 'seduction'); await w.reports.report(w.awa, m2.message.id, 'seduction');
  const [r1, r2] = await w.svc.reports(w.S(w.modo));
  assert.deepEqual(await w.svc.decideReport(w.S(w.modo), r1!.id, 'upheld'), { sanction: 'reminder' });
  assert.deepEqual(await w.svc.decideReport(w.S(w.modo), r2!.id, 'upheld'), { sanction: 'banned' });
  assert.equal((await w.svc.accountStatus(w.S(w.boss), w.moussa)).cercleBanned, true);
  await rejects(w.svc.decideReport(w.S(w.modo), r1!.id, 'dismissed'), 'not_found');
});
