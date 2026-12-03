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
import { MemoriesService } from './app/memories.service.ts';
import { LifecycleService } from './app/lifecycle.service.ts';
import { PgMemoriesRepo, PgLifecycleRepo } from './infra/pg-memories.ts';
import { PgChatRepo } from './infra/pg-chat.ts';
import { ChatService } from './app/chat.service.ts';
import { PulseService } from './app/pulse.service.ts';
import { PgPulseRepo } from './infra/pg-pulses.ts';
import { PrefsService } from './app/prefs.service.ts';
import { PgPrefsRepo } from './infra/pg-prefs.ts';
import { PushService, webPushSender, combinedPushSender, type PushSender, type Notify } from './app/push.service.ts';
import { fcmSender, readServiceAccount } from './infra/fcm.ts';
import { PgPushRepo } from './infra/pg-push.ts';
import { TogetherService } from './app/together.service.ts';
import { PgTogetherRepo } from './infra/pg-together.ts';
import { TasksService } from './app/tasks.service.ts';
import { PgTasksRepo } from './infra/pg-tasks.ts';
import { CercleService } from './app/cercle.service.ts';
import { PgCercleRepo } from './infra/pg-cercle.ts';
import { S3Store, LocalStore, type ObjectStore } from './infra/storage.ts';
import { phase2Routes, type Phase2Route } from './http/phase2-routes.ts';
import { BillingService, type BillingConfig, type Mailer } from './app/billing.service.ts';
import { PgBillingRepo } from './infra/pg-billing.ts';
import { googlePlayVerifier, type PlayVerifier } from './infra/google-play.ts';
import os from 'node:os';
import path from 'node:path';

export interface App {
  db: Pool; repo: Repo; auth: AuthService; oauth: OAuthService; couple: CoupleService; identity: IdentityService; certificationOpen: boolean; limits: PgCounterStore; clock: Clock;
  allowedOrigins: string[]; trustProxy: boolean;
  store: ObjectStore; memories: MemoriesService; lifecycle: LifecycleService; chat: ChatService; pulse: PulseService; together: TogetherService; tasks: TasksService; billing: BillingService; phase2: Phase2Route[];
}

/** Stockage privé : R2 (variables S3_*) ; en développement seulement, dossier local servi par l'API. */
export function storeFromEnv(env: NodeJS.ProcessEnv, signingSecret: () => string, now: () => Date): ObjectStore {
  if (env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY) {
    return new S3Store({ endpoint: env.S3_ENDPOINT, bucket: env.S3_BUCKET, accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY, region: env.S3_REGION ?? 'auto', now });
  }
  if (env.NODE_ENV === 'production') throw new Error('Stockage des photos non configuré (S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)');
  const dir = env.LOCAL_STORE_DIR ?? path.join(os.tmpdir(), 'guiggol-media');
  console.warn(`[dev] photos stockées localement dans ${dir}`);
  return new LocalStore({ dir, secret: signingSecret(), now });
}

/**
 * Paiements (D-089). Orange Money : numéro de réception (ORANGE_MONEY_NUMBER). Carte : Paddle (PADDLE_*),
 * en mode test tant que PADDLE_ENV vaut « sandbox ». Google Play : compte de service (GOOGLE_PLAY_SERVICE_ACCOUNT).
 * Un moyen sans réglage n'est simplement pas proposé.
 */
export function billingConfigFromEnv(env: NodeJS.ProcessEnv, accountSecret: string, play?: PlayVerifier | null): BillingConfig {
  const om = (env.ORANGE_MONEY_NUMBER ?? '+224629303822').replace(/[\s.-]/g, '');
  const pEnv = env.PADDLE_ENV === 'production' ? 'production' : 'sandbox';
  if (env.NODE_ENV === 'production' && env.PADDLE_CLIENT_TOKEN && pEnv === 'sandbox') console.warn('[paiements] Paddle en mode test (PADDLE_ENV=sandbox) : aucun vrai paiement.');
  const pkg = env.GOOGLE_PLAY_PACKAGE ?? 'com.guiggol.app';
  return {
    orangeMoneyNumber: env.ORANGE_MONEY_ENABLED === '0' || !/^\+[1-9][0-9]{7,14}$/.test(om) ? null : om,
    paddle: env.PADDLE_CLIENT_TOKEN && env.PADDLE_PRICE_ID && env.PADDLE_WEBHOOK_SECRET
      ? { env: pEnv, clientToken: env.PADDLE_CLIENT_TOKEN, priceId: env.PADDLE_PRICE_ID, webhookSecret: env.PADDLE_WEBHOOK_SECRET } : null,
    play: { packageName: pkg, productId: env.GOOGLE_PLAY_PRODUCT_ID ?? 'guiggol_pro', basePlanId: env.GOOGLE_PLAY_BASE_PLAN ?? 'mensuel', verifier: play !== undefined ? play : googlePlayVerifier(env.GOOGLE_PLAY_SERVICE_ACCOUNT, pkg) },
    accountSecret,
    adminEmails: (env.BILLING_ADMIN_EMAILS ?? 'naamoutech1@gmail.com').split(',').map(x => x.trim().toLowerCase()).filter(Boolean),
  };
}

/** E-mails de l'abonnement (rappels, validation) par Brevo ; en développement, dans la console. */
export function mailerFromEnv(env: NodeJS.ProcessEnv, http: typeof fetch = fetch): Mailer {
  if (!(env.NODE_ENV === 'production' || env.CODE_DELIVERY === 'providers') || !env.EMAIL_PROVIDER_API_KEY) {
    return async (to, subject) => { console.log(`[dev] e-mail « ${subject} » pour ${to.slice(0, 1)}***@${to.split('@')[1] ?? ''}`); };
  }
  return async (to, subject, text) => {
    const r = await http('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': env.EMAIL_PROVIDER_API_KEY ?? '', 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { email: env.EMAIL_FROM ?? 'no-reply@guiggol.com', name: 'GUIGGOL' }, to: [{ email: to }], subject, textContent: text }),
    });
    if (!r.ok) throw new Error(`Brevo ${r.status}`);
  };
}

function secret(env: NodeJS.ProcessEnv, name: string): string {
  const s = env[name];
  if (s && s.length >= 32) return s;
  if (env.NODE_ENV === 'production') throw new Error(`${name} manquant ou trop court (32 caractères minimum)`);
  console.warn(`[dev] ${name} absent : secret temporaire (les codes et empreintes changeront au redémarrage).`);
  return crypto.randomBytes(32).toString('hex');
}

export async function compose(env: NodeJS.ProcessEnv, overrides: { push?: PushSender; sender?: CodeSender; clock?: Clock; store?: ObjectStore; oauthProviders?: Partial<Record<OAuthProvider, ProviderConfig>>; http?: typeof fetch; play?: PlayVerifier | null; mail?: Mailer } = {}): Promise<App> {
  const db = new Pool({ ...parseUrl(env.DATABASE_URL ?? 'postgresql://guiggol@localhost:5432/guiggol'), max: Number(env.DB_POOL_MAX ?? 10) });
  const repo = new PgRepo(db);
  const clock = overrides.clock ?? { now: () => new Date() };
  const ids = { next: () => crypto.randomUUID() };
  const limits = new PgCounterStore(db);
  const sender = overrides.sender ?? (env.NODE_ENV === 'production' || env.CODE_DELIVERY === 'providers' ? new ProviderSender(env) : new ConsoleSender());
  const identity = new IdentityService({ repo, clock, secret: secret(env, 'IDV_FINGERPRINT_SECRET'), deleteImage: async () => { /* branché avec le prestataire (Didit) */ } });
  // Le verrou des 10 jours (D-033) ne s'applique que lorsque la certification est réellement ouverte
  // (prestataire branché) : sans cela, personne ne pourrait se certifier et l'appli se bloquerait.
  const certificationOpen = env.CERTIFICATION_OPEN === '1';
  const mayWrite = (id: string) => (certificationOpen ? identity.isVerified(id) : Promise.resolve(true));
  const hasher = await loadHasher(env);
  const codeSecret = secret(env, 'CODE_SECRET');
  const auth = new AuthService({ repo, hasher, sender, clock, ids, limits, codeSecret, whatsappEnabled: env.WHATSAPP_ENABLED === '1' });
  const appOrigin = env.APP_ORIGIN ?? 'http://localhost:3000';
  const couple = new CoupleService({ repo, clock, ids, appOrigin, isVerified: mayWrite });
  const firstOrigin = appOrigin.split(',')[0]!.trim();
  const oauth = new OAuthService({ repo, auth, clock, ids, secret: secret(env, 'OAUTH_STATE_SECRET'), appOrigin: firstOrigin, providers: overrides.oauthProviders ?? providersFromEnv(env), ...(overrides.http ? { http: overrides.http } : {}) });
  const store = overrides.store ?? storeFromEnv(env, () => secret(env, 'STORAGE_SIGNING_SECRET'), () => clock.now());
  const memRepo = new PgMemoriesRepo(db);
  const memories = new MemoriesService({ repo, memories: memRepo, store, clock, ids, isVerified: mayWrite });
  const lifecycle = new LifecycleService({ repo, life: new PgLifecycleRepo(db), memories: memRepo, memoriesService: memories, store, hasher, clock });
  const prefs = new PrefsService(new PgPrefsRepo(db));
  const push = new PushService({ repo, push: new PgPushRepo(db), sender: overrides.push ?? combinedPushSender(await webPushSender(env), (sa => sa ? fcmSender(sa) : null)(readServiceAccount(env.FCM_SERVICE_ACCOUNT))), prefs, clock, unread: async id => (await chat.unread(id)).unread });
  const notify: Notify = (...a) => push.notify(...a);
  const tasks = new TasksService({ repo, tasks: new PgTasksRepo(db), clock, isVerified: mayWrite, notify });
  const together = new TogetherService({ repo, together: new PgTogetherRepo(db), clock, isVerified: mayWrite, notify });
  const cercle = new CercleService({ repo, cercle: new PgCercleRepo(db), clock, isVerified: mayWrite, notify });
  const chat = new ChatService({ repo, chat: new PgChatRepo(db), clock, ids, isVerified: mayWrite, store, readReceipts: id => prefs.readReceipts(id), notify });
  const pulse = new PulseService({ repo, pulses: new PgPulseRepo(db), clock, ids, isVerified: mayWrite, notify });
  const billing = new BillingService({ repo, billing: new PgBillingRepo(db), clock, cfg: billingConfigFromEnv(env, env.BILLING_ACCOUNT_SECRET && env.BILLING_ACCOUNT_SECRET.length >= 32 ? env.BILLING_ACCOUNT_SECRET : crypto.createHmac('sha256', codeSecret).update('guiggol-billing-account').digest('hex'), overrides.play), notify, mail: overrides.mail ?? mailerFromEnv(env) });
  return {
    db, repo, auth, oauth, couple, identity, certificationOpen, limits, clock, allowedOrigins: appOrigin.split(',').map(s => s.trim()), trustProxy: env.TRUST_PROXY === 'cloudflare',
    store, memories, lifecycle, chat, pulse, together, tasks, billing, phase2: phase2Routes({ memories, lifecycle, chat, pulse, prefs, cercle, push, together, tasks, billing, cercleInterest: async userId => { await repo.audit({ actorId: userId, action: 'cercle.interest' }); return { ok: true }; } }),
  };
}
