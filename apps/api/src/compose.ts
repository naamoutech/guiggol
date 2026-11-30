// Assemblage commun (serveur NestJS et serveur node:http) : PostgreSQL, prestataires, services.
import crypto from 'node:crypto';
import { Pool, parseUrl } from './infra/pg.ts';
import { PgRepo, PgCounterStore } from './infra/pg-repo.ts';
import { ProviderSender, ConsoleSender, loadHasher } from './infra/senders.ts';
import { AuthService } from './app/auth.service.ts';
import { CoupleService } from './app/couple.service.ts';
import { IdentityService } from './app/identity.service.ts';
import type { CodeSender, Clock, Repo, OAuthProvider } from './app/ports.ts';
import { OAuthService, providersFromEnv, type ProviderConfig } from './app/oauth.service.ts';

export interface App { db: Pool; repo: Repo; auth: AuthService; oauth: OAuthService; couple: CoupleService; identity: IdentityService; limits: PgCounterStore; clock: Clock; allowedOrigins: string[]; trustProxy: boolean }

function secret(env: NodeJS.ProcessEnv, name: string): string {
  const s = env[name];
  if (s && s.length >= 32) return s;
  if (env.NODE_ENV === 'production') throw new Error(`${name} manquant ou trop court (32 caractères minimum)`);
  console.warn(`[dev] ${name} absent : secret temporaire (les codes et empreintes changeront au redémarrage).`);
  return crypto.randomBytes(32).toString('hex');
}

export async function compose(env: NodeJS.ProcessEnv, overrides: { sender?: CodeSender; clock?: Clock; oauthProviders?: Partial<Record<OAuthProvider, ProviderConfig>>; http?: typeof fetch } = {}): Promise<App> {
  const db = new Pool({ ...parseUrl(env.DATABASE_URL ?? 'postgresql://guiggol@localhost:5432/guiggol'), max: Number(env.DB_POOL_MAX ?? 10) });
  const repo = new PgRepo(db);
  const clock = overrides.clock ?? { now: () => new Date() };
  const ids = { next: () => crypto.randomUUID() };
  const limits = new PgCounterStore(db);
  const sender = overrides.sender ?? (env.NODE_ENV === 'production' || env.CODE_DELIVERY === 'providers' ? new ProviderSender(env) : new ConsoleSender());
  const identity = new IdentityService({ repo, clock, secret: secret(env, 'IDV_FINGERPRINT_SECRET'), deleteImage: async () => { /* branché avec le prestataire (Didit) */ } });
  const auth = new AuthService({ repo, hasher: await loadHasher(env), sender, clock, ids, limits, codeSecret: secret(env, 'CODE_SECRET') });
  const appOrigin = env.APP_ORIGIN ?? 'http://localhost:3000';
  const couple = new CoupleService({ repo, clock, ids, appOrigin, isVerified: id => identity.isVerified(id) });
  const firstOrigin = appOrigin.split(',')[0]!.trim();
  const oauth = new OAuthService({ repo, auth, clock, ids, secret: secret(env, 'OAUTH_STATE_SECRET'), appOrigin: firstOrigin, providers: overrides.oauthProviders ?? providersFromEnv(env), ...(overrides.http ? { http: overrides.http } : {}) });
  return { db, repo, auth, oauth, couple, identity, limits, clock, allowedOrigins: appOrigin.split(',').map(s => s.trim()), trustProxy: env.TRUST_PROXY === 'cloudflare' };
}
