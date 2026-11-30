// Protection CSRF (L3) : pour toute requête qui modifie quelque chose, l'origine doit être en liste
// blanche ET l'en-tête personnalisé doit être présent (un formulaire d'un autre site ne peut pas l'ajouter).
export const CSRF_HEADER = 'x-guiggol-request';
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export type CsrfCheck = 'ok' | 'missing_origin' | 'bad_origin' | 'missing_header';

export function checkCsrf(req: { method: string; origin?: string | undefined; headers: Record<string, string | undefined> }, allowedOrigins: readonly string[]): CsrfCheck {
  if (SAFE.has(req.method.toUpperCase())) return 'ok';
  if (!req.origin) return 'missing_origin';
  if (!allowedOrigins.includes(req.origin)) return 'bad_origin';
  if (req.headers[CSRF_HEADER] !== '1') return 'missing_header';
  return 'ok';
}
