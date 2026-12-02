// Crée (ou remet en état) les 2 comptes d'examen Google Play, déjà réunis en couple, avec quelques données.
// Sur le VPS : cd /opt/guiggol/apps/api && set -a && . /etc/guiggol/guiggol.env && set +a && node_modules/.bin/tsx scripts/review-accounts.ts
// Aucun e-mail n'est envoyé : les codes de vérification sont lus en mémoire. Le mot de passe s'affiche une seule fois à la fin.
import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { compose } from '../src/compose.ts';
import { createHandler } from '../src/http/server.ts';
import { CapturingSender } from '../src/app/memory.ts';

const ACCOUNTS = [
  { identifier: 'review1@guiggol.com', displayName: 'Awa', birthDate: '1995-05-10', gender: 'female' },
  { identifier: 'review2@guiggol.com', displayName: 'Moussa', birthDate: '1992-03-21', gender: 'male' },
] as const;
const password = process.env.REVIEW_PASSWORD ?? `Gg-${crypto.randomBytes(9).toString('base64url')}`;

const sender = new CapturingSender();
const app = await compose(process.env, { sender });
const origin = app.allowedOrigins[0] ?? 'https://app.guiggol.com';
const server = http.createServer((q, s) => void createHandler(app)(q, s));
await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { origin, 'x-guiggol-request': '1', 'cf-connecting-ip': '127.0.0.1' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? null : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, json: (text ? JSON.parse(text) : {}) as Record<string, any>, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
function must(r: { status: number; json: unknown }, what: string) { if (r.status >= 300) throw new Error(`${what} : ${r.status} ${JSON.stringify(r.json)}`); return r; }

async function account(a: (typeof ACCOUNTS)[number]): Promise<string> {
  const s = await call('POST', '/api/auth/signup', { ...a, country: 'GN', password, locale: 'fr', acceptedTerms: true });
  if (s.status < 300) {
    const v = must(await call('POST', '/api/auth/verify', { identifier: a.identifier, country: 'GN', code: sender.last().code }), `vérification ${a.identifier}`);
    return v.cookie!;
  }
  // Compte déjà créé lors d'un passage précédent : connexion avec le mot de passe donné (REVIEW_PASSWORD).
  const l = must(await call('POST', '/api/auth/login', { identifier: a.identifier, country: 'GN', password }), `connexion ${a.identifier} (relancer avec REVIEW_PASSWORD=<mot de passe précédent>)`);
  return l.cookie!;
}

try {
  const [c1, c2] = [await account(ACCOUNTS[0]), await account(ACCOUNTS[1])];
  const me = must(await call('GET', '/api/me', undefined, c1), 'profil').json;
  if (!me.couple) {
    must(await call('POST', '/api/couple', { since: '2021-02-14' }, c1), 'création du couple');
    const inv = must(await call('POST', '/api/couple/invitations', {}, c1), 'invitation').json;
    must(await call('POST', '/api/couple/join', { token: String(inv.link).split(/[/=#?]/).pop() }, c2), 'réunion du couple');
    const say = (c: string, body: string) => call('POST', '/api/messages', { clientId: crypto.randomUUID(), body }, c);
    await say(c2, 'Bonjour ! Bienvenue dans notre espace.');
    await say(c1, 'Merci ! On prépare le week-end ensemble ?');
    await call('POST', '/api/cards', { clientId: crypto.randomUUID(), template: 3, message: 'Notre premier souvenir ici.' }, c1);
    await call('POST', '/api/tasks', { title: 'Réserver le restaurant', assign: 'both', priority: 'medium' }, c1);
  }
  console.log('\nComptes d\'examen prêts (déjà en couple) :');
  for (const a of ACCOUNTS) console.log(`  ${a.identifier}`);
  console.log(`  Mot de passe (les deux) : ${password}\n  À recopier dans Play Console → Accès à l'appli. Ne pas le publier ailleurs.\n`);
} finally {
  server.close(); await app.db.end();
}
