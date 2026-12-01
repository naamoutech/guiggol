// Contrôles d'une photo reçue (B-16) : vrai type d'après les octets (jamais d'après le nom ou l'en-tête),
// et absence de position GPS. La politique de confidentialité promet que la localisation est retirée avant
// le stockage : l'appli réencode la photo sur le téléphone (ce qui retire les métadonnées) et le serveur
// refuse toute photo qui contiendrait encore une position.

export type PhotoType = 'image/jpeg' | 'image/png' | 'image/webp';
export const PHOTO_TYPES: readonly PhotoType[] = ['image/jpeg', 'image/png', 'image/webp'];

export function sniffPhoto(b: Buffer): PhotoType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Vrai si un bloc EXIF (TIFF) contient un pointeur vers des données GPS (balise 0x8825). */
function tiffHasGps(t: Buffer): boolean {
  if (t.length < 8) return false;
  const le = t.toString('latin1', 0, 2) === 'II';
  if (!le && t.toString('latin1', 0, 2) !== 'MM') return false;
  const u16 = (o: number) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
  const u32 = (o: number) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const ifd = u32(4);
  if (ifd + 2 > t.length) return false;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > t.length) break;
    if (u16(e) === 0x8825) return true;
  }
  return false;
}

/** Position GPS présente dans la photo ? En cas de doute (métadonnées illisibles), on répond oui : refus prudent. */
export function hasLocationMetadata(b: Buffer, type: PhotoType): boolean {
  if (type === 'image/jpeg') {
    let o = 2;
    while (o + 4 <= b.length) {
      if (b[o] !== 0xff) return false; // flux d'image atteint sans métadonnées
      const marker = b[o + 1]!;
      if (marker === 0xda || marker === 0xd9) return false; // début de l'image : plus de métadonnées après
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) { o += marker === 0xff ? 1 : 2; continue; }
      const len = b.readUInt16BE(o + 2);
      if (len < 2) return true;
      if (marker === 0xe1 && b.toString('latin1', o + 4, o + 10) === 'Exif\0\0') {
        if (tiffHasGps(b.subarray(o + 10, o + 2 + len))) return true;
      }
      if (marker === 0xe1 && b.toString('latin1', o + 4, o + 4 + 28).startsWith('http://ns.adobe.com/xap/1.0/')) {
        if (/exif:GPS(Latitude|Longitude)/.test(b.toString('latin1', o + 4, o + 2 + len))) return true;
      }
      o += 2 + len;
    }
    return false;
  }
  if (type === 'image/png') {
    let o = 8;
    while (o + 8 <= b.length) {
      const len = b.readUInt32BE(o), kind = b.toString('latin1', o + 4, o + 8);
      if (kind === 'eXIf') return tiffHasGps(b.subarray(o + 8, o + 8 + len));
      if (kind === 'IEND') return false;
      o += 12 + len;
    }
    return false;
  }
  // WebP : morceaux RIFF ; « EXIF » contient un bloc TIFF.
  let o = 12;
  while (o + 8 <= b.length) {
    const kind = b.toString('latin1', o, o + 4), len = b.readUInt32LE(o + 4);
    if (kind === 'EXIF') { const t = b.subarray(o + 8, o + 8 + len); return tiffHasGps(t.toString('latin1', 0, 6) === 'Exif\0\0' ? t.subarray(6) : t); }
    o += 8 + len + (len & 1);
  }
  return false;
}
