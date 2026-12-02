'use client';
// Cartes souvenir (D-061) : 50 modèles originaux dessinés en SVG (10 styles x 5 couleurs), sans photo.
// Le message s'écrit sur la carte, signé du prénom et daté.
import type { WebTexts } from './texts';

type Pal = { name: string; a: string; b: string; c: string; ink: string; paper: string };
const PALETTES: Pal[] = [
  { name: 'rose', a: '#E0487A', b: '#F8C8D8', c: '#FFF1F5', ink: '#5A1530', paper: '#FFF8F3' },
  { name: 'lavande', a: '#7A5CC8', b: '#D9CCF5', c: '#F5F0FF', ink: '#2E1F5C', paper: '#FBF9FF' },
  { name: 'ocean', a: '#1E7BB8', b: '#BFE2F5', c: '#EEF8FD', ink: '#0F3550', paper: '#F7FCFF' },
  { name: 'or', a: '#C08A2A', b: '#F2DDB0', c: '#FFF8EA', ink: '#4A3210', paper: '#FFFBF2' },
  { name: 'jardin', a: '#2F8F5B', b: '#CBEBD5', c: '#F0FAF3', ink: '#14402A', paper: '#FAFFF9' },
];
const STYLES = ['vintage', 'airmail', 'hearts', 'floral', 'sunset', 'night', 'watercolor', 'deco', 'kraft', 'minimal'] as const;
type Style = typeof STYLES[number];

export const CARD_COUNT = 50;
export const cardStyle = (n: number) => ({ style: STYLES[Math.floor((n - 1) / 5)] as Style, pal: PALETTES[(n - 1) % 5]! });

// cœur centré simple (chemin de 24 x 24) mis à l'échelle
const H = 'M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.2 0 3.6 1.2 5.3 3.2 1.7-2 3.1-3.2 5.3-3.2 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z';
const Heart = ({ x, y, s, fill, op = 1, rot = 0 }: { x: number; y: number; s: number; fill: string; op?: number; rot?: number }) =>
  <path d={H} fill={fill} opacity={op} transform={`translate(${x} ${y}) rotate(${rot}) scale(${s / 24}) translate(-12 -12)`} />;

function Art({ style, p, id }: { style: Style; p: Pal; id: string }) {
  switch (style) {
    case 'vintage': return <>
      <rect width="600" height="400" fill="#F4E9D4" />
      <rect x="12" y="12" width="576" height="376" fill="none" stroke={p.a} strokeOpacity=".5" strokeWidth="2" strokeDasharray="2 6" />
      <g transform="translate(486 30)"><rect width="78" height="92" fill="#fff" stroke="#D8C6A4" strokeWidth="6" strokeDasharray="4 4" /><rect x="8" y="8" width="62" height="76" fill={p.b} /><Heart x={39} y={46} s={38} fill={p.a} /></g>
      <g fill="none" stroke={p.ink} strokeOpacity=".35" strokeWidth="2"><circle cx="452" cy="82" r="30" /><circle cx="452" cy="82" r="24" />{[0, 1, 2, 3].map(i => <path key={i} d={`M470 ${64 + i * 12}q20 -8 40 0t40 0`} />)}</g>
      <path d="M40 60q30 -22 60 0t60 0 60 0" stroke={p.a} strokeOpacity=".6" strokeWidth="3" fill="none" /><Heart x={250} y={58} s={22} fill={p.a} op={.7} />
      <path d="M300 110v250" stroke={p.ink} strokeOpacity=".15" strokeWidth="2" />
    </>;
    case 'airmail': return <>
      <defs><pattern id={`am${id}`} width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="20" height="40" fill={p.a} /><rect x="20" width="20" height="40" fill="#fff" /></pattern></defs>
      <rect width="600" height="400" fill={`url(#am${id})`} /><rect x="18" y="18" width="564" height="364" rx="6" fill={p.paper} />
      <g transform="translate(500 34)"><rect width="66" height="78" rx="4" fill={p.c} stroke={p.a} strokeWidth="3" strokeDasharray="3 3" /><path d="M14 54l16-26 10 14 6-8 10 20z" fill={p.a} opacity=".75" /><circle cx="48" cy="22" r="7" fill={p.a} /></g>
      <text x="44" y="62" fontFamily="Arial, sans-serif" fontWeight="700" letterSpacing="3" fontSize="18" fill={p.a}>PAR AVION ✈</text>
    </>;
    case 'hearts': return <>
      <rect width="600" height="400" fill={p.c} />
      {Array.from({ length: 34 }, (_, i) => { const a = (i / 34) * Math.PI * 2; const x = 300 + Math.cos(a) * 270 * (1 + (i % 3) * .03); const y = 200 + Math.sin(a) * 170 * (1 + (i % 2) * .05); return <Heart key={i} x={x} y={y} s={16 + (i % 4) * 7} fill={i % 3 ? p.a : p.b} op={.55 + (i % 3) * .15} rot={(i * 23) % 40 - 20} />; })}
      <rect x="70" y="60" width="460" height="280" rx="24" fill="#fff" opacity=".86" />
    </>;
    case 'floral': {
      const flower = (x: number, y: number, r: number) => <g transform={`translate(${x} ${y})`}>{[0, 72, 144, 216, 288].map(d => <ellipse key={d} cx="0" cy={-r} rx={r * .55} ry={r} fill={p.b} stroke={p.a} strokeOpacity=".4" transform={`rotate(${d})`} />)}<circle r={r * .45} fill={p.a} /></g>;
      const leaf = (x: number, y: number, rot: number) => <path d="M0 0q20 -24 46 -6q-20 24 -46 6z" fill={p.a} opacity=".35" transform={`translate(${x} ${y}) rotate(${rot})`} />;
      return <>
        <rect width="600" height="400" fill={p.paper} />
        {leaf(60, 120, -30)}{leaf(120, 50, 20)}{leaf(470, 360, 160)}{leaf(540, 290, 210)}
        {flower(60, 60, 26)}{flower(130, 110, 16)}{flower(30, 150, 12)}{flower(540, 340, 26)}{flower(470, 300, 16)}{flower(570, 260, 12)}
      </>;
    }
    case 'sunset': return <>
      <defs><linearGradient id={`sk${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={p.b} /><stop offset="1" stopColor={p.c} /></linearGradient></defs>
      <rect width="600" height="400" fill={`url(#sk${id})`} /><circle cx="505" cy="250" r="62" fill={p.a} opacity=".85" />
      <path d="M0 290q75 -20 150 0t150 0 150 0 150 0V400H0z" fill={p.a} opacity=".35" /><path d="M0 320q75 -18 150 0t150 0 150 0 150 0V400H0z" fill={p.a} opacity=".5" />
      <path d="M90 90q10 -8 20 0q10 -8 20 0M150 70q8 -6 16 0q8 -6 16 0" stroke={p.ink} strokeWidth="2.5" fill="none" opacity=".5" />
      <rect x="40" y="110" width="380" height="180" rx="16" fill="#fff" opacity=".8" />
    </>;
    case 'night': return <>
      <defs><linearGradient id={`nt${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#141A3C" /><stop offset="1" stopColor={p.a} /></linearGradient></defs>
      <rect width="600" height="400" fill={`url(#nt${id})`} />
      {Array.from({ length: 46 }, (_, i) => <circle key={i} cx={(i * 137) % 600} cy={(i * 71) % 380 + 10} r={(i % 3) * .8 + .8} fill="#fff" opacity={.4 + (i % 4) * .15} />)}
      <path d="M520 48a38 38 0 1 0 30 62a30 30 0 1 1 -30 -62z" fill="#FFF3C4" />
      <Heart x={86} y={340} s={30} fill={p.b} op={.8} />
    </>;
    case 'watercolor': return <>
      <defs><filter id={`bl${id}`}><feGaussianBlur stdDeviation="22" /></filter></defs>
      <rect width="600" height="400" fill={p.paper} />
      <g filter={`url(#bl${id})`} opacity=".7"><circle cx="90" cy="80" r="90" fill={p.b} /><circle cx="520" cy="330" r="110" fill={p.b} /><circle cx="540" cy="70" r="60" fill={p.a} opacity=".35" /><circle cx="60" cy="340" r="50" fill={p.a} opacity=".3" /></g>
      <Heart x={530} y={80} s={34} fill={p.a} op={.7} rot={12} />
    </>;
    case 'deco': {
      const fan = (x: number, y: number, rot: number) => <g transform={`translate(${x} ${y}) rotate(${rot})`} stroke={p.a} strokeWidth="2" fill="none">{[18, 30, 42].map(r => <path key={r} d={`M0 ${r}A${r} ${r} 0 0 0 ${r} 0`} />)}<path d="M0 0L30 30M0 0L12 40M0 0L40 12" /></g>;
      return <>
        <rect width="600" height="400" fill="#16161C" />
        <rect x="16" y="16" width="568" height="368" fill="none" stroke={p.a} strokeWidth="2.5" /><rect x="26" y="26" width="548" height="348" fill="none" stroke={p.a} strokeWidth="1" />
        {fan(26, 26, 0)}{fan(574, 26, 90)}{fan(574, 374, 180)}{fan(26, 374, 270)}
        <path d="M250 60h100M270 70h60" stroke={p.a} strokeWidth="2" />
      </>;
    }
    case 'kraft': return <>
      <rect width="600" height="400" fill="#C9A47A" />
      {Array.from({ length: 30 }, (_, i) => <path key={i} d={`M0 ${i * 14}h600`} stroke="#B48E63" strokeOpacity=".25" />)}
      <rect x="30" y="30" width="540" height="340" rx="6" fill="#E9D6B8" />
      <path d="M0 330C150 300 250 360 420 320S600 300 600 300" stroke="#7A5A36" strokeWidth="3" fill="none" />
      <g transform="translate(470 290) rotate(-12)"><path d="M0 0h80v50h-80l-16 -25z" fill={p.c} stroke="#7A5A36" strokeWidth="2" /><circle cx="-4" cy="25" r="4" fill="#7A5A36" /><Heart x={42} y={25} s={26} fill={p.a} /></g>
    </>;
    default: return <>
      <rect width="600" height="400" fill="#fff" /><rect x="22" y="22" width="556" height="356" fill="none" stroke={p.a} strokeWidth="1.5" />
      <path d="M300 64c-12 -18 -44 -16 -44 10 0 22 44 42 44 42s44 -20 44 -42c0 -26 -32 -28 -44 -10z" fill="none" stroke={p.a} strokeWidth="3" />
    </>;
  }
}

const DARK: Style[] = ['night', 'deco'];
const TEXT_BOX: Partial<Record<Style, [number, number, number, number]>> = { vintage: [40, 100, 245, 270], hearts: [96, 84, 408, 232], sunset: [60, 124, 340, 152], kraft: [56, 70, 400, 200], airmail: [44, 84, 430, 270] };

export function PostCard({ n, message, from, date, small = false }: { n: number; message?: string; from?: string; date?: string; small?: boolean }) {
  const { style, pal } = cardStyle(n);
  const [x, y, w, h] = TEXT_BOX[style] ?? [70, 100, 460, 230];
  const dark = DARK.includes(style);
  const len = (message ?? '').length;
  // Taille adaptée à la longueur du texte ET à la surface du cadre du modèle (évite le texte coupé).
  const fit = Math.min(1, Math.sqrt((w * h) / (460 * 230)));
  const fs = Math.round((len > 220 ? 24 : len > 140 ? 28 : len > 70 ? 34 : 42) * fit);
  return (
    <svg className={`postcard${small ? ' small' : ''}`} viewBox="0 0 600 400" role="img" aria-label={message ? `${message}${from ? ` — ${from}` : ''}` : `#${n}`}>
      <Art style={style} p={pal} id={String(n)} />
      {!small && message && <foreignObject x={x} y={y} width={w} height={h}>
        <div className="pc-text" style={{ color: dark ? '#FFF6E6' : pal.ink, fontSize: fs }}>
          <p>{message}</p>
          {(from || date) && <p className="pc-sign">{from ? `— ${from}` : ''}{date ? <span>{date}</span> : null}</p>}
        </div>
      </foreignObject>}
      {small && <text x="300" y="215" textAnchor="middle" fontFamily="'Dancing Script', 'Segoe Script', cursive" fontSize="48" fill={dark ? '#FFF6E6' : pal.ink} opacity=".75">♥</text>}
    </svg>
  );
}

export const styleLabel = (t: WebTexts, n: number) => {
  const { style } = cardStyle(n);
  return ({ vintage: t.pcVintage, airmail: t.pcAirmail, hearts: t.pcHearts, floral: t.pcFloral, sunset: t.pcSunset, night: t.pcNight, watercolor: t.pcWatercolor, deco: t.pcDeco, kraft: t.pcKraft, minimal: t.pcMinimal } as Record<string, string>)[style] ?? '';
};
