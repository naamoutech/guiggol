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
import { verificationDueAt, canWriteOrJoin } from '../../../../packages/shared/src/identity.ts';
import { S, SECURITY_HEADERS, clientIp } from '../http/server.ts';
import type { Schema } from '../http/validate.ts';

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

const parse = <T>(s: Schema<T>, body: unknown) => s(body ?? {}, 'body');
const ip = (app: App, req: Request) => clientIp(req, app.trustProxy);
const device = (req: Request, given?: string) => (given || String(req.headers['user-agent'] ?? 'Appareil')).slice(0, 120);

@Controller('api')
class HealthController {
  @Get('health') health() { return { ok: true }; }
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
      id: me.id, displayName: me.displayName, locale: me.locale, country: me.country,
      certification: { verified, deadline: verificationDueAt(me.createdAt).toISOString(), canWrite: canWriteOrJoin(verified, me.createdAt, clock.now()) },
      couple: m ? { id: m.coupleId, role: m.role, partner: partner ? { displayName: partner.displayName } : null } : null,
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
    return { module: AppModule, controllers: [HealthController, AuthController, AccountController], providers: [{ provide: APP, useValue: app }, SessionGuard, SecurityMiddleware] };
  }
  configure(consumer: MiddlewareConsumer) { consumer.apply(SecurityMiddleware).forRoutes('*'); }
}
