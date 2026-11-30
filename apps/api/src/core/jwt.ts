// Vérification des jetons d'identité (id_token) de Google et d'Apple, et signature ES256 du « client secret »
// demandé par Apple. Uniquement node:crypto : aucune bibliothèque externe.
import crypto from 'node:crypto';

const b64u = (s: string) => Buffer.from(s, 'base64url');
const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

export interface Jwk { kid: string; kty: string; alg?: string; n?: string; e?: string; crv?: string; x?: string; y?: string }
export type JwksFetcher = (url: string) => Promise<{ keys: Jwk[] }>;

/** Clés publiques des fournisseurs, gardées une heure (rechargées si une clé inconnue arrive : rotation). */
export class JwksCache {
  private cache = new Map<string, { at: number; keys: Jwk[] }>();
  constructor(private fetchJwks: JwksFetcher, private ttlMs = 3600_000) {}
  async key(url: string, kid: string, now = Date.now()): Promise<Jwk | null> {
    let c = this.cache.get(url);
    if (!c || now - c.at > this.ttlMs || !c.keys.some(k => k.kid === kid)) {
      c = { at: now, keys: (await this.fetchJwks(url)).keys };
      this.cache.set(url, c);
    }
    return c.keys.find(k => k.kid === kid) ?? null;
  }
}

export class JwtError extends Error {}

/** Vérifie signature RS256, émetteur, audience, expiration et nonce. Renvoie les données du jeton. */
export async function verifyIdToken(token: string, o: { jwksUrl: string; issuers: string[]; audience: string; nonce: string; jwks: JwksCache; now?: Date }): Promise<Record<string, unknown>> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new JwtError('format');
  const [h, p, sig] = parts as [string, string, string];
  let header: { alg?: string; kid?: string }, payload: Record<string, unknown>;
  try { header = JSON.parse(b64u(h).toString()); payload = JSON.parse(b64u(p).toString()); } catch { throw new JwtError('format'); }
  if (header.alg !== 'RS256' || !header.kid) throw new JwtError('alg'); // jamais « none » ni HS256
  const jwk = await o.jwks.key(o.jwksUrl, header.kid);
  if (!jwk) throw new JwtError('kid');
  const key = crypto.createPublicKey({ key: jwk as never, format: 'jwk' });
  if (!crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, b64u(sig))) throw new JwtError('signature');
  const now = Math.floor((o.now ?? new Date()).getTime() / 1000);
  if (!o.issuers.includes(String(payload.iss))) throw new JwtError('iss');
  const aud = payload.aud;
  if (!(aud === o.audience || (Array.isArray(aud) && aud.includes(o.audience)))) throw new JwtError('aud');
  if (typeof payload.exp !== 'number' || payload.exp < now - 60) throw new JwtError('exp');
  if (typeof payload.iat === 'number' && payload.iat > now + 300) throw new JwtError('iat');
  if (payload.nonce !== o.nonce) throw new JwtError('nonce');
  if (typeof payload.sub !== 'string' || !payload.sub) throw new JwtError('sub');
  return payload;
}

/** « Client secret » d'Apple : JWT ES256 signé avec la clé .p8 de l'équipe, valable 5 minutes. */
export function appleClientSecret(o: { teamId: string; clientId: string; keyId: string; privateKeyPem: string; now?: Date }): string {
  const iat = Math.floor((o.now ?? new Date()).getTime() / 1000);
  const data = `${enc({ alg: 'ES256', kid: o.keyId })}.${enc({ iss: o.teamId, iat, exp: iat + 300, aud: 'https://appleid.apple.com', sub: o.clientId })}`;
  const sig = crypto.sign('sha256', Buffer.from(data), { key: o.privateKeyPem, dsaEncoding: 'ieee-p1363' });
  return `${data}.${sig.toString('base64url')}`;
}

/** Pour les tests : signe un id_token RS256 avec une clé privée. */
export function signRs256(payload: Record<string, unknown>, kid: string, privateKey: crypto.KeyObject): string {
  const data = `${enc({ alg: 'RS256', kid, typ: 'JWT' })}.${enc(payload)}`;
  return `${data}.${crypto.sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')}`;
}
