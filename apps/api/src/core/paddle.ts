// Paiement par carte (Visa, Mastercard…) avec Paddle Billing (D-089). Paddle encaisse en tant que revendeur
// (taxes et factures gérées par lui) et prévient le serveur par des notifications signées (webhooks).
// Uniquement node:crypto : aucune bibliothèque externe.
import crypto from 'node:crypto';

/**
 * En-tête Paddle-Signature : « ts=<secondes>;h1=<hex> » (plusieurs h1 possibles pendant un changement de clé).
 * Signature = HMAC-SHA256(secret, `${ts}:${corps brut}`). Évènements trop anciens refusés (rejeu).
 */
export function verifyPaddleSignature(header: string | undefined, rawBody: string, secret: string, now: Date, toleranceSec = 300): boolean {
  if (!header || !secret) return false;
  let ts = ''; const h1: string[] = [];
  for (const part of header.split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 'ts') ts = v; else if (k === 'h1') h1.push(v);
  }
  if (!/^\d{9,11}$/.test(ts) || !h1.length) return false;
  if (Math.abs(now.getTime() / 1000 - Number(ts)) > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest();
  return h1.some(h => /^[0-9a-f]{64}$/i.test(h) && crypto.timingSafeEqual(Buffer.from(h, 'hex'), expected));
}

export interface PaddleSubEvent {
  eventId: string; eventType: string;
  subscriptionId: string; status: string;
  userId: string | null; coupleId: string | null;
  periodEndsAt: Date | null; canceledAt: Date | null; cancelScheduled: boolean; priceIds: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const date = (x: unknown) => (typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? new Date(x) : null);

/** Extrait d'une notification « subscription.* » ce dont le serveur a besoin ; null pour tout autre évènement. */
export function parsePaddleEvent(body: unknown): PaddleSubEvent | null {
  const b = body as { event_id?: unknown; event_type?: unknown; data?: Record<string, unknown> } | null;
  if (!b || typeof b.event_id !== 'string' || typeof b.event_type !== 'string' || !b.event_type.startsWith('subscription.') || !b.data) return null;
  const d = b.data;
  if (typeof d.id !== 'string' || typeof d.status !== 'string') return null;
  const cd = (d.custom_data ?? {}) as Record<string, unknown>;
  const period = (d.current_billing_period ?? null) as { ends_at?: unknown } | null;
  const sched = (d.scheduled_change ?? null) as { action?: unknown } | null;
  const items = Array.isArray(d.items) ? d.items as { price?: { id?: unknown } }[] : [];
  return {
    eventId: b.event_id.slice(0, 200), eventType: b.event_type.slice(0, 100),
    subscriptionId: d.id.slice(0, 200), status: d.status,
    userId: typeof cd.userId === 'string' && UUID.test(cd.userId) ? cd.userId : null,
    coupleId: typeof cd.coupleId === 'string' && UUID.test(cd.coupleId) ? cd.coupleId : null,
    periodEndsAt: date(period?.ends_at), canceledAt: date(d.canceled_at), cancelScheduled: sched?.action === 'cancel',
    priceIds: items.map(i => i.price?.id).filter((x): x is string => typeof x === 'string'),
  };
}
