// Serveur principal : NestJS sur Express. Lancer : npm start (variables de .env.example).
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ErrorFilter } from './app.module.ts';
import { compose, type App } from '../compose.ts';
import type { CodeSender, Clock } from '../app/ports.ts';
import { LocalStore } from '../infra/storage.ts';
import { PADDLE_WEBHOOK, WEBHOOK_MAX_BODY } from '../http/server.ts';

export async function createNestApp(app: App) {
  const nest = await NestFactory.create<NestExpressApplication>(AppModule.with(app), { bodyParser: false, logger: ['error', 'warn'] });
  // Stockage local (développement) : URL signées comme R2, servies avant toute autre couche (pas de CSRF ni de JSON).
  const store = app.store;
  if (store instanceof LocalStore) nest.use((req: import('express').Request, res: import('express').Response, next: () => void) => { store.handle(req, res).then(done => { if (!done) next(); }, () => { res.status(500).end(); }); });
  // Notifications Paddle : corps brut (la signature HMAC porte sur l'octet près), lu avant l'analyseur JSON.
  nest.use(PADDLE_WEBHOOK, (req: import('express').Request & { _body?: boolean }, res: import('express').Response, next: () => void) => {
    const chunks: Buffer[] = []; let n = 0, over = false;
    req.on('data', (c: Buffer) => { n += c.length; if (n > WEBHOOK_MAX_BODY) { over = true; req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (over) return; req.body = Buffer.concat(chunks); req._body = true; next(); });
    req.on('error', () => { if (!res.headersSent) res.status(400).json({ error: 'invalid_body' }); });
    req.on('close', () => { if (over && !res.headersSent) res.status(413).json({ error: 'too_large' }); });
  });
  nest.useBodyParser('json', { limit: '16kb' });
  nest.useBodyParser('urlencoded', { limit: '16kb', extended: false }); // retour d'Apple uniquement (les autres POST exigent du JSON)
  nest.useGlobalFilters(new ErrorFilter());
  nest.disable('x-powered-by');
  if (app.trustProxy) nest.set('trust proxy', true);
  return nest;
}

export async function start(env: NodeJS.ProcessEnv, overrides: { sender?: CodeSender; clock?: Clock } = {}) {
  const app = await compose(env, overrides);
  const nest = await createNestApp(app);
  nest.enableShutdownHooks();
  setInterval(() => void app.limits.purge(new Date()).catch(() => undefined), 3600_000).unref();
  // Purge horaire : photos supprimées, puis comptes supprimés depuis plus de 30 jours.
  setInterval(() => void app.chat.purge().catch(() => undefined), 3600_000).unref();
  setInterval(() => void app.together.sendReminders().catch(() => undefined), 3600_000).unref();
  setInterval(() => void app.tasks.sendReminders().catch(() => undefined), 60_000).unref();
  // Paiements : rappels 3 jours avant la fin (toutes les heures), renouvellements Google Play (toutes les 6 heures).
  setInterval(() => void app.billing.sendReminders().catch(e => console.error('[paiements]', e instanceof Error ? e.message : e)), 3600_000).unref();
  setInterval(() => void app.billing.refreshPlay().catch(() => undefined), 6 * 3600_000).unref();
  setInterval(() => void app.lifecycle.purge().catch(e => console.error('[purge]', e instanceof Error ? e.message : e)), 3600_000).unref();
  await nest.listen(Number(env.PORT ?? 4000));
  return { app, nest };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  start(process.env).then(({ nest }) => nest.getUrl()).then(u => console.log(`API GUIGGOL (NestJS) : ${u}`))
    .catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
