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
  certification: { verified: boolean; deadline: string; canWrite: boolean; open?: boolean };
  trial?: { startedAt: string; endsAt: string; days: number; serverNow: string };
  gender?: 'male' | 'female' | null; avatar?: string | null;
  couple: { id: string; role: 'creator' | 'partner'; partner: { displayName: string; gender?: 'male' | 'female' | null; avatar?: string | null } | null } | null;
}

/** Saisie gardée le temps du parcours (onglet seulement, jamais le mot de passe). */
export const flow = {
  get(k: string) { try { return sessionStorage.getItem(`guiggol.${k}`); } catch { return null; } },
  set(k: string, v: string) { try { sessionStorage.setItem(`guiggol.${k}`, v); } catch { /* ignoré */ } },
  del(k: string) { try { sessionStorage.removeItem(`guiggol.${k}`); } catch { /* ignoré */ } },
};

/** Brouillon d'inscription hors ligne (B-09) : sur l'appareil, sans le mot de passe, effacé dès que le compte est créé. */
const DRAFT = 'guiggol.signupDraft';
export const draft = {
  save(v: Record<string, unknown>) { try { localStorage.setItem(DRAFT, JSON.stringify({ ...v, password: undefined })); } catch { /* ignoré */ } },
  read(): Record<string, string | boolean> | null { try { const r = localStorage.getItem(DRAFT); return r ? JSON.parse(r) : null; } catch { return null; } },
  clear() { try { localStorage.removeItem(DRAFT); } catch { /* ignoré */ } },
};

export interface Memory {
  id: string; mine: boolean; title: string; note: string | null; takenOn: string | null; createdAt: string; version: number;
  visibility: 'personal' | 'couple'; state: 'saved' | 'pending' | 'failed'; photo: { type: string; size: number } | null;
}
export interface UploadTarget { url: string; method: 'PUT'; headers: Record<string, string>; expiresIn: number }
