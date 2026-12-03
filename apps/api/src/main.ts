// Serveur de secours sans framework (node:http). Le serveur principal est NestJS : src/nest/main.ts.
import http from 'node:http';
import { compose } from './compose.ts';
import { createHandler } from './http/server.ts';

async function main() {
  const app = await compose(process.env);
  const handler = createHandler(app);
  const server = http.createServer((req, res) => void handler(req, res));
  server.headersTimeout = 15_000; server.requestTimeout = 30_000;
  const port = Number(process.env.PORT ?? 4000);
  server.listen(port, () => console.log(`API GUIGGOL (node:http) sur le port ${port}`));
  setInterval(() => void app.limits.purge(new Date()).catch(() => undefined), 3600_000).unref();
  setInterval(() => void app.chat.purge().catch(() => undefined), 3600_000).unref();
  setInterval(() => void app.together.sendReminders().catch(() => undefined), 3600_000).unref();
  setInterval(() => void app.tasks.sendReminders().catch(() => undefined), 60_000).unref();
  setInterval(() => void app.lifecycle.purge().catch(e => console.error('[purge]', e instanceof Error ? e.message : e)), 3600_000).unref();
  setInterval(() => void app.billing.sendReminders().catch(e => console.error('[paiements]', e instanceof Error ? e.message : e)), 3600_000).unref();
  setInterval(() => void app.billing.refreshPlay().catch(() => undefined), 6 * 3600_000).unref();
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => void app.db.end().then(() => process.exit(0))));
}
main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
