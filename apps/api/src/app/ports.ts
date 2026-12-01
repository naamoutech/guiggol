// Ports (interfaces) des cas d'usage. NestJS fournira les adaptateurs réels (Prisma/PostgreSQL,
// Brevo, WhatsApp, Argon2id, prestataire d'identité) ; les tests utilisent memory.ts.
import type { CodePurpose } from '../core/otp.ts';
import type { DocumentType } from '../core/identity-fingerprint.ts';

export type Locale = 'fr' | 'en' | 'zh';
export interface User { id: string; displayName: string; birthDate: string; country: string; locale: Locale; createdAt: Date; status: 'pending' | 'active' | 'suspended'; gender?: 'male' | 'female' | null; avatar?: string | null }
export interface Channel { userId: string; kind: 'email' | 'phone'; value: string; verifiedAt: Date | null }
export interface CodeRow { id: string; channelValue: string; /** Compte concerné, quand la valeur peut exister en attente chez un autre compte. */ userId?: string | undefined; purpose: CodePurpose; codeHash: Buffer; createdAt: Date; expiresAt: Date; attempts: number; consumedAt: Date | null }
export interface SessionRow { id: string; userId: string; tokenHash: Buffer; createdAt: Date; expiresAt: Date; revokedAt: Date | null; device: string }
export interface CoupleRow { id: string; createdAt: Date; since: string | null }
export interface Membership { coupleId: string; userId: string; role: 'creator' | 'partner'; leftAt: Date | null }
export interface InvitationRow { id: string; coupleId: string; createdBy: string; tokenHash: Buffer; expiresAt: Date; acceptedAt: Date | null }
export interface VerificationRow { userId: string; documentType: DocumentType; documentCountry: string; documentFingerprint: Buffer; personFingerprint: Buffer; checkedBy: 'provider' | 'team'; status: 'verified' | 'rejected' | 'revoked'; imageDeletedAt: Date | null; decidedAt: Date }

export interface Repo {
  insertUser(u: User): Promise<void>;
  getUser(id: string): Promise<User | null>;
  updateUser(id: string, patch: Partial<User>): Promise<void>;
  findChannel(value: string): Promise<Channel | null>;
  upsertChannel(c: Channel): Promise<void>;
  setPassword(userId: string, hash: string): Promise<void>;
  getPassword(userId: string): Promise<string | null>;
  insertCode(c: CodeRow): Promise<void>;
  activeCode(channelValue: string, purpose: CodePurpose, userId?: string): Promise<CodeRow | null>;
  /** Canaux d'un compte (vérifiés et en attente). */
  channelsOf(userId: string): Promise<Channel[]>;
  /** Ajoute ou remplace le canal en attente de ce type pour ce compte. */
  setPendingChannel(userId: string, kind: Channel['kind'], value: string): Promise<void>;
  /** Atomique : le canal en attente devient le canal vérifié de son type ; l'ancien est retiré. Renvoie l'ancienne valeur. */
  promoteChannel(userId: string, value: string, at: Date): Promise<string | null>;
  updateCode(id: string, patch: Partial<CodeRow>): Promise<void>;
  insertSession(s: SessionRow): Promise<void>;
  sessionByHash(hash: Buffer): Promise<SessionRow | null>;
  revokeSession(id: string, at: Date): Promise<void>;
  sessionsOf(userId: string): Promise<SessionRow[]>;
  insertCouple(c: CoupleRow): Promise<void>;
  activeMembership(userId: string): Promise<Membership | null>;
  activeMembers(coupleId: string): Promise<Membership[]>;
  /** Doit être atomique en production (verrou sur le couple, comme le déclencheur SQL). */
  addMember(m: Membership): Promise<void>;
  insertInvitation(i: InvitationRow): Promise<void>;
  invitationByHash(hash: Buffer): Promise<InvitationRow | null>;
  markInvitationAccepted(id: string, at: Date, by: string): Promise<void>;
  verifications(): Promise<VerificationRow[]>;
  insertVerification(v: VerificationRow): Promise<void>;
  addOtpSpend(month: string, micros: number): Promise<number>;
  otpSpend(month: string): Promise<number>;
  /** Comptes externes (Facebook, Google, Apple). */
  oauthUser(provider: OAuthProvider, subject: string): Promise<string | null>;
  linkOAuth(userId: string, provider: OAuthProvider, subject: string): Promise<void>;
  /** Journal d'audit (B-14) : métadonnées seulement, jamais de contenu, d'e-mail ni de numéro. */
  audit(e: AuditEvent): Promise<void>;
}
export type OAuthProvider = 'google' | 'facebook' | 'apple';
export interface AuditEvent { actorId: string | null; action: string; resourceId?: string | null; meta?: Record<string, string | number | boolean> }

export interface PasswordHasher { hash(pw: string): Promise<string>; verify(stored: string, pw: string): Promise<boolean> }
export type NoticeKind = 'password_changed' | 'channel_changed';
export interface CodeSender {
  send(kind: 'email' | 'whatsapp', to: string, code: string, locale: Locale): Promise<{ costMicros: number }>;
  /** Avis de sécurité sans code (mot de passe changé, canal changé), envoyé aux canaux déjà vérifiés. */
  notice(kind: 'email' | 'whatsapp', to: string, notice: NoticeKind, locale: Locale): Promise<{ costMicros: number }>;
}
export interface Clock { now(): Date }
export interface Ids { next(): string }

export class AppError extends Error {
  constructor(public readonly code: string, public readonly status = 400) { super(code); }
}

// ---------- Phases 2 à 5 : confidentialité, messagerie, synchronisation ----------
export interface ResourceRow { id: string; ownerId: string; kind: 'memory' | 'media'; title: string; createdAt: Date; deletedAt: Date | null; version: number; savedAt: Date | null }
export interface ShareRow { id: string; resourceId: string; coupleId: string; grantedBy: string; grantedAt: Date; revokedAt: Date | null }
export interface MessageRow { id: string; seq: number; conversationId: string; senderId: string; clientMessageId: string; body: string; receivedAt: Date; deletedAt: Date | null }
export interface ReceiptRow { messageId: string; userId: string; deliveredAt: Date | null; readAt: Date | null }
export interface SyncEventRow { seq: number; coupleId: string; userId: string | null; type: string; refId: string; at: Date }
export interface Prefs { readReceipts: boolean; previews: boolean; messages: boolean; reminders: boolean; news: boolean }

export interface DataRepo {
  insertResource(r: ResourceRow): Promise<void>;
  getResource(id: string): Promise<ResourceRow | null>;
  updateResource(id: string, patch: Partial<ResourceRow>): Promise<void>;
  resourcesOf(ownerId: string): Promise<ResourceRow[]>;
  insertShare(s: ShareRow): Promise<void>;
  activeShares(resourceId: string): Promise<ShareRow[]>;
  sharesToCouple(coupleId: string): Promise<ShareRow[]>;
  revokeShare(id: string, at: Date): Promise<void>;
  conversationOf(coupleId: string): Promise<string>;
  insertMessage(m: Omit<MessageRow, 'seq'>): Promise<MessageRow>;
  messageByClientId(conversationId: string, senderId: string, clientMessageId: string): Promise<MessageRow | null>;
  messagesAfter(conversationId: string, afterSeq: number, limit: number): Promise<MessageRow[]>;
  messagesBefore(conversationId: string, beforeSeq: number, limit: number): Promise<MessageRow[]>;
  getMessage(id: string): Promise<MessageRow | null>;
  deleteMessagesOf(userId: string, at: Date): Promise<number>;
  upsertReceipt(r: ReceiptRow): Promise<void>;
  receipt(messageId: string, userId: string): Promise<ReceiptRow | null>;
  addEvent(e: Omit<SyncEventRow, 'seq'>): Promise<SyncEventRow>;
  eventsAfter(coupleId: string, userId: string, afterSeq: number, limit: number): Promise<SyncEventRow[]>;
  prefs(userId: string): Promise<Prefs>;
  setPrefs(userId: string, p: Partial<Prefs>): Promise<void>;
  leaveCouple(userId: string, at: Date): Promise<string | null>;
  deleteUser(userId: string, at: Date): Promise<void>;
}

// ---------- Phase 6 : administration et signalements ----------
import type { PlatformRole } from '../../../../packages/shared/src/admin-policy.ts';
export interface AuditRow { actorId: string; action: string; targetId: string | null; allowed: boolean; at: Date; meta: Record<string, string | number | boolean> }
export interface ReportRow { id: string; reporterId: string; reportedUserId: string; messageId: string; reason: 'seduction' | 'insult' | 'spam' | 'danger' | 'other'; excerpt: string; createdAt: Date; status: 'open' | 'upheld' | 'dismissed'; decidedBy: string | null; decidedAt: Date | null }
export interface AdminRepo {
  rolesOf(userId: string): Promise<PlatformRole[]>;
  grantRole(userId: string, role: PlatformRole, by: string, at: Date): Promise<void>;
  revokeRole(userId: string, role: PlatformRole): Promise<void>;
  countRole(role: PlatformRole): Promise<number>;
  audit(e: AuditRow): Promise<void>;
  insertReport(r: ReportRow): Promise<void>;
  getReport(id: string): Promise<ReportRow | null>;
  updateReport(id: string, p: Partial<ReportRow>): Promise<void>;
  reportFor(reporterId: string, messageId: string): Promise<ReportRow | null>;
  openReports(): Promise<ReportRow[]>;
  upheldAgainst(userId: string): Promise<number>;
  setCercleBan(userId: string, banned: boolean): Promise<void>;
  cercleBanned(userId: string): Promise<boolean>;
  counts(): Promise<{ users: number; activeUsers: number; couples: number; verified: number; openReports: number }>;
}
