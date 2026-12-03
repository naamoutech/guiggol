// API HTTP de la Phase 1, sur node:http. Les routes appellent les services de src/app ; NestJS pourra
// reprendre ces routes une à une (mêmes chemins, mêmes réponses) sans toucher aux services.
// Chaque requête : en-têtes de sécurité, taille limitée, CSRF sur les écritures, session vérifiée côté serveur.
import http from 'node:http';
import { AuthService } from '../app/auth.service.ts';
import type { OAuthService } from '../app/oauth.service.ts';
import { CoupleService } from '../app/couple.service.ts';
import { IdentityService } from '../app/identity.service.ts';
import { AppError, type Repo, type Locale } from '../app/ports.ts';
import { checkCsrf } from '../core/csrf.ts';
import { readSessionToken, sessionCookie, clearSessionCookie, offlineMarker } from '../core/session.ts';
import { verificationDueAt, canWriteOrJoin, coupleTrial, ALL_AVATARS } from '../../../../packages/shared/src/identity.ts';
import { v, type Schema } from './validate.ts';
import { isRedirect, type Phase2Route } from './phase2-routes.ts';
import { COUNTRY_CODES } from '../../../../packages/shared/src/countries.ts';
import { LocalStore, type ObjectStore } from '../infra/storage.ts';
import type { BillingService } from '../app/billing.service.ts';

export interface HttpDeps { repo: Repo; auth: AuthService; oauth: OAuthService; couple: CoupleService; identity: IdentityService; certificationOpen?: boolean; allowedOrigins: string[]; trustProxy: boolean; clock: { now(): Date }; phase2?: Phase2Route[]; store?: ObjectStore; billing?: BillingService }

const MAX_BODY = 16 * 1024;
export const SECURITY_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=63072000; includeSubDomains',
  'cross-origin-resource-policy': 'same-site',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};

const country = v.oneOf(COUNTRY_CODES);
const gender = v.opt(v.oneOf(['male', 'female'] as const));
const avatar = v.opt(v.oneOf(ALL_AVATARS));
const locale = v.oneOf(['fr', 'en', 'zh'] as const);
const identifier = v.str(3, 254);
export const S = {
  signup: v.obj({ identifier, country, displayName: v.str(1, 60), birthDate: v.date(), password: v.str(8, 200), locale, acceptedTerms: v.bool(), gender, avatar }),
  verify: v.obj({ identifier, country, code: v.digits(6), device: v.opt(v.str(0, 120)) }),
  resend: v.obj({ identifier, country, locale }),
  login: v.obj({ identifier, country, password: v.str(1, 200), device: v.opt(v.str(0, 120)) }),
  couple: v.obj({ since: v.opt(v.date()) }),
  join: v.obj({ token: v.token(32, 64) }),
  recoverStart: v.obj({ identifier, country, locale }),
  recoverFinish: v.obj({ identifier, country, code: v.digits(6), password: v.str(8, 200), device: v.opt(v.str(0, 120)) }),
  channelStart: v.obj({ identifier, country }),
  channelConfirm: v.obj({ identifier, country, code: v.digits(6) }),
  oauthAppStart: v.obj({ provider: v.oneOf(['google', 'facebook', 'apple'] as const), locale }),
  oauthAppFinish: v.obj({ h: v.str(40, 4000) }),
  oauthComplete: v.obj({ displayName: v.str(1, 60), birthDate: v.date(), country, acceptedTerms: v.bool(), device: v.opt(v.str(0, 120)), gender, avatar }),
};
export const OAUTH_PROVIDERS = ['google', 'facebook', 'apple'] as const;
/** Seule route acceptée sans en-tête CSRF ni JSON : le retour d'Apple (POST d'un autre site) ; protégée par le state signé. */
export const APPLE_CALLBACK = '/api/auth/oauth/apple/callback';
/** Notifications de Paddle (serveur à serveur) : ni cookie ni CSRF ; protégées par la signature HMAC du corps brut. */
export const PADDLE_WEBHOOK = '/api/billing/paddle/webhook';
export const WEBHOOK_MAX_BODY = 256 * 1024;
const HANDLED = Symbol('handled');

type Ctx = { req: http.IncomingMessage; res: http.ServerResponse; ip: string; body: unknown; params: string[] };
type Handler = (c: Ctx) => Promise<unknown>;

export function createHandler(d: HttpDeps) {
  const user = async (c: Ctx) => d.auth.authenticate(readSessionToken(c.req.headers.cookie));
  const body = <T>(c: Ctx, s: Schema<T>) => s(c.body, 'body');
  const device = (c: Ctx, given?: string) => (given || String(c.req.headers['user-agent'] ?? 'Appareil')).slice(0, 120);

  const routes: [string, RegExp, Handler][] = [
    ['GET', /^\/api\/health$/, async () => ({ ok: true })],

    ['POST', /^\/api\/auth\/signup$/, async c => d.auth.startSignup({ ...body(c, S.signup), ip: c.ip })],
    ['POST', /^\/api\/auth\/resend$/, async c => {
      const b = body(c, S.resend);
      const ch = await d.repo.findChannel((await import('../app/auth.service.ts')).normalizeIdentifier(b.identifier, b.country).value);
      if (ch && !ch.verifiedAt) await d.auth.sendCode(ch.kind, ch.value, 'signup', b.locale, c.ip);
      return { status: 'code_sent' }; // même réponse dans tous les cas
    }],
    ['POST', /^\/api\/auth\/verify$/, async c => {
      const b = body(c, S.verify);
      const s = await d.auth.verifySignup({ identifier: b.identifier, country: b.country, code: b.code, device: device(c, b.device) });
      c.res.setHeader('set-cookie', sessionCookie(s.token));
      return { userId: s.userId, offline: offlineMarker(s.userId, d.clock.now()) };
    }],
    ['POST', /^\/api\/auth\/login$/, async c => {
      const b = body(c, S.login);
      const s = await d.auth.login({ identifier: b.identifier, country: b.country, password: b.password, device: device(c, b.device), ip: c.ip });
      c.res.setHeader('set-cookie', sessionCookie(s.token));
      return { userId: s.userId, offline: offlineMarker(s.userId, d.clock.now()) };
    }],
    ['POST', /^\/api\/auth\/recover\/start$/, async c => d.auth.startRecovery({ ...body(c, S.recoverStart), ip: c.ip })],
    ['POST', /^\/api\/auth\/recover\/finish$/, async c => {
      const b = body(c, S.recoverFinish);
      const s = await d.auth.finishRecovery({ identifier: b.identifier, country: b.country, code: b.code, password: b.password, device: device(c, b.device) });
      c.res.setHeader('set-cookie', sessionCookie(s.token));
      return { userId: s.userId, offline: offlineMarker(s.userId, d.clock.now()) };
    }],
    ['GET', /^\/api\/auth\/oauth\/providers$/, async () => ({ providers: d.oauth.providers(), whatsapp: d.auth.whatsappEnabled })],
    ['GET', /^\/api\/auth\/oauth\/(google|facebook|apple)\/start$/, async c => {
      const sp = new URL(c.req.url ?? '/', 'http://x').searchParams; const l = sp.get('locale');
      const r = d.oauth.start(c.params[0] as 'google', l === 'en' || l === 'zh' ? l : 'fr', sp.get('app'));
      c.res.statusCode = 302; c.res.setHeader('location', r.location); c.res.setHeader('set-cookie', r.cookie); c.res.end(); return HANDLED;
    }],
    ['GET', /^\/api\/auth\/oauth\/(google|facebook)\/callback$/, async c => {
      const q = Object.fromEntries(new URL(c.req.url ?? '/', 'http://x').searchParams);
      const r = await d.oauth.callback(c.params[0] as 'google', q, c.req.headers.cookie, device(c));
      c.res.statusCode = 302; c.res.setHeader('location', r.location); c.res.setHeader('set-cookie', r.cookies); c.res.end(); return HANDLED;
    }],
    ['POST', /^\/api\/auth\/oauth\/apple\/callback$/, async c => {
      const r = await d.oauth.callback('apple', c.body as Record<string, string>, c.req.headers.cookie, device(c));
      c.res.statusCode = 302; c.res.setHeader('location', r.location); c.res.setHeader('set-cookie', r.cookies); c.res.end(); return HANDLED;
    }],
    ['POST', /^\/api\/auth\/oauth\/app\/start$/, async c => {
      const b = body(c, S.oauthAppStart); const r = d.oauth.appStart(b.provider, b.locale);
      c.res.setHeader('set-cookie', r.cookie); return { url: r.url };
    }],
    ['POST', /^\/api\/auth\/oauth\/app\/finish$/, async c => {
      const r = d.oauth.appFinish(body(c, S.oauthAppFinish).h, c.req.headers.cookie);
      c.res.setHeader('set-cookie', r.cookies); return { next: r.next };
    }],
    ['GET', /^\/api\/auth\/oauth\/pending$/, async c => d.oauth.pending(c.req.headers.cookie)],
    ['POST', /^\/api\/auth\/oauth\/complete$/, async c => {
      const b = body(c, S.oauthComplete);
      const s = await d.oauth.complete({ gender: b.gender, avatar: b.avatar, displayName: b.displayName, birthDate: b.birthDate, country: b.country, acceptedTerms: b.acceptedTerms, device: device(c, b.device) }, c.req.headers.cookie);
      c.res.setHeader('set-cookie', [sessionCookie(s.token), s.clearPending]);
      return { userId: s.userId, offline: offlineMarker(s.userId, d.clock.now()) };
    }],
    ['POST', /^\/api\/auth\/logout$/, async c => {
      const u = await user(c).catch(() => null);
      if (u) await d.auth.revoke(u.userId, u.sessionId);
      c.res.setHeader('set-cookie', clearSessionCookie());
      return { ok: true };
    }],

    ['GET', /^\/api\/me$/, async c => {
      const u = await user(c);
      const me = await d.repo.getUser(u.userId);
      if (!me) throw new AppError('unauthenticated', 401);
      const verified = await d.identity.isVerified(u.userId);
      const m = await d.repo.activeMembership(u.userId);
      const members = m ? await d.repo.activeMembers(m.coupleId) : [];
      const partnerId = members.find(x => x.userId !== u.userId)?.userId;
      const partner = partnerId ? await d.repo.getUser(partnerId) : null;
      return {
        id: me.id, displayName: me.displayName, locale: me.locale, country: me.country, gender: me.gender ?? null, avatar: me.avatar ?? null,
        certification: { verified, deadline: verificationDueAt(me.createdAt).toISOString(), open: d.certificationOpen ?? true, canWrite: !(d.certificationOpen ?? true) || canWriteOrJoin(verified, me.createdAt, d.clock.now()) },
        trial: coupleTrial([me.createdAt, ...(partner ? [partner.createdAt] : [])], d.clock.now()),
        couple: m ? { id: m.coupleId, role: m.role, partner: partner ? { displayName: partner.displayName, gender: partner.gender ?? null, avatar: partner.avatar ?? null } : null } : null,
      };
    }],
    ['GET', /^\/api\/sessions$/, async c => {
      const u = await user(c);
      return (await d.repo.sessionsOf(u.userId)).filter(s => !s.revokedAt && s.expiresAt > d.clock.now())
        .map(s => ({ id: s.id, device: s.device, createdAt: s.createdAt, current: s.id === u.sessionId }));
    }],
    ['DELETE', /^\/api\/sessions\/([0-9a-f-]{36})$/, async c => { const u = await user(c); await d.auth.revoke(u.userId, c.params[0]!); return { ok: true }; }],

    ['GET', /^\/api\/account\/channels$/, async c => { const u = await user(c); return d.auth.channels(u.userId); }],
    ['POST', /^\/api\/account\/channel\/start$/, async c => { const u = await user(c); return d.auth.startChannelChange({ userId: u.userId, ...body(c, S.channelStart), ip: c.ip }); }],
    ['POST', /^\/api\/account\/channel\/confirm$/, async c => { const u = await user(c); return d.auth.confirmChannelChange({ userId: u.userId, ...body(c, S.channelConfirm) }); }],
    ['POST', /^\/api\/couple$/, async c => { const u = await user(c); return d.couple.createCouple(u.userId, body(c, S.couple).since ?? null); }],
    ['POST', /^\/api\/couple\/invitations$/, async c => { const u = await user(c); return d.couple.invite(u.userId); }],
    ['POST', /^\/api\/couple\/join$/, async c => { const u = await user(c); return d.couple.accept(u.userId, body(c, S.join).token); }],
    // Phase 2 : même table de routes que NestJS (src/http/phase2-routes.ts).
    ...(d.phase2 ?? []).map(([m, re, h]): [string, RegExp, Handler] => [m, re, async c => {
      const u = await user(c);
      const out = await h({ userId: u.userId, sessionId: u.sessionId, body: c.body, params: c.params, setHeader: (k, val) => c.res.setHeader(k, val) });
      if (isRedirect(out)) { c.res.statusCode = 302; c.res.setHeader('location', out.redirect); c.res.end(); return HANDLED; }
      return out;
    }]),
  ];

  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    for (const [k, val] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, val);
    const origin = req.headers.origin;
    if (origin && d.allowedOrigins.includes(origin)) {
      res.setHeader('access-control-allow-origin', origin); res.setHeader('access-control-allow-credentials', 'true'); res.setHeader('vary', 'Origin');
    }
    const send = (status: number, payload: unknown) => { res.statusCode = status; res.end(JSON.stringify(payload)); };
    try {
      // Stockage local (développement) : URL signées, comme R2 ; ni CSRF ni JSON (la signature protège).
      if (d.store instanceof LocalStore && await d.store.handle(req, res)) return;
      if (req.method === 'OPTIONS') {
        res.setHeader('access-control-allow-methods', 'GET, POST, DELETE'); res.setHeader('access-control-allow-headers', 'content-type, x-guiggol-request');
        res.setHeader('access-control-max-age', '600'); res.statusCode = 204; return res.end();
      }
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === PADDLE_WEBHOOK && d.billing) {
        if (req.method !== 'POST') return send(405, { error: 'method_not_allowed' });
        const sig = req.headers['paddle-signature'];
        return send(200, await d.billing.paddleWebhook(await readBody(req, WEBHOOK_MAX_BODY), typeof sig === 'string' ? sig : undefined));
      }
      let match: { h: Handler; params: string[] } | null = null; let pathKnown = false;
      for (const [m, re, h] of routes) { const r = re.exec(url.pathname); if (r) { pathKnown = true; if (m === req.method) { match = { h, params: r.slice(1) }; break; } } }
      if (!match) return send(pathKnown ? 405 : 404, { error: pathKnown ? 'method_not_allowed' : 'not_found' });

      const appleCallback = req.method === 'POST' && url.pathname === APPLE_CALLBACK;
      const csrf = appleCallback ? 'ok' : checkCsrf({ method: req.method ?? 'GET', origin, headers: { 'x-guiggol-request': req.headers['x-guiggol-request'] as string | undefined } }, d.allowedOrigins);
      if (csrf !== 'ok') return send(403, { error: 'csrf', detail: csrf });

      let parsed: unknown = undefined;
      if (req.method === 'POST') {
        const type = String(req.headers['content-type'] ?? '');
        if (appleCallback && type.startsWith('application/x-www-form-urlencoded')) parsed = Object.fromEntries(new URLSearchParams(await readBody(req)));
        else {
          if (!type.startsWith('application/json')) return send(415, { error: 'json_required' });
          const raw = await readBody(req);
          try { parsed = raw.length ? JSON.parse(raw) : {}; } catch { return send(400, { error: 'invalid_json' }); }
        }
      }
      const ip = clientIp(req, d.trustProxy);
      const out = await match.h({ req, res, ip, body: parsed, params: match.params });
      if (out === HANDLED) return;
      return send(200, out);
    } catch (e) {
      if (e instanceof AppError) return send(e.status, { error: e.code });
      if (e instanceof BodyTooLarge) return send(413, { error: 'too_large' });
      console.error('[api] erreur interne', e instanceof Error ? e.message : e); // jamais le contenu de la requête dans les journaux
      return send(500, { error: 'internal' });
    }
  };
}

class BodyTooLarge extends Error {}
function readBody(req: http.IncomingMessage, max = MAX_BODY): Promise<string> {
  return new Promise((ok, ko) => {
    const chunks: Buffer[] = []; let n = 0;
    req.on('data', (c: Buffer) => { n += c.length; if (n > max) { ko(new BodyTooLarge()); req.destroy(); } else chunks.push(c); });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', ko);
  });
}

/** Derrière Cloudflare, l'adresse réelle est dans CF-Connecting-IP ; sinon l'adresse de la connexion. */
export function clientIp(req: http.IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) { const cf = req.headers['cf-connecting-ip']; if (typeof cf === 'string' && cf.length <= 45) return cf; }
  return req.socket.remoteAddress ?? 'inconnue';
}

export type { Locale };
