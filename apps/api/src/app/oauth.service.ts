// Connexion avec Facebook, Google et Apple (B-14c, D-020). Flux « code d'autorisation » côté serveur :
// - state (anti-CSRF) + nonce (anti-rejeu) + PKCE, gardés dans un cookie signé de 10 minutes ;
// - Google et Apple : id_token vérifié (signature RS256 par les clés publiques du fournisseur, émetteur, audience, nonce) ;
// - Facebook : profil lu par l'API Graph avec appsecret_proof.
// On ne garde que l'identifiant technique (sub). Un nouveau compte doit toujours donner sa date de naissance (18+)
// et accepter les conditions (écran « Compléter mon profil »), comme l'exige D-020.
import { avatarFitsGender } from '../../../../packages/shared/src/identity.ts';
import crypto from 'node:crypto';
import type { Repo, Clock, Ids, Locale, OAuthProvider } from './ports.ts';
import { AppError } from './ports.ts';
import type { AuthService } from './auth.service.ts';
import { hmac, safeEqual, randomToken } from '../core/crypto.ts';
import { JwksCache, verifyIdToken, appleClientSecret } from '../core/jwt.ts';
import { isAdult, parseIsoDate } from '../../../../packages/shared/src/age.ts';
import type { CountryCode } from '../../../../packages/shared/src/countries.ts';

export interface ProviderConfig {
  clientId: string;
  clientSecret?: string;                 // Google, Facebook
  apple?: { teamId: string; keyId: string; privateKeyPem: string };
  /** Adresses du fournisseur ; remplaçables pour les tests. */
  endpoints?: Partial<Endpoints>;
}
interface Endpoints { auth: string; token: string; jwks: string; issuers: string[]; me: string }

const DEFAULTS: Record<OAuthProvider, Endpoints> = {
  google: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', jwks: 'https://www.googleapis.com/oauth2/v3/certs', issuers: ['https://accounts.google.com', 'accounts.google.com'], me: '' },
  apple: { auth: 'https://appleid.apple.com/auth/authorize', token: 'https://appleid.apple.com/auth/token', jwks: 'https://appleid.apple.com/auth/keys', issuers: ['https://appleid.apple.com'], me: '' },
  facebook: { auth: 'https://www.facebook.com/v21.0/dialog/oauth', token: 'https://graph.facebook.com/v21.0/oauth/access_token', jwks: '', issuers: [], me: 'https://graph.facebook.com/v21.0/me' },
};
const SCOPE: Record<OAuthProvider, string> = { google: 'openid email profile', apple: 'name email', facebook: 'email public_profile' };

export const OAUTH_STATE_COOKIE = '__Host-guiggol_oauth';
export const OAUTH_PENDING_COOKIE = '__Host-guiggol_oauth_pending';
/** Appli Android/iOS : jeton de liaison gardé par l'appli (D-087). */
export const OAUTH_APP_BIND_COOKIE = '__Host-guiggol_app_bind';
/** Schéma du lien de retour vers l'appli native (identique à l'identifiant de l'appli). */
export const APP_SCHEME = 'com.guiggol.app';
const STATE_TTL_S = 600, PENDING_TTL_S = 900, HANDOFF_TTL_S = 120;
const BIND_HASH = /^[A-Za-z0-9_-]{43}$/;

interface StateData { p: OAuthProvider; state: string; nonce: string; verifier: string; locale: Locale; exp: number; app?: string }
/** Passage de relais navigateur du téléphone → appli : chiffré, 2 minutes, lié à l'appli qui a lancé la connexion. */
interface Handoff { k: 'session' | 'pending'; t?: string; pd?: Pending; b: string; exp: number }
interface Pending { p: OAuthProvider; sub: string; email: string | null; name: string; locale: Locale; exp: number }
interface Identity { sub: string; email: string | null; emailVerified: boolean; name: string }

export interface OAuthDeps {
  repo: Repo; auth: AuthService; clock: Clock; ids: Ids; secret: string; appOrigin: string;
  providers: Partial<Record<OAuthProvider, ProviderConfig>>;
  http?: typeof fetch;
}

/** Lit la configuration des fournisseurs dans les variables d'environnement ; un fournisseur incomplet est ignoré. */
export function providersFromEnv(env: NodeJS.ProcessEnv): Partial<Record<OAuthProvider, ProviderConfig>> {
  const out: Partial<Record<OAuthProvider, ProviderConfig>> = {};
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) out.google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
  if (env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET) out.facebook = { clientId: env.FACEBOOK_APP_ID, clientSecret: env.FACEBOOK_APP_SECRET };
  if (env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY) {
    out.apple = { clientId: env.APPLE_CLIENT_ID, apple: { teamId: env.APPLE_TEAM_ID, keyId: env.APPLE_KEY_ID, privateKeyPem: env.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n') } };
  }
  return out;
}

function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('='); }
  return null;
}

export class OAuthService {
  private jwks: JwksCache;
  private http: typeof fetch;
  constructor(private d: OAuthDeps) {
    this.http = d.http ?? fetch;
    this.jwks = new JwksCache(async url => { const r = await this.http(url); if (!r.ok) throw new Error(`JWKS ${r.status}`); return r.json() as Promise<{ keys: [] }>; });
  }

  providers(): OAuthProvider[] { return (['facebook', 'google', 'apple'] as const).filter(p => !!this.d.providers[p]); }
  private cfg(p: OAuthProvider) { const c = this.d.providers[p]; if (!c) throw new AppError('oauth_unavailable', 404); return { c, e: { ...DEFAULTS[p], ...c.endpoints } }; }
  private redirectUri(p: OAuthProvider) { return `${this.d.appOrigin}/api/auth/oauth/${p}/callback`; }

  // ----- cookies signés (HMAC) -----
  private seal(o: object) { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return `${b}.${hmac(this.d.secret, 'oauth|' + b).toString('base64url')}`; }
  private open<T extends { exp: number }>(v: string | null): T | null {
    if (!v) return null;
    const [b, sig] = v.split('.');
    if (!b || !sig || !safeEqual(Buffer.from(sig, 'base64url'), hmac(this.d.secret, 'oauth|' + b))) return null;
    try { const o = JSON.parse(Buffer.from(b, 'base64url').toString()) as T; return o.exp > this.d.clock.now().getTime() / 1000 ? o : null; } catch { return null; }
  }
  private now() { return Math.floor(this.d.clock.now().getTime() / 1000); }
  private bindHash(bind: string) { return hmac(this.d.secret, 'oauth-app|' + bind).toString('base64url'); }
  private handoffKey() { return hmac(this.d.secret, 'oauth-handoff-key'); }
  /** Chiffré (AES-256-GCM) : le jeton de session ne doit jamais être lisible dans l'historique du navigateur. */
  private encrypt(o: object) {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', this.handoffKey(), iv);
    const ct = Buffer.concat([c.update(JSON.stringify(o)), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
  }
  private decrypt<T extends { exp: number }>(v: string): T | null {
    try {
      const b = Buffer.from(v, 'base64url'); if (b.length < 29) return null;
      const d = crypto.createDecipheriv('aes-256-gcm', this.handoffKey(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
      const o = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString()) as T;
      return o.exp > this.now() ? o : null;
    } catch { return null; }
  }
  private appLink(q: Record<string, string>) { return `${APP_SCHEME}://auth?${new URLSearchParams(q)}`; }
  private pendingCookie(pd: Pending) { return `${OAUTH_PENDING_COOKIE}=${this.seal(pd)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${PENDING_TTL_S}`; }

  /**
   * Appli native (D-087) : Google, Apple et Facebook refusent les vues web intégrées, la connexion se fait donc
   * dans le navigateur du téléphone. L'appli reçoit ici un jeton de liaison (cookie de l'appli seulement) et
   * l'adresse à ouvrir ; seul l'appareil qui a ce cookie pourra récupérer la session au retour.
   */
  appStart(p: OAuthProvider, locale: Locale): { url: string; cookie: string } {
    this.cfg(p);
    const bind = randomToken(24);
    const q = new URLSearchParams({ locale, app: this.bindHash(bind) });
    return { url: `${this.d.appOrigin}/api/auth/oauth/${p}/start?${q}`, cookie: `${OAUTH_APP_BIND_COOKIE}=${bind}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${STATE_TTL_S}` };
  }

  /** Retour dans l'appli : vérifie la liaison, puis pose la session (ou « Compléter mon profil ») dans l'appli. */
  appFinish(h: string, cookieHeader: string | undefined): { next: '/suite' | '/completer'; cookies: string[] } {
    const clearBind = `${OAUTH_APP_BIND_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
    const bind = readCookie(cookieHeader, OAUTH_APP_BIND_COOKIE);
    const ho = this.decrypt<Handoff>(h);
    if (!bind || !ho || !safeEqual(Buffer.from(this.bindHash(bind)), Buffer.from(ho.b))) throw new AppError('oauth_expired', 401);
    if (ho.k === 'session' && ho.t) return { next: '/suite', cookies: [clearBind, sessionCookieFor(ho.t)] };
    if (ho.k === 'pending' && ho.pd) return { next: '/completer', cookies: [clearBind, this.pendingCookie(ho.pd)] };
    throw new AppError('oauth_expired', 401);
  }

  /** Étape 1 : adresse du fournisseur + cookie d'état. SameSite=None : Apple revient par un POST d'un autre site. */
  start(p: OAuthProvider, locale: Locale, app?: string | null): { location: string; cookie: string } {
    const { c, e } = this.cfg(p);
    const st: StateData = { p, state: randomToken(24), nonce: randomToken(24), verifier: randomToken(48), locale, exp: this.now() + STATE_TTL_S };
    if (app && BIND_HASH.test(app)) st.app = app;
    const q = new URLSearchParams({ client_id: c.clientId, redirect_uri: this.redirectUri(p), response_type: 'code', scope: SCOPE[p], state: st.state });
    if (p !== 'apple') { q.set('code_challenge', crypto.createHash('sha256').update(st.verifier).digest('base64url')); q.set('code_challenge_method', 'S256'); }
    if (p !== 'facebook') q.set('nonce', st.nonce);
    if (p === 'apple') q.set('response_mode', 'form_post');
    if (p === 'google') q.set('prompt', 'select_account');
    return { location: `${e.auth}?${q}`, cookie: `${OAUTH_STATE_COOKIE}=${this.seal(st)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${STATE_TTL_S}` };
  }

  /**
   * Étape 2 : retour du fournisseur. Renvoie toujours une redirection vers l'interface :
   * /suite (connecté), /completer (nouveau compte à compléter) ou /connexion?oauth_error=… (refus).
   * Connexion lancée par l'appli native : retour par le lien com.guiggol.app://auth (h=relais chiffré ou error=…).
   */
  async callback(p: OAuthProvider, params: Record<string, string | undefined>, cookieHeader: string | undefined, device: string): Promise<{ location: string; cookies: string[] }> {
    const clear = `${OAUTH_STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0`;
    const st = this.open<StateData>(readCookie(cookieHeader, OAUTH_STATE_COOKIE));
    const fail = (code: string) => ({ location: st?.app ? this.appLink({ error: code }) : `/connexion?oauth_error=${code}`, cookies: [clear] });
    const handoff = (x: Omit<Handoff, 'b' | 'exp'>) => ({ location: this.appLink({ h: this.encrypt({ ...x, b: st!.app!, exp: this.now() + HANDOFF_TTL_S }) }), cookies: [clear] });
    if (!st || st.p !== p || !params.state || !safeEqual(Buffer.from(params.state), Buffer.from(st.state))) return fail('state');
    if (params.error || !params.code) return fail('cancelled');
    let id: Identity;
    try { id = await this.identity(p, params.code, st, params.user); }
    catch (e) { console.error('[api] connexion externe refusée', p, e instanceof Error ? e.message : 'erreur'); return fail('provider'); }

    const { repo } = this.d;
    let userId = await repo.oauthUser(p, id.sub);
    if (!userId && id.email) {
      const ch = await repo.findChannel(id.email);
      if (ch?.verifiedAt) {
        // Rattachement automatique seulement si le fournisseur garantit que l'adresse est vérifiée.
        if (!id.emailVerified) return fail('email_in_use');
        await repo.linkOAuth(ch.userId, p, id.sub);
        await repo.audit({ actorId: ch.userId, action: 'account.oauth_linked', meta: { provider: p } });
        userId = ch.userId;
      }
    }
    if (userId) {
      const u = await repo.getUser(userId);
      if (!u || u.status === 'suspended') return fail('account_suspended');
      const s = await this.d.auth.openSession(userId, device);
      await repo.audit({ actorId: userId, action: 'session.login', meta: { method: p } });
      if (st.app) return handoff({ k: 'session', t: s.token });
      return { location: '/suite', cookies: [clear, sessionCookieFor(s.token)] };
    }
    const pending: Pending = { p, sub: id.sub, email: id.email, name: id.name.slice(0, 60), locale: st.locale, exp: this.now() + PENDING_TTL_S };
    if (st.app) return handoff({ k: 'pending', pd: pending });
    return { location: '/completer', cookies: [clear, this.pendingCookie(pending)] };
  }

  /** Pour pré-remplir « Compléter mon profil » : fournisseur et prénom, jamais l'adresse complète. */
  pending(cookieHeader: string | undefined) {
    const p = this.open<Pending>(readCookie(cookieHeader, OAUTH_PENDING_COOKIE));
    if (!p) throw new AppError('oauth_expired', 404);
    return { provider: p.p, displayName: p.name, hasEmail: !!p.email };
  }

  /** Étape 3 (nouveau compte) : date de naissance, pays, accord ; compte actif tout de suite (adresse vérifiée par le fournisseur). */
  async complete(input: { displayName: string; birthDate: string; country: CountryCode; acceptedTerms: boolean; device: string; gender?: 'male' | 'female' | undefined; avatar?: string | undefined }, cookieHeader: string | undefined) {
    if (!avatarFitsGender(input.avatar, input.gender)) throw new AppError('invalid_avatar');
    const p = this.open<Pending>(readCookie(cookieHeader, OAUTH_PENDING_COOKIE));
    if (!p) throw new AppError('oauth_expired', 401);
    const { repo, clock, ids } = this.d; const now = clock.now();
    if (!input.acceptedTerms) throw new AppError('terms_required');
    const name = input.displayName.trim();
    if (name.length < 1 || name.length > 60) throw new AppError('invalid_name');
    if (!parseIsoDate(input.birthDate)) throw new AppError('invalid_birth_date');
    if (!isAdult(input.birthDate, now.toISOString().slice(0, 10))) throw new AppError('must_be_adult', 403);
    if (await repo.oauthUser(p.p, p.sub)) throw new AppError('oauth_already_linked', 409);
    if (p.email && (await repo.findChannel(p.email))?.verifiedAt) throw new AppError('channel_taken', 409);
    const userId = ids.next();
    await repo.insertUser({ id: userId, displayName: name, birthDate: input.birthDate, country: input.country, locale: p.locale, createdAt: now, status: 'active', gender: input.gender ?? null, avatar: input.avatar ?? null });
    if (p.email) await repo.upsertChannel({ userId, kind: 'email', value: p.email, verifiedAt: now });
    await repo.linkOAuth(userId, p.p, p.sub);
    await repo.audit({ actorId: userId, action: 'account.created', meta: { channel: 'oauth', provider: p.p } });
    const s = await this.d.auth.openSession(userId, input.device);
    return { ...s, clearPending: `${OAUTH_PENDING_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` };
  }

  // ----- échange du code et lecture de l'identité -----
  private async identity(p: OAuthProvider, code: string, st: StateData, appleUser?: string): Promise<Identity> {
    const { c, e } = this.cfg(p);
    const form = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri(p), client_id: c.clientId });
    if (p === 'apple') form.set('client_secret', appleClientSecret({ ...c.apple!, clientId: c.clientId, now: this.d.clock.now() }));
    else { form.set('client_secret', c.clientSecret!); form.set('code_verifier', st.verifier); }
    const r = await this.http(e.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: form });
    if (!r.ok) throw new Error(`jeton ${r.status}`);
    const tok = await r.json() as { id_token?: string; access_token?: string };

    if (p === 'facebook') {
      if (!tok.access_token) throw new Error('jeton absent');
      const proof = crypto.createHmac('sha256', c.clientSecret!).update(tok.access_token).digest('hex');
      const me = await this.http(`${e.me}?${new URLSearchParams({ fields: 'id,name,email', access_token: tok.access_token, appsecret_proof: proof })}`);
      if (!me.ok) throw new Error(`profil ${me.status}`);
      const u = await me.json() as { id?: string; name?: string; email?: string };
      if (!u.id) throw new Error('profil sans identifiant');
      // Facebook ne transmet que des adresses confirmées, mais on ne s'en sert pas pour rattacher un compte existant.
      return { sub: u.id, email: u.email?.toLowerCase() ?? null, emailVerified: false, name: u.name ?? '' };
    }
    if (!tok.id_token) throw new Error('id_token absent');
    const claims = await verifyIdToken(tok.id_token, { jwksUrl: e.jwks, issuers: e.issuers, audience: c.clientId, nonce: st.nonce, jwks: this.jwks, now: this.d.clock.now() });
    const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : null;
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    let name = typeof claims.given_name === 'string' ? claims.given_name : typeof claims.name === 'string' ? claims.name : '';
    if (p === 'apple' && appleUser) { // Apple n'envoie le nom qu'à la première connexion, hors du jeton
      try { const u = JSON.parse(appleUser) as { name?: { firstName?: string } }; name = u.name?.firstName ?? name; } catch { /* ignoré */ }
    }
    return { sub: String(claims.sub), email, emailVerified: verified, name };
  }
}

import { sessionCookie } from '../core/session.ts';
const sessionCookieFor = (token: string) => sessionCookie(token);
