'use client';
// Avatars GUIGGOL (D-056) : 12 signes astrologiques dessinés en SVG, et deux avatars par défaut
// (Homme, Femme) quand aucun signe n'est choisi. Dessins originaux, sans image externe.
import { useEffect, useState } from 'react';
import type { WebTexts } from './texts';

export const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'] as const;
export type Sign = typeof SIGNS[number];
/** 50 visages (D-057) : public/avatars/avatar-01.webp … avatar-50.webp, clés face-01 … face-50. */
export const FACES = Array.from({ length: 50 }, (_, i) => `face-${String(i + 1).padStart(2, '0')}`);
export const FACES_READY = true;
const faceSrc = (k: string) => `/avatars/avatar-${k.slice(5)}.webp`;

const FIRE = ['#FF8A4C', '#E5484D'], EARTH = ['#7BC67E', '#2E8B57'], AIR = ['#7DD3FC', '#6366F1'], WATER = ['#5EB8FF', '#1E5BB8'];
const SIGN: Record<Sign, { colors: string[]; path: string }> = {
  aries: { colors: FIRE, path: 'M12 21V9M12 9C12 5 9.5 3.2 7.3 4 5.2 4.8 5 7.8 7 9M12 9C12 5 14.5 3.2 16.7 4 18.8 4.8 19 7.8 17 9' },
  taurus: { colors: EARTH, path: 'M5 4C6 8 9 10 12 10S18 8 19 4M12 10A5 5 0 1 0 12.01 10' },
  gemini: { colors: AIR, path: 'M6 4C9 5.5 15 5.5 18 4M6 20C9 18.5 15 18.5 18 20M9.5 5.3V18.7M14.5 5.3V18.7' },
  cancer: { colors: WATER, path: 'M5.5 9C5.5 5.5 11 4.5 19 6.5M10.5 9A2.5 2.5 0 1 1 5.5 9 2.5 2.5 0 0 1 10.5 9M18.5 15C18.5 18.5 13 19.5 5 17.5M18.5 15A2.5 2.5 0 1 1 13.5 15 2.5 2.5 0 0 1 18.5 15' },
  leo: { colors: FIRE, path: 'M11 15A3 3 0 1 1 5 15 3 3 0 0 1 11 15M11 15C11 11 8.5 9.5 8.5 6.5 8.5 4 10.3 3 12.3 3 14.5 3 16 4.6 15.6 7 15.1 10 13.3 13 14.2 16.8 15 20 18 20.5 19.5 18.5' },
  virgo: { colors: EARTH, path: 'M4 6.5V18M4 8.5C4 6.2 8 6.2 8 8.5V18M8 8.5C8 6.2 12 6.2 12 8.5V18M12 8.5C12 6.2 16 6.2 16 8.5V15.5C16 18.5 18 20.5 20 19M16 13.5C17.5 11.5 20.5 12.5 19.5 15.5' },
  libra: { colors: AIR, path: 'M4 19.5H20M4 15.5H8.6C7.2 14.3 6.8 12.8 6.8 11.5 6.8 8.6 9.1 6.5 12 6.5S17.2 8.6 17.2 11.5C17.2 12.8 16.8 14.3 15.4 15.5H20' },
  scorpio: { colors: WATER, path: 'M4 6.5V18M4 8.5C4 6.2 8 6.2 8 8.5V18M8 8.5C8 6.2 12 6.2 12 8.5V18M12 8.5C12 6.2 16 6.2 16 8.5V16.5C16 18.5 17.2 19.5 19.5 19.5M17.5 17.5 19.5 19.5 17.5 21.5' },
  sagittarius: { colors: FIRE, path: 'M5 19 19 5M12 5H19V12M8 11 13 16' },
  capricorn: { colors: EARTH, path: 'M4 6C6 6 7 8 7 10V18M7 10C7 7.2 9.8 6 11.8 7.8 13 9 13 11.5 13 13.5 13 18.5 16.5 20 18.2 17.8 19.6 15.8 18 13 15.8 13.2 13.8 13.5 13 15.5 13 15.5' },
  aquarius: { colors: AIR, path: 'M3 10 6 7.5 9 10 12 7.5 15 10 18 7.5 21 10M3 16 6 13.5 9 16 12 13.5 15 16 18 13.5 21 16' },
  pisces: { colors: WATER, path: 'M5.5 4C9.5 8 9.5 16 5.5 20M18.5 4C14.5 8 14.5 16 18.5 20M6.5 12H17.5' },
};

export const signLabel = (t: WebTexts, s: string) => ({
  aries: t.sgAries, taurus: t.sgTaurus, gemini: t.sgGemini, cancer: t.sgCancer, leo: t.sgLeo, virgo: t.sgVirgo,
  libra: t.sgLibra, scorpio: t.sgScorpio, sagittarius: t.sgSagittarius, capricorn: t.sgCapricorn, aquarius: t.sgAquarius, pisces: t.sgPisces,
} as Record<string, string>)[s] ?? s;

/** Signe d'après la date de naissance (AAAA-MM-JJ), pour le proposer à l'inscription. */
export function signOf(date: string): Sign | null {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(date); if (!m) return null;
  const v = Number(m[1]) * 100 + Number(m[2]);
  const starts: [number, Sign][] = [[120, 'aquarius'], [219, 'pisces'], [321, 'aries'], [420, 'taurus'], [521, 'gemini'], [621, 'cancer'], [723, 'leo'], [823, 'virgo'], [923, 'libra'], [1023, 'scorpio'], [1122, 'sagittarius'], [1222, 'capricorn']];
  let s: Sign = 'capricorn';
  for (const [d, x] of starts) if (v >= d) s = x;
  return s;
}

function Person({ female }: { female: boolean }) {
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
      <defs><linearGradient id={female ? 'avf' : 'avm'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#D6ECFF" /><stop offset="1" stopColor="#A9D2F5" /></linearGradient></defs>
      <rect width="64" height="64" fill={`url(#${female ? 'avf' : 'avm'})`} />
      {female && <path d="M14 58C11 40 13 20 32 15 51 20 53 40 50 58Z" fill="#8E3B2E" />}
      <path d={female ? 'M12 64C13 52 21 47 32 47S51 52 52 64Z' : 'M10 64C11 52 20 47 32 47S53 52 54 64Z'} fill={female ? '#5B7FA6' : '#6B6F76'} />
      {female && <path d="M24 49 32 58 40 49" fill="none" stroke="#3E5F84" strokeWidth="2" />}
      <rect x="27" y="38" width="10" height="10" rx="4" fill="#F1C7A8" />
      <ellipse cx="32" cy="29" rx="13" ry="15" fill="#F6D2B5" />
      <ellipse cx="18.5" cy="30" rx="2.5" ry="3.5" fill="#F1C2A0" /><ellipse cx="45.5" cy="30" rx="2.5" ry="3.5" fill="#F1C2A0" />
      {female ? <path d="M19 28C19 16 26 13 33 13 41 13 46 18 45 28 41 21 33 19 26 21 22 22 20 25 19 28Z" fill="#9C4535" />
        : <path d="M19.5 25C20 17 25.5 14 32 14S44 17 44.5 25C41 20.5 36.5 19.5 32 19.5S23 20.5 19.5 25Z" fill="#E9BFA0" />}
      <path d="M24.5 26.5Q27 25 29.5 26.5M34.5 26.5Q37 25 39.5 26.5" stroke="#5A3A2A" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <ellipse cx="27" cy="30" rx="2" ry="2.3" fill="#3B2A22" /><ellipse cx="37" cy="30" rx="2" ry="2.3" fill="#3B2A22" />
      <circle cx="27.6" cy="29.3" r=".6" fill="#fff" /><circle cx="37.6" cy="29.3" r=".6" fill="#fff" />
      <path d="M31 33.5Q32 35 33 33.5" stroke="#D49B7D" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d={female ? 'M28.5 38Q32 40.5 35.5 38' : 'M29 38Q32 40 35 38'} stroke={female ? '#B5506A' : '#B87A66'} strokeWidth={female ? 2 : 1.4} fill="none" strokeLinecap="round" />
    </svg>
  );
}

function SignArt({ sign }: { sign: Sign }) {
  const { colors, path } = SIGN[sign];
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
      <defs><linearGradient id={`sg-${sign}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={colors[0]} /><stop offset="1" stopColor={colors[1]} /></linearGradient></defs>
      <rect width="64" height="64" fill={`url(#sg-${sign})`} />
      <circle cx="50" cy="12" r="1.4" fill="#fff" opacity=".8" /><circle cx="12" cy="50" r="1" fill="#fff" opacity=".7" /><circle cx="54" cy="46" r=".9" fill="#fff" opacity=".6" />
      <g transform="translate(14 14) scale(1.5)"><path d={path} fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></g>
    </svg>
  );
}

/** Avatar rond : le signe choisi, sinon Homme ou Femme selon le genre (Homme si le genre est inconnu). */
export function Avatar({ avatar, gender, size = 48, label }: { avatar?: string | null; gender?: 'male' | 'female' | null; size?: number; label?: string }) {
  const sign = (SIGNS as readonly string[]).includes(avatar ?? '') ? avatar as Sign : null;
  return (
    <span className="avatar-img" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {sign ? <SignArt sign={sign} /> : avatar && /^face-\d{2}$/.test(avatar) ? <img src={faceSrc(avatar)} alt="" width={size} height={size} loading="lazy" /> : <Person female={gender === 'female'} />}
    </span>
  );
}

/** Choix du signe : grille de 12, avec le signe de la date de naissance mis en avant ; « Aucun » = avatar selon le genre. */
export function AvatarPicker({ value, onChange, gender, suggested, t }: { value: string | null; onChange: (v: string | null) => void; gender?: 'male' | 'female' | null; suggested?: Sign | null; t: WebTexts }) {
  // Replié par défaut : seuls les onglets s'affichent ; un toucher ouvre la grille, un second la referme.
  const [tab, setTab] = useState<'faces' | 'signs' | null>(null);
  // Visages : impairs = hommes, pairs = femmes ; seuls ceux du genre choisi sont proposés.
  const faces = FACES.filter((_, i) => gender ? (gender === 'male' ? i % 2 === 0 : i % 2 === 1) : false);
  useEffect(() => { if (value?.startsWith('face-') && gender && !faces.includes(value)) onChange(null); }, [gender]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (v: string | null) => { onChange(v); setTab(null); };
  return (
    <div className="avatar-choose">
      <div className="seg" role="tablist" aria-label={t.avatarTitle}>
        {FACES_READY && <button type="button" role="tab" aria-selected={tab === 'faces'} aria-expanded={tab === 'faces'} className={tab === 'faces' ? 'on' : ''} onClick={() => setTab(tab === 'faces' ? null : 'faces')}>{t.avatarFaces}</button>}
        <button type="button" role="tab" aria-selected={tab === 'signs'} aria-expanded={tab === 'signs'} className={tab === 'signs' ? 'on' : ''} onClick={() => setTab(tab === 'signs' ? null : 'signs')}>{t.avatarSigns}</button>
      </div>
      {tab === null && <div className="avatar-current"><Avatar avatar={value} gender={gender ?? null} size={44} /><small className="muted">{value ? (value.startsWith('face-') ? t.avatarFaces : signLabel(t, value)) : t.avatarDefault}</small>
        {value && <button type="button" className="link" onClick={() => onChange(null)}>{t.avatarDefault}</button>}</div>}
      {tab === 'faces' && (gender ? (
        <div className="avatar-picker" role="radiogroup" aria-label={t.avatarFaces}>
          {faces.map(f => (
            <button key={f} type="button" role="radio" aria-checked={value === f} aria-label={`${t.avatarFaces} ${f.slice(5)}`} className={`avatar-opt${value === f ? ' on' : ''}`} onClick={() => pick(f)}>
              <Avatar avatar={f} size={52} />
            </button>
          ))}
        </div>
      ) : <p className="info-box">{t.avatarGenderFirst}</p>)}
      {tab === 'signs' && (
        <div className="avatar-picker" role="radiogroup" aria-label={t.avatarSigns}>
          {SIGNS.map(s => (
            <button key={s} type="button" role="radio" aria-checked={value === s} className={`avatar-opt${value === s ? ' on' : ''}${suggested === s ? ' suggested' : ''}`} onClick={() => pick(s)}>
              <Avatar avatar={s} size={52} /><small>{signLabel(t, s)}{suggested === s ? ' ★' : ''}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
