'use client';
// Préparation d'une photo sur le téléphone, avant tout envoi :
// - réencodage en JPEG (ce qui retire toutes les métadonnées, dont la position GPS — promesse de la politique
//   de confidentialité ; le serveur refuse de toute façon une photo qui en contiendrait encore) ;
// - redimensionnement à 2560 px au plus (photos plus légères pour les connexions lentes) ;
// - empreinte SHA-256, vérifiée par le serveur après l'envoi (« Sauvegardé » seulement si elle correspond).
const MAX_SIDE = 2560;

export interface PreparedPhoto { blob: Blob; type: 'image/jpeg'; size: number; sha256: string; preview: string }

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // transparence (PNG) → fond blanc
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob>((ok, ko) => canvas.toBlob(b => (b ? ok(b) : ko(new Error('encode'))), 'image/jpeg', 0.85));
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const sha256 = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  return { blob, type: 'image/jpeg', size: blob.size, sha256, preview: URL.createObjectURL(blob) };
}

/** Envoi direct vers le stockage privé (URL signée de 15 minutes), sans passer par notre serveur. */
export async function putPhoto(upload: { url: string; headers: Record<string, string> }, blob: Blob) {
  let r: Response;
  try { r = await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: blob, credentials: 'omit' }); }
  catch { throw new Error('network'); }
  if (!r.ok) throw new Error(`upload_${r.status}`);
}

export function formatBytes(n: number, locale: string) {
  const units = ['o', 'Ko', 'Mo', 'Go'], en = ['B', 'KB', 'MB', 'GB'];
  let i = 0; let v = n;
  while (v >= 1024 && i < 3) { v /= 1024; i++; }
  const u = (locale === 'fr' ? units : en)[i]!;
  return `${v.toLocaleString(locale === 'zh' ? 'zh-CN' : locale, { maximumFractionDigits: i >= 2 ? 1 : 0 })} ${u}`;
}
