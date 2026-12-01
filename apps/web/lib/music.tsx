'use client';
// Musique d'ambiance (D-030, D-031) : un morceau sans paroles par apparence, jamais lancé tout seul,
// jamais mémorisé (repart coupée à chaque ouverture). Un seul bouton ♪.
import { useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n';
import { useTheme, THEME_META } from './theme';

export function MusicButton() {
  const { t } = useI18n(); const { theme } = useTheme();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);

  // Changement d'apparence pendant la lecture : on passe au morceau de la nouvelle apparence.
  useEffect(() => {
    const a = audio.current; if (!a) return;
    a.src = `/music/${THEME_META[theme].music}.mp3`;
    if (on) void a.play().catch(() => setOn(false));
  }, [theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { audio.current?.pause(); }, []);

  const toggle = () => {
    if (!audio.current) { audio.current = new Audio(`/music/${THEME_META[theme].music}.mp3`); audio.current.loop = true; audio.current.volume = 0.5; }
    const a = audio.current;
    if (on) { a.pause(); setOn(false); }
    else { a.play().then(() => setOn(true), () => setOn(false)); }
  };

  return (
    <button type="button" className="musicbtn" aria-pressed={on} onClick={toggle} title={t.musicHint} aria-label={on ? t.musicOn : t.musicOff}>
      <span aria-hidden="true">♪</span> <span className="music-label">{on ? t.musicOn : t.musicOff}</span>
    </button>
  );
}
