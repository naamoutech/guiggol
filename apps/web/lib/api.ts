// Appels à l'API (même origine, via /api). L'en-tête x-guiggol-request est exigé par la protection CSRF.
export class ApiError extends Error { constructor(public code: string, public status: number) { super(code); } }

export async function api<T = Record<string, unknown>>(path: string, body?: unknown, method?: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      credentials: 'same-origin',
      headers: { 'x-guiggol-request': '1', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? null : JSON.stringify(body),
    });
  } catch { throw new ApiError('network', 0); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(String((data as { error?: string }).error ?? 'default'), r.status);
  return data as T;
}

export interface Me {
  id: string; displayName: string; locale: 'fr' | 'en' | 'zh'; country: string;
  certification: { verified: boolean; deadline: string; canWrite: boolean };
  couple: { id: string; role: 'creator' | 'partner'; partner: { displayName: string } | null } | null;
}

/** Saisie gardée le temps du parcours (onglet seulement, jamais le mot de passe). */
export const flow = {
  get(k: string) { try { return sessionStorage.getItem(`guiggol.${k}`); } catch { return null; } },
  set(k: string, v: string) { try { sessionStorage.setItem(`guiggol.${k}`, v); } catch { /* ignoré */ } },
  del(k: string) { try { sessionStorage.removeItem(`guiggol.${k}`); } catch { /* ignoré */ } },
};
