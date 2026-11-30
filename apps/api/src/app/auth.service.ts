// Parcours d'identité (B-07, B-08, B-10) : inscription par e-mail ou téléphone, code, session.
import type { Repo, PasswordHasher, CodeSender, Clock, Ids, Locale } from './ports.ts';
import { AppError } from './ports.ts';
import { issueCode, codeMatches, type CodePurpose } from '../core/otp.ts';
import { createSession, checkSession } from '../core/session.ts';
import { sha256 } from '../core/crypto.ts';
import { toE164, type PilotCountry } from '../core/phone.ts';
import { hit, RULES, type CounterStore } from '../core/rate-limit.ts';
import { checkCode, canResend, CODE_TTL_MS, messageBudgetAllows, OTP_MESSAGE_MONTHLY_CAP_MICROS } from '../../../../packages/shared/src/verification-code.ts';
import { isAdult, parseIsoDate } from '../../../../packages/shared/src/age.ts';

export interface AuthDeps { repo: Repo; hasher: PasswordHasher; sender: CodeSender; clock: Clock; ids: Ids; limits: CounterStore; codeSecret: string }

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

export class AuthService {
  constructor(private d: AuthDeps) {}

  /** Étape 1 : crée un compte en attente et envoie un code. Réponse identique si le canal existe déjà (pas d'énumération). */
  async startSignup(input: { identifier: string; country: PilotCountry; displayName: string; birthDate: string; password: string; locale: Locale; acceptedTerms: boolean; ip: string }) {
    const { repo, clock, ids } = this.d; const now = clock.now();
    if (!input.acceptedTerms) throw new AppError('terms_required');
    const name = input.displayName.trim();
    if (name.length < 1 || name.length > 60) throw new AppError('invalid_name');
    if (!parseIsoDate(input.birthDate)) throw new AppError('invalid_birth_date');
    if (!isAdult(input.birthDate, now.toISOString().slice(0, 10))) throw new AppError('must_be_adult', 403);
    if (input.password.length < 8 || input.password.length > 200) throw new AppError('weak_password');
    const ch = normalizeIdentifier(input.identifier, input.country);
    const existing = await repo.findChannel(ch.value);
    if (existing?.verifiedAt) return { status: 'code_sent' as const }; // même réponse : on ne révèle pas qu'un compte existe
    const userId = existing?.userId ?? ids.next();
    if (!existing) {
      await repo.insertUser({ id: userId, displayName: name, birthDate: input.birthDate, country: input.country, locale: input.locale, createdAt: now, status: 'pending' });
      await repo.upsertChannel({ userId, kind: ch.kind, value: ch.value, verifiedAt: null });
      await repo.setPassword(userId, await this.d.hasher.hash(input.password));
    }
    await this.sendCode(ch.kind, ch.value, 'signup', input.locale, input.ip);
    return { status: 'code_sent' as const };
  }

  async sendCode(kind: 'email' | 'phone', value: string, purpose: CodePurpose, locale: Locale, ip: string) {
    const { repo, clock, ids, sender, limits } = this.d; const now = clock.now();
    for (const [rule, subject] of [[RULES.codePerDestination, value], [RULES.codePerIp, ip]] as const) {
      const r = await hit(limits, rule, subject, now.getTime());
      if (!r.allowed) throw new AppError('rate_limited', 429);
    }
    const prev = await repo.activeCode(value, purpose);
    if (prev && !canResend(prev.createdAt, now)) throw new AppError('resend_too_soon', 429);
    if (prev) await repo.updateCode(prev.id, { consumedAt: now }); // un seul code actif
    const delivery = kind === 'email' ? 'email' : 'whatsapp';
    if (delivery === 'whatsapp') {
      const spent = await repo.otpSpend(month(now));
      if (!messageBudgetAllows(spent, WHATSAPP_COST_ESTIMATE_MICROS, OTP_MESSAGE_MONTHLY_CAP_MICROS)) throw new AppError('whatsapp_budget_reached', 503);
    }
    const { code, codeHash } = issueCode(this.d.codeSecret, value, purpose);
    await repo.insertCode({ id: ids.next(), channelValue: value, purpose, codeHash, createdAt: now, expiresAt: new Date(now.getTime() + CODE_TTL_MS), attempts: 0, consumedAt: null });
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
    if (!ok || !channel) throw new AppError('invalid_credentials', 401); // même message que le compte existe ou non
    if ((await repo.getUser(channel.userId))?.status === 'suspended') throw new AppError('account_suspended', 403); // dit seulement au vrai titulaire
    return this.openSession(channel.userId, input.device);
  }

  private async openSession(userId: string, device: string) {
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
  }
}
