// API NestJS (D-00x) : mêmes routes, mêmes réponses que src/http/server.ts, mêmes services.
// Injection par jeton explicite (@Inject(APP)) : fonctionne sans métadonnées de types (tsx/esbuild).
import 'reflect-metadata';
import {
  Module, Controller, Get, Post, Delete, Body, Param, Req, Res, Inject, UseGuards, HttpCode,
  Catch, type ArgumentsHost, type ExceptionFilter, type CanActivate, type ExecutionContext, Injectable,
  type DynamicModule, type NestMiddleware, type MiddlewareConsumer, type NestModule, HttpException,
} from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import type { App } from '../compose.ts';
import { AppError } from '../app/ports.ts';
import { normalizeIdentifier } from '../app/auth.service.ts';
import { checkCsrf } from '../core/csrf.ts';
import { readSessionToken, sessionCookie, clearSessionCookie, offlineMarker } from '../core/session.ts';
import { verificationDueAt, canWriteOrJoin, coupleTrial } from '../../../../packages/shared/src/identity.ts';
import { S, SECURITY_HEADERS, clientIp, APPLE_CALLBACK, PADDLE_WEBHOOK } from '../http/server.ts';
import { Query } from '@nestjs/common';
import type { Schema } from '../http/validate.ts';
import { matchPhase2, isRedirect } from '../http/phase2-routes.ts';

export const APP = Symbol('APP');
type Authed = Request & { auth: { userId: string; sessionId: string } };

/** Toute erreur devient { error: code } ; jamais de détail interne ni de contenu dans les journaux. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (e instanceof AppError) return res.status(e.status).json({ error: e.code });
    if (e instanceof HttpException) {
      const s = e.getStatus();
      return res.status(s).json({ error: s === 404 ? 'not_found' : s === 413 ? 'too_large' : s === 400 ? 'invalid_json' : 'error' });
    }
    if ((e as { type?: string })?.type === 'entity.too.large') return res.status(413).json({ error: 'too_large' });
    if ((e as { type?: string })?.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
    console.error('[api] erreur interne', e instanceof Error ? e.message : e);
    return res.status(500).json({ error: 'internal' });
  }
}

@Injectable()
class SecurityMiddleware implements NestMiddleware {
  constructor(@Inject(APP) private app: App) {}
  use(req: Request, res: Response, next: NextFunction) {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    const origin = req.headers.origin;
    if (origin && this.app.allowedOrigins.includes(origin)) {
      res.setHeader('access-control-allow-origin', origin); res.setHeader('access-control-allow-credentials', 'true'); res.setHeader('vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('access-control-allow-methods', 'GET, POST, DELETE'); res.setHeader('access-control-allow-headers', 'content-type, x-guiggol-request');
      res.setHeader('access-control-max-age', '600'); res.status(204).end(); return;
    }
    const appleCallback = req.method === 'POST' && req.originalUrl.split('?')[0] === APPLE_CALLBACK; // POST d'Apple : protégé par le state signé
    if (appleCallback) { next(); return; }
    if (req.originalUrl.split('?')[0] === PADDLE_WEBHOOK) { next(); return; } // Paddle : signature HMAC vérifiée par le service
    const csrf = checkCsrf({ method: req.method, origin, headers: { 'x-guiggol-request': req.headers['x-guiggol-request'] as string | undefined } }, this.app.allowedOrigins);
    if (csrf !== 'ok') { res.status(403).json({ error: 'csrf', detail: csrf }); return; }
    if (req.method === 'POST' && !String(req.headers['content-type'] ?? '').startsWith('application/json')) { res.status(415).json({ error: 'json_required' }); return; }
    next();
  }
}

@Injectable()
class SessionGuard implements CanActivate {
  constructor(@Inject(APP) private app: App) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Authed>();
    req.auth = await this.app.auth.authenticate(readSessionToken(req.headers.cookie));
    return true;
  }
}

/** Routes de la Phase 2 : la même table que le serveur node:http (src/http/phase2-routes.ts). */
@Injectable()
class Phase2Middleware implements NestMiddleware {
  constructor(@Inject(APP) private app: App) {}
  async use(req: Request, res: Response, next: NextFunction) {
    const path = req.originalUrl.split('?')[0]!;
    const m = matchPhase2(this.app.phase2, req.method, path);
    if (!m.handler) { if (m.pathKnown) { res.status(405).json({ error: 'method_not_allowed' }); return; } next(); return; }
    try {
      const u = await this.app.auth.authenticate(readSessionToken(req.headers.cookie));
      const out = await m.handler({ userId: u.userId, sessionId: u.sessionId, body: req.body, params: m.params, setHeader: (k, v) => { res.setHeader(k, v); } });
      if (isRedirect(out)) { res.redirect(302, out.redirect); return; }
      res.status(200).json(out);
    } catch (e) { new ErrorFilter().catch(e, { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost); }
  }
}

const parse = <T>(s: Schema<T>, body: unknown) => s(body ?? {}, 'body');
const ip = (app: App, req: Request) => clientIp(req, app.trustProxy);
const device = (req: Request, given?: string) => (given || String(req.headers['user-agent'] ?? 'Appareil')).slice(0, 120);

@Controller('api')
class HealthController {
  @Get('health') health() { return { ok: true }; }
}

/** Notifications signées de Paddle : corps brut gardé par createNestApp (la signature porte sur l'octet près). */
@Controller('api/billing/paddle')
class PaddleController {
  constructor(@Inject(APP) private app: App) {}
  @Post('webhook') @HttpCode(200)
  hook(@Req() req: Request) {
    const raw = Buffer.isBuffer(req.body) ? (req.body as Buffer).toString('utf8') : '';
    const sig = req.headers['paddle-signature'];
    return this.app.billing.paddleWebhook(raw, typeof sig === 'string' ? sig : undefined);
  }
}

@Controller('api/auth')
class AuthController {
  constructor(@Inject(APP) private app: App) {}

  @Post('signup') @HttpCode(200)
  signup(@Body() b: unknown, @Req() req: Request) { return this.app.auth.startSignup({ ...parse(S.signup, b), ip: ip(this.app, req) }); }

  @Post('resend') @HttpCode(200)
  async resend(@Body() body: unknown, @Req() req: Request) {
    const b = parse(S.resend, body);
    const ch = await this.app.repo.findChannel(normalizeIdentifier(b.identifier, b.country).value);
    if (ch && !ch.verifiedAt) await this.app.auth.sendCode(ch.kind, ch.value, 'signup', b.locale, ip(this.app, req));
    return { status: 'code_sent' };
  }

  @Post('verify') @HttpCode(200)
  async verify(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const b = parse(S.verify, body);
    const s = await this.app.auth.verifySignup({ identifier: b.identifier, country: b.country, code: b.code, device: device(req, b.device) });
    res.setHeader('set-cookie', sessionCookie(s.token));
    return { userId: s.userId, offline: offlineMarker(s.userId, this.app.clock.now()) };
  }

  @Post('login') @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const b = parse(S.login, body);
    const s = await this.app.auth.login({ identifier: b.identifier, country: b.country, password: b.password, device: device(req, b.device), ip: ip(this.app, req) });
    res.setHeader('set-cookie', sessionCookie(s.token));
    return { userId: s.userId, offline: offlineMarker(s.userId, this.app.clock.now()) };
  }

  @Post('recover/start') @HttpCode(200)
  recoverStart(@Body() b: unknown, @Req() req: Request) { return this.app.auth.startRecovery({ ...parse(S.recoverStart, b), ip: ip(this.app, req) }); }

  @Post('recover/finish') @HttpCode(200)
  async recoverFinish(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const b = parse(S.recoverFinish, body);
    const s = await this.app.auth.finishRecovery({ identifier: b.identifier, country: b.country, code: b.code, password: b.password, device: device(req, b.device) });
    res.setHeader('set-cookie', sessionCookie(s.token));
    return { userId: s.userId, offline: offlineMarker(s.userId, this.app.clock.now()) };
  }

  @Post('logout') @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const u = await this.app.auth.authenticate(readSessionToken(req.headers.cookie)).catch(() => null);
    if (u) await this.app.auth.revoke(u.userId, u.sessionId);
    res.setHeader('set-cookie', clearSessionCookie());
    return { ok: true };
  }
}

@Controller('api/auth/oauth')
class OAuthController {
  constructor(@Inject(APP) private app: App) {}
  private go(res: Response, r: { location: string; cookies?: string[]; cookie?: string }) {
    res.setHeader('set-cookie', r.cookies ?? [r.cookie!]); res.redirect(302, r.location);
  }

  @Get('providers') providers() { return { providers: this.app.oauth.providers(), whatsapp: this.app.auth.whatsappEnabled }; }

  @Get(':p/start')
  start(@Param('p') p: string, @Query('locale') l: string | undefined, @Query('app') app: string | undefined, @Res() res: Response) {
    if (!['google', 'facebook', 'apple'].includes(p)) throw new AppError('not_found', 404);
    this.go(res, this.app.oauth.start(p as 'google', l === 'en' || l === 'zh' ? l : 'fr', typeof app === 'string' ? app : null));
  }

  // Appli native (D-087) : connexion dans le navigateur du téléphone, puis retour dans l'appli.
  @Post('app/start') @HttpCode(200)
  appStart(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const b = parse(S.oauthAppStart, body); const r = this.app.oauth.appStart(b.provider, b.locale);
    res.setHeader('set-cookie', r.cookie); return { url: r.url };
  }

  @Post('app/finish') @HttpCode(200)
  appFinish(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = this.app.oauth.appFinish(parse(S.oauthAppFinish, body).h, req.headers.cookie);
    res.setHeader('set-cookie', r.cookies); return { next: r.next };
  }

  @Get(':p/callback')
  async callback(@Param('p') p: string, @Query() q: Record<string, string>, @Req() req: Request, @Res() res: Response) {
    if (p !== 'google' && p !== 'facebook') throw new AppError('not_found', 404);
    this.go(res, await this.app.oauth.callback(p, q, req.headers.cookie, device(req)));
  }

  @Post('apple/callback')
  async apple(@Body() b: Record<string, string>, @Req() req: Request, @Res() res: Response) {
    this.go(res, await this.app.oauth.callback('apple', b ?? {}, req.headers.cookie, device(req)));
  }

  @Get('pending') pending(@Req() req: Request) { return this.app.oauth.pending(req.headers.cookie); }

  @Post('complete') @HttpCode(200)
  async complete(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const b = parse(S.oauthComplete, body);
    const s = await this.app.oauth.complete({ gender: b.gender, avatar: b.avatar, displayName: b.displayName, birthDate: b.birthDate, country: b.country, acceptedTerms: b.acceptedTerms, device: device(req, b.device) }, req.headers.cookie);
    res.setHeader('set-cookie', [sessionCookie(s.token), s.clearPending]);
    return { userId: s.userId, offline: offlineMarker(s.userId, this.app.clock.now()) };
  }
}

@Controller('api') @UseGuards(SessionGuard)
class AccountController {
  constructor(@Inject(APP) private app: App) {}

  @Get('me')
  async me(@Req() req: Authed) {
    const { repo, identity, clock } = this.app; const uid = req.auth.userId;
    const me = await repo.getUser(uid);
    if (!me) throw new AppError('unauthenticated', 401);
    const verified = await identity.isVerified(uid);
    const m = await repo.activeMembership(uid);
    const partnerId = m ? (await repo.activeMembers(m.coupleId)).find(x => x.userId !== uid)?.userId : undefined;
    const partner = partnerId ? await repo.getUser(partnerId) : null;
    return {
      id: me.id, displayName: me.displayName, locale: me.locale, country: me.country, gender: me.gender ?? null, avatar: me.avatar ?? null,
      certification: { verified, deadline: verificationDueAt(me.createdAt).toISOString(), open: this.app.certificationOpen, canWrite: !this.app.certificationOpen || canWriteOrJoin(verified, me.createdAt, clock.now()) },
      trial: coupleTrial([me.createdAt, ...(partner ? [partner.createdAt] : [])], clock.now()),
      couple: m ? { id: m.coupleId, role: m.role, partner: partner ? { displayName: partner.displayName, gender: partner.gender ?? null, avatar: partner.avatar ?? null } : null } : null,
    };
  }

  @Get('sessions')
  async sessions(@Req() req: Authed) {
    const now = this.app.clock.now();
    return (await this.app.repo.sessionsOf(req.auth.userId)).filter(s => !s.revokedAt && s.expiresAt > now)
      .map(s => ({ id: s.id, device: s.device, createdAt: s.createdAt, current: s.id === req.auth.sessionId }));
  }

  @Delete('sessions/:id')
  async revoke(@Req() req: Authed, @Param('id') id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new AppError('not_found', 404);
    await this.app.auth.revoke(req.auth.userId, id); return { ok: true };
  }

  @Get('account/channels')
  channels(@Req() req: Authed) { return this.app.auth.channels(req.auth.userId); }

  @Post('account/channel/start') @HttpCode(200)
  channelStart(@Req() req: Authed, @Body() b: unknown) { return this.app.auth.startChannelChange({ userId: req.auth.userId, ...parse(S.channelStart, b), ip: ip(this.app, req) }); }

  @Post('account/channel/confirm') @HttpCode(200)
  channelConfirm(@Req() req: Authed, @Body() b: unknown) { return this.app.auth.confirmChannelChange({ userId: req.auth.userId, ...parse(S.channelConfirm, b) }); }

  @Post('couple') @HttpCode(200)
  createCouple(@Req() req: Authed, @Body() b: unknown) { return this.app.couple.createCouple(req.auth.userId, parse(S.couple, b).since ?? null); }

  @Post('couple/invitations') @HttpCode(200)
  invite(@Req() req: Authed) { return this.app.couple.invite(req.auth.userId); }

  @Post('couple/join') @HttpCode(200)
  join(@Req() req: Authed, @Body() b: unknown) { return this.app.couple.accept(req.auth.userId, parse(S.join, b).token); }
}

@Module({})
export class AppModule implements NestModule {
  static with(app: App): DynamicModule {
    return { module: AppModule, controllers: [HealthController, PaddleController, AuthController, OAuthController, AccountController], providers: [{ provide: APP, useValue: app }, SessionGuard, SecurityMiddleware, Phase2Middleware] };
  }
  configure(consumer: MiddlewareConsumer) { consumer.apply(SecurityMiddleware, Phase2Middleware).forRoutes('*'); }
}
