// File d'attente locale (outbox) du client : états visibles et reprise (L3, B-30).
// Aucune dépendance : utilisée par la PWA (IndexedDB) et testée ici.

/** Les 7 états affichés à l'utilisateur ; jamais de faux succès. */
export type SyncState = 'local' | 'pending' | 'sent' | 'received' | 'saved' | 'failed' | 'conflict';

export type SyncEvent = 'enqueue' | 'send' | 'server_ack' | 'delivered' | 'verified' | 'error' | 'version_mismatch' | 'retry';

const NEXT: Record<SyncState, Partial<Record<SyncEvent, SyncState>>> = {
  local: { enqueue: 'pending' },
  pending: { send: 'pending', server_ack: 'sent', error: 'failed', version_mismatch: 'conflict' },
  sent: { delivered: 'received', verified: 'saved' },
  received: { verified: 'saved' },
  saved: {},
  failed: { retry: 'pending' },
  conflict: { retry: 'pending' },
};

/** Transition autorisée, ou null : un état ne recule jamais (« sauvegardé » ne redevient pas « en attente »). */
export function nextState(s: SyncState, e: SyncEvent): SyncState | null {
  return NEXT[s][e] ?? null;
}

/** Délai avant le prochain essai : exponentiel (1 s, 2 s, 4 s...) plafonné à 5 min, avec jitter complet. */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const cap = 5 * 60_000;
  const base = Math.min(cap, 1000 * 2 ** Math.max(0, attempt));
  return Math.floor(random() * base);
}

/** Après combien d'essais l'état devient « échec » visible (la reprise manuelle reste possible). */
export const MAX_AUTO_ATTEMPTS = 8;
