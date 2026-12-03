// Routes de la Phase 2 (souvenirs, confidentialité, compte), écrites une seule fois et montées à l'identique
// dans le serveur NestJS et dans le serveur node:http de secours. Toutes exigent une session valide.
import { AppError } from '../app/ports.ts';
import type { MemoriesService } from '../app/memories.service.ts';
import type { LifecycleService } from '../app/lifecycle.service.ts';
import type { ChatService } from '../app/chat.service.ts';
import type { PulseService } from '../app/pulse.service.ts';
import type { PrefsService } from '../app/prefs.service.ts';
import type { PushService } from '../app/push.service.ts';
import type { TogetherService } from '../app/together.service.ts';
import type { TasksService } from '../app/tasks.service.ts';
import type { BillingService } from '../app/billing.service.ts';
import { REASONS, STAGES, type CercleService } from '../app/cercle.service.ts';
import { THEMES } from '../../../../packages/shared/src/cercle.ts';
import { ALL_AVATARS } from '../../../../packages/shared/src/identity.ts';
import { clearSessionCookie } from '../core/session.ts';
import { v, type Schema } from './validate.ts';

export interface Phase2Deps { memories: MemoriesService; lifecycle: LifecycleService; chat?: ChatService; pulse?: PulseService; prefs?: PrefsService; cercle?: CercleService; push?: PushService; together?: TogetherService; tasks?: TasksService; billing?: BillingService; cercleInterest?: (userId: string) => Promise<unknown> }
export interface RouteCtx { userId: string; sessionId: string; body: unknown; params: string[]; setHeader(name: string, value: string | string[]): void }
export type RouteResult = unknown | { redirect: string };
export type Phase2Route = [method: 'GET' | 'POST' | 'DELETE', path: RegExp, handler: (c: RouteCtx) => Promise<RouteResult>];

const UUID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const visibility = v.oneOf(['personal', 'couple'] as const);
const photo = v.obj({ type: v.oneOf(['image/jpeg', 'image/png', 'image/webp'] as const), size: v.int(1, 15 * 1024 * 1024), sha256: v.hex(64) });
export const S2 = {
  create: v.obj({ title: v.str(1, 200), note: v.opt(v.str(0, 2000)), takenOn: v.opt(v.date()), visibility, photo: v.opt(photo) }),
  update: v.obj({ title: v.str(1, 200), note: v.opt(v.str(0, 2000)), takenOn: v.opt(v.date()), version: v.int(1, 1_000_000) }),
  deleteAccount: v.obj({ word: v.str(1, 40), password: v.opt(v.str(1, 200)) }),
  send: v.obj({ clientId: (x: unknown, p: string) => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), body: v.str(1, 4000) }),
  voice: v.obj({ clientId: (x: unknown, p: string) => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), mime: v.oneOf(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac'] as const), size: v.int(1, 3_000_000), sha256: v.hex(64), durationMs: v.int(300, 180_000) }),
  feed: v.obj({ after: v.opt(v.int(0, Number.MAX_SAFE_INTEGER)), before: v.opt(v.int(1, Number.MAX_SAFE_INTEGER)) }),
  read: v.obj({ upto: v.int(1, Number.MAX_SAFE_INTEGER) }),
  prefs: v.obj({ messages: v.opt(v.bool()), reminders: v.opt(v.bool()), news: v.opt(v.bool()), lockPreview: v.opt(v.bool()), readReceipts: v.opt(v.bool()) }),
  look: v.obj({ avatar: (x: unknown, p: string) => x === undefined || x === null || (typeof x === 'string' && ALL_AVATARS.includes(x)) ? x as string | null | undefined : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), gender: v.opt(v.oneOf(['male', 'female'] as const)) }),
  pushSub: v.obj({ endpoint: (x: unknown, p: string) => typeof x === 'string' && /^https:\/\/[^\s]{10,1000}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), p256dh: v.str(20, 200), auth: v.str(8, 100) }),
  pushOff: v.obj({ endpoint: v.str(10, 4200) }),
  pushNative: v.obj({ token: (x: unknown, p: string) => typeof x === 'string' && /^[A-Za-z0-9:_\-.]{20,4096}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), platform: v.oneOf(['android', 'ios'] as const) }),
  tDate: v.obj({ kind: v.oneOf(['together', 'wedding', 'custom'] as const), label: v.opt(v.str(1, 60)), day: v.date(), yearly: v.opt(v.bool()) }),
  task: v.obj({ title: v.str(1, 120), notes: v.opt(v.str(0, 500)), priority: v.opt(v.oneOf(['high', 'medium', 'low'] as const)), assign: v.opt(v.oneOf(['me', 'partner', 'both'] as const)), dueAt: v.opt(v.str(0, 40)), remindMinutes: v.opt((x: unknown, p: string) => x === 0 || x === 10 || x === 60 || x === 1440 ? x as number : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })()) }),
  taskPatch: v.obj({ title: v.opt(v.str(1, 120)), notes: v.opt(v.str(0, 500)), priority: v.opt(v.oneOf(['high', 'medium', 'low'] as const)), assign: v.opt(v.oneOf(['me', 'partner', 'both'] as const)), dueAt: v.opt(v.str(0, 40)), remindMinutes: v.opt((x: unknown, p: string) => x === 0 || x === 10 || x === 60 || x === 1440 ? x as number : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })()), status: v.opt(v.oneOf(['todo', 'doing', 'done'] as const)) }),
  tAnswer: v.obj({ body: v.str(1, 500) }),
  tProject: v.obj({ text: v.str(1, 140) }),
  tCard: v.obj({ clientId: (x: unknown, p: string) => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), template: v.int(1, 50), message: v.str(1, 300) }),
  clear: v.obj({ olderThanDays: v.int(0, 365) }),
  delBatch: v.obj({ scope: v.oneOf(['day', 'week', 'all', 'ids'] as const), since: v.opt(v.str(10, 40)), partner: v.opt(v.bool()), ids: v.opt((x: unknown, p: string) => Array.isArray(x) && x.length <= 500 && x.every(i => typeof i === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(i)) ? x as string[] : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })()) }),
  delDecide: v.obj({ accept: v.bool() }),
  delAck: v.obj({ ok: v.bool() }),
  cArchive: v.obj({ on: v.bool() }),
  cConsent: v.obj({ on: v.bool() }),
  cStage: v.obj({ stage: v.oneOf(STAGES) }),
  cRequest: v.obj({ theme: v.oneOf(THEMES), intro: v.str(1, 280) }),
  cSend: v.obj({ clientId: (x: unknown, p: string) => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), body: v.str(1, 2000), confirm: v.opt(v.bool()) }),
  cFeed: v.obj({ after: v.opt(v.int(0, Number.MAX_SAFE_INTEGER)) }),
  cReport: v.obj({ reason: v.oneOf(REASONS) }),
  // Paiements (D-089)
  omDeclare: v.obj({ amount: v.int(1, 100_000_000), transactionRef: (x: unknown, p: string) => typeof x === 'string' && /^[A-Za-z0-9.\- ]{4,48}$/.test(x) && x.replace(/\s+/g, '').length >= 4 ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), senderPhone: (x: unknown, p: string) => typeof x === 'string' && /^\+[1-9][0-9]{7,14}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), months: v.int(1, 12) }),
  playVerify: v.obj({ purchaseToken: (x: unknown, p: string) => typeof x === 'string' && /^[A-Za-z0-9._\-]{20,4096}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), productId: v.str(1, 100) }),
  payDecide: v.obj({ approve: v.bool(), rate: v.opt((x: unknown, p: string) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 10_000_000 ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })()), reason: v.opt(v.str(1, 300)) }),
  pulse: v.obj({ clientId: (x: unknown, p: string) => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x) ? x : (() => { throw new AppError(`invalid_${p.replace(/^body\./, '')}`); })(), mood: v.opt(v.oneOf(['love', 'miss', 'hug', 'happy', 'proud', 'tired', 'sad', 'sorry', 'thanks', 'goodnight', 'birthday', 'bday_thanks'] as const)) }),
};
const body = <T>(c: RouteCtx, s: Schema<T>) => s(c.body ?? {}, 'body');
const id = (c: RouteCtx) => { const x = c.params[0]; if (!x) throw new AppError('not_found', 404); return x; };

export function phase2Routes(d: Phase2Deps): Phase2Route[] {
  return [
    ['GET', /^\/api\/memories$/, c => d.memories.list(c.userId)],
    ['POST', /^\/api\/memories$/, c => d.memories.create(c.userId, body(c, S2.create))],
    ['GET', /^\/api\/memories\/partner-view$/, c => d.memories.partnerView(c.userId)],
    ['GET', new RegExp(`^/api/memories/${UUID}$`), c => d.memories.get(c.userId, id(c))],
    ['POST', new RegExp(`^/api/memories/${UUID}$`), c => d.memories.update(c.userId, id(c), body(c, S2.update))],
    ['DELETE', new RegExp(`^/api/memories/${UUID}$`), c => d.memories.remove(c.userId, id(c))],
    ['POST', new RegExp(`^/api/memories/${UUID}/upload$`), c => d.memories.resumeUpload(c.userId, id(c))],
    ['POST', new RegExp(`^/api/memories/${UUID}/complete$`), c => d.memories.complete(c.userId, id(c))],
    ['POST', new RegExp(`^/api/memories/${UUID}/share$`), c => d.memories.share(c.userId, id(c))],
    ['POST', new RegExp(`^/api/memories/${UUID}/revoke$`), c => d.memories.revoke(c.userId, id(c))],
    // Lien de quelques minutes vers la photo, après vérification des droits (jamais d'URL publique).
    ['GET', new RegExp(`^/api/memories/${UUID}/photo$`), async c => ({ redirect: await d.memories.photoUrl(c.userId, id(c)) })],

    ...(d.chat ? chatRoutes(d.chat) : []),
    ...(d.cercleInterest ? [['POST', /^\/api\/cercle\/interest$/, (c: RouteCtx) => d.cercleInterest!(c.userId)]] as Phase2Route[] : []),
    ...(d.pulse ? [
      ['POST', /^\/api\/pulse$/, (c: RouteCtx) => { const b = body(c, S2.pulse); return d.pulse!.send(c.userId, b.clientId, b.mood); }],
      ['GET', /^\/api\/pulse$/, (c: RouteCtx) => d.pulse!.status(c.userId)],
      ['POST', /^\/api\/pulse\/seen$/, (c: RouteCtx) => d.pulse!.seen(c.userId)],
    ] as Phase2Route[] : []),

    ...(d.push ? [
      ['GET', /^\/api\/push\/key$/, () => d.push!.key()],
      ['POST', /^\/api\/push\/subscribe$/, (c: RouteCtx) => d.push!.subscribe(c.userId, body(c, S2.pushSub))],
      ['POST', /^\/api\/push\/native$/, (c: RouteCtx) => d.push!.subscribeNative(c.userId, body(c, S2.pushNative).token)],
      ['POST', /^\/api\/push\/unsubscribe$/, (c: RouteCtx) => d.push!.unsubscribe(c.userId, body(c, S2.pushOff).endpoint)],
    ] as Phase2Route[] : []),
    ...(d.tasks ? [
      ['GET', /^\/api\/tasks$/, (c: RouteCtx) => d.tasks!.list(c.userId)],
      ['POST', /^\/api\/tasks$/, (c: RouteCtx) => d.tasks!.create(c.userId, body(c, S2.task))],
      ['POST', new RegExp(`^/api/tasks/${UUID}$`), (c: RouteCtx) => d.tasks!.update(c.userId, id(c), body(c, S2.taskPatch))],
      ['POST', new RegExp(`^/api/tasks/${UUID}/delete$`), (c: RouteCtx) => d.tasks!.remove(c.userId, id(c))],
    ] as Phase2Route[] : []),
    ...(d.billing ? [
      ['GET', /^\/api\/billing$/, (c: RouteCtx) => d.billing!.status(c.userId)],
      ['POST', /^\/api\/billing\/orange-money$/, (c: RouteCtx) => d.billing!.declareOrangeMoney(c.userId, body(c, S2.omDeclare))],
      ['POST', /^\/api\/billing\/card\/checkout$/, (c: RouteCtx) => d.billing!.cardCheckout(c.userId)],
      ['POST', /^\/api\/billing\/google-play\/verify$/, (c: RouteCtx) => d.billing!.verifyPlay(c.userId, body(c, S2.playVerify))],
      ['GET', /^\/api\/admin\/payments\/(pending|approved|rejected)$/, (c: RouteCtx) => d.billing!.listPayments(c.userId, c.params[0] as 'pending')],
      ['POST', new RegExp(`^/api/admin/payments/${UUID}/decide$`), (c: RouteCtx) => d.billing!.decidePayment(c.userId, id(c), body(c, S2.payDecide))],
    ] as Phase2Route[] : []),
    ...(d.together ? [
      ['GET', /^\/api\/together$/, (c: RouteCtx) => d.together!.overview(c.userId)],
      ['POST', /^\/api\/together\/dates$/, (c: RouteCtx) => d.together!.setDate(c.userId, body(c, S2.tDate))],
      ['POST', new RegExp(`^/api/together/dates/${UUID}/delete$`), (c: RouteCtx) => d.together!.deleteDate(c.userId, id(c))],
      ['GET', /^\/api\/daily$/, (c: RouteCtx) => d.together!.daily(c.userId)],
      ['POST', /^\/api\/daily$/, (c: RouteCtx) => d.together!.answer(c.userId, body(c, S2.tAnswer).body)],
      ['GET', /^\/api\/cards$/, (c: RouteCtx) => d.together!.cards(c.userId)],
      ['POST', /^\/api\/cards$/, (c: RouteCtx) => d.together!.sendCard(c.userId, body(c, S2.tCard))],
      ['POST', new RegExp(`^/api/cards/${UUID}/delete$`), (c: RouteCtx) => d.together!.deleteCard(c.userId, id(c))],
      ['GET', /^\/api\/projects$/, (c: RouteCtx) => d.together!.projects(c.userId)],
      ['POST', /^\/api\/projects$/, (c: RouteCtx) => d.together!.addProject(c.userId, body(c, S2.tProject).text)],
      ['POST', new RegExp(`^/api/projects/${UUID}/toggle$`), (c: RouteCtx) => d.together!.toggleProject(c.userId, id(c))],
      ['POST', new RegExp(`^/api/projects/${UUID}/delete$`), (c: RouteCtx) => d.together!.deleteProject(c.userId, id(c))],
    ] as Phase2Route[] : []),
    ...(d.cercle ? cercleRoutes(d.cercle) : []),
    ...(d.prefs ? [
      ['GET', /^\/api\/account\/settings$/, (c: RouteCtx) => d.prefs!.settings(c.userId)],
      ['POST', /^\/api\/account\/look$/, (c: RouteCtx) => d.prefs!.setLook(c.userId, body(c, S2.look))],
      ['POST', /^\/api\/account\/prefs$/, (c: RouteCtx) => d.prefs!.set(c.userId, body(c, S2.prefs))],
    ] as Phase2Route[] : []),

    ['POST', /^\/api\/couple\/leave$/, c => d.lifecycle.leaveCouple(c.userId)],
    ['GET', /^\/api\/account\/export$/, async c => {
      c.setHeader('content-disposition', 'attachment; filename="guiggol-export.json"');
      return d.lifecycle.export(c.userId);
    }],
    ['POST', /^\/api\/account\/delete$/, async c => {
      const r = await d.lifecycle.deleteAccount(c.userId, c.sessionId, body(c, S2.deleteAccount));
      c.setHeader('set-cookie', clearSessionCookie());
      return r;
    }],
  ];
}

function chatRoutes(chat: ChatService): Phase2Route[] {
  return [
    ['POST', /^\/api\/messages$/, c => { const b = body(c, S2.send); return chat.send(c.userId, b.clientId, b.body); }],
    ['POST', /^\/api\/messages\/feed$/, c => chat.feed(c.userId, body(c, S2.feed))],
    ['POST', /^\/api\/messages\/read$/, c => chat.read(c.userId, body(c, S2.read).upto)],
    ['POST', /^\/api\/messages\/delete$/, c => chat.deleteBatch(c.userId, body(c, S2.delBatch))],
    ['POST', new RegExp(`^/api/messages/delete-events/${UUID}$`), c => chat.ackDeleteEvent(c.userId, id(c), body(c, S2.delAck).ok)],
    ['POST', new RegExp(`^/api/messages/delete-requests/${UUID}$`), c => chat.decideDelete(c.userId, id(c), body(c, S2.delDecide).accept)],
    ['POST', /^\/api\/messages\/clear$/, c => chat.clear(c.userId, body(c, S2.clear).olderThanDays)],
    ['GET', /^\/api\/messages\/archive$/, c => chat.archive(c.userId)],
    ['POST', new RegExp(`^/api/messages/${UUID}/delete$`), c => chat.remove(c.userId, id(c))],
    ['GET', /^\/api\/messages\/unread$/, c => chat.unread(c.userId)],
    ['POST', /^\/api\/messages\/voice$/, c => chat.startVoice(c.userId, body(c, S2.voice))],
    ['POST', new RegExp(`^/api/messages/${UUID}/complete$`), c => chat.completeVoice(c.userId, id(c))],
    ['GET', new RegExp(`^/api/messages/${UUID}/audio$`), async c => ({ redirect: await chat.voiceUrl(c.userId, id(c)) })],
  ];
}

export function matchPhase2(routes: Phase2Route[], method: string, path: string) {
  let pathKnown = false;
  for (const [m, re, h] of routes) {
    const r = re.exec(path);
    if (!r) continue;
    pathKnown = true;
    if (m === method) return { handler: h, params: r.slice(1), pathKnown };
  }
  return { handler: null, params: [] as string[], pathKnown };
}

export const isRedirect = (x: unknown): x is { redirect: string } => typeof x === 'object' && x !== null && 'redirect' in x && typeof (x as { redirect: unknown }).redirect === 'string';

function cercleRoutes(c: CercleService): Phase2Route[] {
  return [
    ['GET', /^\/api\/cercle$/, x => c.state(x.userId)],
    ['POST', /^\/api\/cercle\/consent$/, x => c.consent(x.userId, body(x, S2.cConsent).on)],
    ['POST', /^\/api\/cercle\/stage$/, x => c.setStage(x.userId, body(x, S2.cStage).stage)],
    ['GET', /^\/api\/cercle\/requests$/, x => c.requests(x.userId)],
    ['POST', /^\/api\/cercle\/requests$/, x => { const b = body(x, S2.cRequest); return c.createRequest(x.userId, b.theme, b.intro); }],
    ['POST', new RegExp(`^/api/cercle/requests/${UUID}/close$`), x => c.closeRequest(x.userId, id(x))],
    ['POST', new RegExp(`^/api/cercle/requests/${UUID}/take$`), x => c.take(x.userId, id(x))],
    ['POST', new RegExp(`^/api/cercle/groups/${UUID}/accept$`), x => c.accept(x.userId, id(x))],
    ['GET', /^\/api\/cercle\/mine$/, x => c.mine(x.userId)],
    ['POST', new RegExp(`^/api/cercle/groups/${UUID}/feed$`), x => c.feed(x.userId, id(x), body(x, S2.cFeed).after ?? 0)],
    ['POST', new RegExp(`^/api/cercle/groups/${UUID}/messages$`), x => c.send(x.userId, id(x), body(x, S2.cSend))],
    ['POST', new RegExp(`^/api/cercle/groups/${UUID}/leave$`), x => c.leave(x.userId, id(x))],
    ['POST', new RegExp(`^/api/cercle/groups/${UUID}/archive$`), x => c.archive(x.userId, id(x), body(x, S2.cArchive).on)],
    ['POST', new RegExp(`^/api/cercle/groups/${UUID}/delete$`), x => c.remove(x.userId, id(x))],
    ['POST', new RegExp(`^/api/cercle/messages/${UUID}/report$`), x => c.report(x.userId, id(x), body(x, S2.cReport).reason)],
    ['POST', new RegExp(`^/api/cercle/messages/${UUID}/block$`), x => c.block(x.userId, id(x))],
  ];
}
