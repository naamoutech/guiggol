// B-14 : le journal d'audit ne contient jamais de contenu privé, d'adresse e-mail ni de numéro complet.
// Toute écriture passe par ce contrôle ; une valeur suspecte fait échouer l'écriture (erreur de programmation).
import type { AuditEvent } from './ports.ts';

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /\+?\d[\d\s.-]{6,}\d/;

export function assertSafeAudit(e: AuditEvent): void {
  if (!/^[a-z]+(\.[a-z_]+)+$/.test(e.action)) throw new Error(`action d'audit invalide : ${e.action}`);
  for (const [k, v] of Object.entries(e.meta ?? {})) {
    if (typeof v !== 'string') continue;
    if (v.length > 64 || EMAIL.test(v) || PHONE.test(v)) throw new Error(`métadonnée d'audit refusée (${k}) : pas d'e-mail, de numéro ni de texte libre`);
  }
}
