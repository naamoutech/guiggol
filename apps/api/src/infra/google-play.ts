// Abonnements Google Play (D-089) : lecture de l'état vérifié d'un achat par l'API Google Play Developer
// (purchases.subscriptionsv2) et accusé de réception, sans dépendance. Compte de service Google (JSON, texte ou
// base64) dans GOOGLE_PLAY_SERVICE_ACCOUNT, invité dans la Play Console avec le droit « Voir les données financières »
// et « Gérer les commandes et les abonnements ». Sans lui, les achats ne peuvent pas être vérifiés (refusés).
import crypto from 'node:crypto';
import { signRs256 } from '../core/jwt.ts';
import { readServiceAccount } from './fcm.ts';

export interface PlaySubscription {
  state: 'active' | 'grace' | 'on_hold' | 'paused' | 'canceled' | 'expired' | 'pending' | 'unknown';
  productId: string | null;
  expiresAt: Date | null;
  autoRenew: boolean;
  acknowledged: boolean;
  accountId: string | null;     // obfuscatedExternalAccountId fourni à l'achat
  linkedToken: string | null;   // ancien jeton remplacé (changement de formule, réabonnement)
  test: boolean;
}

export interface PlayVerifier {
  get(token: string): Promise<PlaySubscription | null>;
  acknowledge(productId: string, token: string): Promise<void>;
}

const STATES: Record<string, PlaySubscription['state']> = {
  SUBSCRIPTION_STATE_ACTIVE: 'active', SUBSCRIPTION_STATE_IN_GRACE_PERIOD: 'grace', SUBSCRIPTION_STATE_ON_HOLD: 'on_hold',
  SUBSCRIPTION_STATE_PAUSED: 'paused', SUBSCRIPTION_STATE_CANCELED: 'canceled', SUBSCRIPTION_STATE_EXPIRED: 'expired',
  SUBSCRIPTION_STATE_PENDING: 'pending',
};

interface V2 {
  subscriptionState?: string; acknowledgementState?: string; linkedPurchaseToken?: string; testPurchase?: object;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: { productId?: string; expiryTime?: string; autoRenewingPlan?: { autoRenewEnabled?: boolean } }[];
}

/** Réponse de l'API → état simplifié (fonction pure, testée). */
export function parsePlaySubscription(j: V2): PlaySubscription {
  const item = [...(j.lineItems ?? [])].sort((a, b) => Date.parse(b.expiryTime ?? '0') - Date.parse(a.expiryTime ?? '0'))[0];
  return {
    state: STATES[j.subscriptionState ?? ''] ?? 'unknown',
    productId: item?.productId ?? null,
    expiresAt: item?.expiryTime ? new Date(item.expiryTime) : null,
    autoRenew: item?.autoRenewingPlan?.autoRenewEnabled === true,
    acknowledged: j.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    accountId: j.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null,
    linkedToken: j.linkedPurchaseToken ?? null,
    test: !!j.testPurchase,
  };
}

/** Identifiant de compte transmis à Google Play à l'achat : empreinte, jamais l'identifiant réel. */
export function playAccountId(userId: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`play:${userId}`).digest('base64url').slice(0, 43);
}

export function googlePlayVerifier(raw: string | undefined, packageName: string, opts: { http?: typeof fetch; now?: () => Date } = {}): PlayVerifier | null {
  const sa = readServiceAccount(raw);
  if (!sa) return null;
  const http = opts.http ?? fetch, now = opts.now ?? (() => new Date());
  const key = crypto.createPrivateKey(sa.private_key);
  let cached: { token: string; exp: number } | null = null;
  const accessToken = async () => {
    const t = Math.floor(now().getTime() / 1000);
    if (cached && cached.exp - 60 > t) return cached.token;
    const assertion = signRs256({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 }, sa.private_key_id ?? 'k', key);
    const r = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
    if (!r.ok) throw new Error(`jeton Google Play ${r.status}`);
    const j = await r.json() as { access_token: string; expires_in?: number };
    cached = { token: j.access_token, exp: t + (j.expires_in ?? 3600) };
    return cached.token;
  };
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(packageName)}/purchases`;
  return {
    async get(token) {
      const r = await http(`${base}/subscriptionsv2/tokens/${encodeURIComponent(token)}`, { headers: { authorization: `Bearer ${await accessToken()}` } });
      if (r.status === 404 || r.status === 410 || r.status === 400) return null;
      if (r.status === 401) cached = null;
      if (!r.ok) throw new Error(`Google Play ${r.status}`);
      return parsePlaySubscription(await r.json() as V2);
    },
    async acknowledge(productId, token) {
      const r = await http(`${base}/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:acknowledge`, {
        method: 'POST', headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' }, body: '{}',
      });
      if (!r.ok && r.status !== 400) throw new Error(`Google Play acknowledge ${r.status}`); // 400 : déjà accusé
    },
  };
}
