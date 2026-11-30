// Serveur principal : NestJS sur Express. Lancer : npm start (variables de .env.example).
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ErrorFilter } from './app.module.ts';
import { compose, type App } from '../compose.ts';
import type { CodeSender, Clock } from '../app/ports.ts';

export async function createNestApp(app: App) {
  const nest = await NestFactory.create<NestExpressApplication>(AppModule.with(app), { bodyParser: false, logger: ['error', 'warn'] });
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
  await nest.listen(Number(env.PORT ?? 4000));
  return { app, nest };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  start(process.env).then(({ nest }) => nest.getUrl()).then(u => console.log(`API GUIGGOL (NestJS) : ${u}`))
    .catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
