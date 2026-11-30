// Limites anti-abus (L3) par fenêtre fixe. Le stockage est une interface : en mémoire pour les tests,
// dans PostgreSQL en production (une seule instance au pilote, donc pas de Redis).
export interface CounterStore { incr(key: string, windowStartMs: number): Promise<number> }

export interface Rule { name: string; limit: number; windowMs: number }

/** Valeurs de départ, à calibrer pendant le pilote. */
export const RULES = {
  codePerDestination: { name: 'code_dest', limit: 3, windowMs: 15 * 60_000 },
  codePerIp: { name: 'code_ip', limit: 10, windowMs: 60 * 60_000 },
  loginPerAccount: { name: 'login_acct', limit: 10, windowMs: 15 * 60_000 },
  loginPerIp: { name: 'login_ip', limit: 30, windowMs: 15 * 60_000 },
  reportPerUser: { name: 'report_user', limit: 20, windowMs: 24 * 3600_000 },
} as const satisfies Record<string, Rule>;

export async function hit(store: CounterStore, rule: Rule, subject: string, now: number): Promise<{ allowed: boolean; retryAfterMs: number }> {
  const start = Math.floor(now / rule.windowMs) * rule.windowMs;
  const count = await store.incr(`${rule.name}:${subject}`, start);
  return { allowed: count <= rule.limit, retryAfterMs: count <= rule.limit ? 0 : start + rule.windowMs - now };
}

export class MemoryStore implements CounterStore {
  private m = new Map<string, { start: number; n: number }>();
  async incr(key: string, windowStartMs: number): Promise<number> {
    const e = this.m.get(key);
    if (!e || e.start !== windowStartMs) { this.m.set(key, { start: windowStartMs, n: 1 }); return 1; }
    e.n += 1; return e.n;
  }
}
