// Parcours d'identité (B-07, B-08, B-10) : inscription par e-mail ou téléphone, code, session.
import { avatarFitsGender } from '../../../../packages/shared/src/identity.ts';
import type { Repo, PasswordHasher, CodeSender, Clock, Ids, Locale, Channel, NoticeKind } from './ports.ts';
import { AppError } from './ports.ts';
import { issueCode, codeMatches, type CodePurpose } from '../core/otp.ts';
import { createSession, checkSession } from '../core/session.ts';
import { sha256 } from '../core/crypto.ts';
import { toE164, type PilotCountry } from '../core/phone.ts';
import { hit, RULES, type CounterStore } from '../core/rate-limit.ts';
import { checkCode, canResend, CODE_TTL_MS, messageBudgetAllows, OTP_MESSAGE_MONTHLY_CAP_MICROS } from '../../../../packages/shared/src/verification-code.ts';
import { isAdult, parseIsoDate } from '../../../../packages/shared/src/age.ts';

export interface AuthDeps {
  repo: Repo; hasher: PasswordHasher; sender: CodeSender; clock: Clock; ids: Ids; limits: CounterStore; codeSecret: string;
  /** Codes et avis par WhatsApp (D-040). Désactivé : seul l'e-mail est accepté. Par défaut activé (tests). */
  whatsappEnabled?: boolean;
}

const DUMMY_HASH = '$argon2id$v=19$m=19456,t=2,p=1$ZHVtbXlzYWx0$ZHVtbXloYXNoZHVtbXloYXNo';
const month = (d: Date) => d.toISOString().slice(0, 7);
const WHATSAPP_COST_ESTIMATE_MICROS = 30_000; // estimation prudente avant envoi (0,03 USD), corrigée par le coût réel

export function normalizeIdentifier(raw: string, country: PilotCountry): { kind: 'email' | 'phone'; value: string } {
  const v = raw.trim();
  if (v.includes('@')) {
    const e = v.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) || e.length > 254) throw new AppError('invalid_email');
    return { kind: 'email', value: e };
  }
  const p = toE164(v, country);
  if (!p) throw new AppError('invalid_phone');
  return { kind: 'phone', value: p };
}

/** « t***@gmail.com », « +224 ••• •• 45 67 » : assez pour reconnaître, jamais la valeur entière. */
export function maskChannel(value: string): string {
  if (value.includes('@')) { const [u, dom] = value.split('@'); return `${u!.slice(0, 1)}***@${dom}`; }
  return `${value.slice(0, 4)} ••• ${value.slice(-4)}`;
}

export class AuthService {
  constructor(private d: AuthDeps) {}

  get whatsappEnabled() { return this.d.whatsappEnabled !== false; }

  /** Canal pour une action qui envoie un code : un numéro est refusé tant que WhatsApp est désactivé. */
  private codeChannel(raw: string, country: PilotCountry) {
    const ch = normalizeIdentifier(raw, country);
    if (ch.kind === 'phone' && !this.whatsappEnabled) throw new AppError('whatsapp_disabled');
    return ch;
  }

  /** Étape 1 : crée un compte en attente et envoie un code. Réponse identique si le canal existe déjà (pas d'énumération). */
  async startSignup(input: { identifier: string; country: PilotCountry; displayName: string; birthDate: string; password: string; locale: Locale; acceptedTerms: boolean; ip: string; avatar?: string | undefined; gender?: 'male' | 'female' | undefined }) {
    if (!avatarFitsGender(input.avatar, input.gender)) throw new AppError('invalid_avatar');
    const { repo, clock, ids } = this.d; const now = clock.now();
    if (!input.acceptedTerms) throw new AppError('terms_required');
    const name = input.displayName.trim();
    if (name.length < 1 || name.length > 60) throw new AppError('invalid_name');
    if (!parseIsoDate(input.birthDate)) throw new AppError('invalid_birth_date');
    if (!isAdult(input.birthDate, now.toISOString().slice(0, 10))) throw new AppError('must_be_adult', 403);
    if (input.password.length < 8 || input.password.length > 200) throw new AppError('weak_password');
    const ch = this.codeChannel(input.identifier, input.country);
    const existing = await repo.findChannel(ch.value);
    if (existing?.verifiedAt) return { status: 'code_sent' as const }; // même réponse : on ne révèle pas qu'un compte existe
    const userId = existing?.userId ?? ids.next();
    if (!existing) {
      await repo.insertUser({ id: userId, displayName: name, birthDate: input.birthDate, country: input.country, locale: input.locale, createdAt: now, status: 'pending', gender: input.gender ?? null, avatar: input.avatar ?? null });
      await repo.upsertChannel({ userId, kind: ch.kind, value: ch.value, verifiedAt: null });
      await repo.setPassword(userId, await this.d.hasher.hash(input.password));
    }
    await this.sendCode(ch.kind, ch.value, 'signup', input.locale, input.ip);
    return { status: 'code_sent' as const };
  }

  async sendCode(kind: 'email' | 'phone', value: string, purpose: CodePurpose, locale: Locale, ip: string, userId?: string) {
    const { repo, clock, ids, sender, limits } = this.d; const now = clock.now();
    for (const [rule, subject] of [[RULES.codePerDestination, value], [RULES.codePerIp, ip]] as const) {
      const r = await hit(limits, rule, subject, now.getTime());
      if (!r.allowed) throw new AppError('rate_limited', 429);
    }
    const prev = await repo.activeCode(value, purpose, userId);
    if (prev && !canResend(prev.createdAt, now)) throw new AppError('resend_too_soon', 429);
    if (prev) await repo.updateCode(prev.id, { consumedAt: now }); // un seul code actif
    const delivery = kind === 'email' ? 'email' : 'whatsapp';
    if (delivery === 'whatsapp' && !this.whatsappEnabled) throw new AppError('whatsapp_disabled');
    if (delivery === 'whatsapp') {
      const spent = await repo.otpSpend(month(now));
      if (!messageBudgetAllows(spent, WHATSAPP_COST_ESTIMATE_MICROS, OTP_MESSAGE_MONTHLY_CAP_MICROS)) throw new AppError('whatsapp_budget_reached', 503);
    }
    const { code, codeHash } = issueCode(this.d.codeSecret, value, purpose);
    await repo.insertCode({ id: ids.next(), channelValue: value, userId, purpose, codeHash, createdAt: now, expiresAt: new Date(now.getTime() + CODE_TTL_MS), attempts: 0, consumedAt: null });
    const { costMicros } = await sender.send(delivery, value, code, locale);
    if (delivery === 'whatsapp') await repo.addOtpSpend(month(now), costMicros);
  }

  /** Étape 2 : vérifie le code ; active le compte et ouvre une session. */
  async verifySignup(input: { identifier: string; country: PilotCountry; code: string; device: string }) {
    const { repo, clock } = this.d; const now = clock.now();
    const ch = normalizeIdentifier(input.identifier, input.country);
    const row = await repo.activeCode(ch.value, 'signup');
    if (!row) throw new AppError('no_active_code');
    const matches = codeMatches(this.d.codeSecret, ch.value, 'signup', input.code, row.codeHash);
    const state = checkCode({ createdAt: row.createdAt, expiresAt: row.expiresAt, attempts: row.attempts, consumedAt: row.consumedAt }, matches, now);
    if (state === 'wrong_code') { await repo.updateCode(row.id, { attempts: row.attempts + 1 }); throw new AppError('wrong_code'); }
    if (state !== 'valid') throw new AppError(state);
    await repo.updateCode(row.id, { consumedAt: now });
    const channel = await repo.findChannel(ch.value);
    if (!channel) throw new AppError('no_active_code');
    await repo.upsertChannel({ ...channel, verifiedAt: now });
    await repo.updateUser(channel.userId, { status: 'active' });
    await repo.audit({ actorId: channel.userId, action: 'account.created', meta: { channel: channel.kind } });
    return this.openSession(channel.userId, input.device);
  }

  async login(input: { identifier: string; country: PilotCountry; password: string; device: string; ip: string }) {
    const { repo, clock, limits, hasher } = this.d; const now = clock.now();
    const ch = normalizeIdentifier(input.identifier, input.country);
    for (const [rule, subject] of [[RULES.loginPerAccount, ch.value], [RULES.loginPerIp, input.ip]] as const) {
      if (!(await hit(limits, rule, subject, now.getTime())).allowed) throw new AppError('rate_limited', 429);
    }
    const channel = await repo.findChannel(ch.value);
    const stored = channel?.verifiedAt ? await repo.getPassword(channel.userId) : null;
    // Toujours un calcul de hachage, même sans compte : le temps de réponse ne révèle rien.
    const ok = stored ? await hasher.verify(stored, input.password) : (await hasher.verify(DUMMY_HASH, input.password), false);
    if (!ok || !channel) {
      if (channel?.verifiedAt) await repo.audit({ actorId: channel.userId, action: 'session.login_failed' });
      throw new AppError('invalid_credentials', 401); // même message que le compte existe ou non
    }
    if ((await repo.getUser(channel.userId))?.status === 'suspended') throw new AppError('account_suspended', 403); // dit seulement au vrai titulaire
    await repo.audit({ actorId: channel.userId, action: 'session.login', meta: { method: 'password' } });
    return this.openSession(channel.userId, input.device);
  }

  // ---------- B-11 : récupération du compte et changement de canal ----------

  /** Mot de passe oublié, étape 1. Même réponse que le compte existe ou non (pas d'énumération). */
  async startRecovery(input: { identifier: string; country: PilotCountry; locale: Locale; ip: string }) {
    const ch = this.codeChannel(input.identifier, input.country);
    const channel = await this.d.repo.findChannel(ch.value);
    if (channel?.verifiedAt) {
      const user = await this.d.repo.getUser(channel.userId);
      if (user && user.status !== 'suspended') await this.sendCode(ch.kind, ch.value, 'recovery', user.locale, input.ip, channel.userId);
    }
    return { status: 'code_sent' as const };
  }

  /** Étape 2 : code + nouveau mot de passe. Toutes les sessions sont fermées, les canaux vérifiés sont avertis. */
  async finishRecovery(input: { identifier: string; country: PilotCountry; code: string; password: string; device: string }) {
    const { repo, clock } = this.d; const now = clock.now();
    if (input.password.length < 8 || input.password.length > 200) throw new AppError('weak_password');
    const ch = normalizeIdentifier(input.identifier, input.country);
    const channel = await repo.findChannel(ch.value);
    if (!channel?.verifiedAt) throw new AppError('no_active_code');
    await this.consumeCode(ch.value, 'recovery', input.code, channel.userId);
    await repo.setPassword(channel.userId, await this.d.hasher.hash(input.password));
    for (const s of await repo.sessionsOf(channel.userId)) if (!s.revokedAt) await repo.revokeSession(s.id, now);
    await repo.audit({ actorId: channel.userId, action: 'account.password_reset' });
    await this.notifyVerified(channel.userId, 'password_changed');
    return this.openSession(channel.userId, input.device);
  }

  /** Changement (ou ajout) d'e-mail ou de numéro, étape 1 : code envoyé au NOUVEAU canal. */
  async startChannelChange(input: { userId: string; identifier: string; country: PilotCountry; ip: string }) {
    const { repo } = this.d;
    const ch = this.codeChannel(input.identifier, input.country);
    const user = await repo.getUser(input.userId);
    if (!user) throw new AppError('unauthenticated', 401);
    const owner = await repo.findChannel(ch.value);
    if (owner?.verifiedAt) {
      if (owner.userId === input.userId) throw new AppError('same_channel');
      return { status: 'code_sent' as const }; // déjà pris : on ne le révèle pas ici, le code ne partira pas
    }
    await repo.setPendingChannel(input.userId, ch.kind, ch.value);
    await this.sendCode(ch.kind, ch.value, 'channel_change', user.locale, input.ip, input.userId);
    return { status: 'code_sent' as const };
  }

  /** Étape 2 : le nouveau canal remplace l'ancien ; l'ancien canal reçoit un avis. */
  async confirmChannelChange(input: { userId: string; identifier: string; country: PilotCountry; code: string }) {
    const ch = normalizeIdentifier(input.identifier, input.country);
    const before = (await this.d.repo.channelsOf(input.userId)).filter(c => c.verifiedAt);
    await this.consumeCode(ch.value, 'channel_change', input.code, input.userId);
    const old = await this.d.repo.promoteChannel(input.userId, ch.value, this.d.clock.now());
    await this.d.repo.audit({ actorId: input.userId, action: 'account.channel_changed', meta: { kind: ch.kind, replaced: old !== null } });
    // Avis à tous les canaux vérifiés AVANT le changement (dont l'ancien) : le vrai titulaire est prévenu.
    await this.notifyChannels(input.userId, before, 'channel_changed');
    return { kind: ch.kind, replaced: old !== null };
  }

  /** Canaux du compte, masqués (jamais la valeur complète dans une réponse de liste). */
  async channels(userId: string) {
    return (await this.d.repo.channelsOf(userId)).filter(c => c.verifiedAt).map(c => ({ kind: c.kind, masked: maskChannel(c.value) }));
  }

  private async consumeCode(value: string, purpose: CodePurpose, input: string, userId: string) {
    const { repo, clock } = this.d; const now = clock.now();
    const row = await repo.activeCode(value, purpose, userId);
    if (!row) throw new AppError('no_active_code');
    const matches = codeMatches(this.d.codeSecret, value, purpose, input, row.codeHash);
    const state = checkCode({ createdAt: row.createdAt, expiresAt: row.expiresAt, attempts: row.attempts, consumedAt: row.consumedAt }, matches, now);
    if (state === 'wrong_code') { await repo.updateCode(row.id, { attempts: row.attempts + 1 }); throw new AppError('wrong_code'); }
    if (state !== 'valid') throw new AppError(state);
    await repo.updateCode(row.id, { consumedAt: now });
  }

  private async notifyVerified(userId: string, notice: NoticeKind) {
    await this.notifyChannels(userId, (await this.d.repo.channelsOf(userId)).filter(c => c.verifiedAt), notice);
  }

  /** Un avis manqué ne bloque jamais l'action (la sécurité est déjà appliquée) ; WhatsApp reste sous le plafond. */
  private async notifyChannels(userId: string, list: Channel[], notice: NoticeKind) {
    const { repo, sender, clock } = this.d;
    const locale = (await repo.getUser(userId))?.locale ?? 'fr';
    for (const c of list) {
      try {
        if (c.kind === 'phone') {
          if (!this.whatsappEnabled) continue;
          const m = month(clock.now());
          if (!messageBudgetAllows(await repo.otpSpend(m), WHATSAPP_COST_ESTIMATE_MICROS, OTP_MESSAGE_MONTHLY_CAP_MICROS)) continue;
          const { costMicros } = await sender.notice('whatsapp', c.value, notice, locale);
          await repo.addOtpSpend(m, costMicros);
        } else await sender.notice('email', c.value, notice, locale);
      } catch (e) { console.error('[api] avis non envoyé', notice, e instanceof Error ? e.message : 'erreur'); }
    }
  }

  async openSession(userId: string, device: string) {
    const { repo, clock, ids } = this.d;
    const s = createSession(clock.now());
    await repo.insertSession({ id: ids.next(), userId, tokenHash: s.tokenHash, createdAt: s.createdAt, expiresAt: s.expiresAt, revokedAt: null, device });
    return { userId, token: s.token, expiresAt: s.expiresAt };
  }

  /** Utilisé par chaque requête : retrouve l'utilisateur derrière le cookie, ou refuse. */
  async authenticate(token: string | null): Promise<{ userId: string; sessionId: string }> {
    if (!token) throw new AppError('unauthenticated', 401);
    const row = await this.d.repo.sessionByHash(sha256(token));
    const state = checkSession(token, row, this.d.clock.now());
    if (state !== 'valid' || !row) throw new AppError('unauthenticated', 401);
    if ((await this.d.repo.getUser(row.userId))?.status !== 'active') throw new AppError('unauthenticated', 401);
    return { userId: row.userId, sessionId: row.id };
  }

  async revoke(userId: string, sessionId: string) {
    const mine = (await this.d.repo.sessionsOf(userId)).find(s => s.id === sessionId);
    if (!mine) throw new AppError('not_found', 404);
    await this.d.repo.revokeSession(sessionId, this.d.clock.now());
    await this.d.repo.audit({ actorId: userId, action: 'session.revoked', resourceId: sessionId });
  }
}
