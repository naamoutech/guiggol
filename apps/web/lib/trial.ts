'use client';
// Compte à rebours de l'essai gratuit du couple (D-068) : calé sur l'heure du serveur (une horloge de
// téléphone fausse ne change rien), mis à jour chaque minute.
import { useEffect, useState } from 'react';
import type { Me } from './api';
import type { WebTexts } from './texts';

export function useTrial(me: Me | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  const [offset, setOffset] = useState(0);
  useEffect(() => { if (me?.trial) setOffset(Date.parse(me.trial.serverNow) - Date.now()); }, [me?.trial]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(i); }, []);
  if (!me?.trial) return null;
  const end = Date.parse(me.trial.endsAt), start = Date.parse(me.trial.startedAt), cur = now + offset;
  const left = Math.max(0, end - cur);
  const d = Math.floor(left / 86400_000), h = Math.floor(left % 86400_000 / 3600_000), m = Math.floor(left % 3600_000 / 60_000);
  const day = Math.min(me.trial.days, Math.max(1, Math.ceil((cur - start) / 86400_000)));
  return { over: left <= 0, d, h, m, day, days: me.trial.days, progress: Math.min(1, Math.max(0, (cur - start) / (end - start))), endsAt: new Date(end) };
}

export function trialText(t: WebTexts, tr: NonNullable<ReturnType<typeof useTrial>>) {
  if (tr.over) return t.subTrialOver;
  if (tr.d >= 1) return t.subTrialLeftDH.replace('{d}', String(tr.d)).replace('{h}', String(tr.h));
  return t.subTrialLeftHM.replace('{h}', String(tr.h)).replace('{m}', String(tr.m).padStart(2, '0'));
}

/** Prix unique du forfait Pro (D-089), toujours en dollars US, écrit à la façon de la langue. */
export function priceLabel(locale: string): string {
  return locale === 'en' ? '$4.99' : locale === 'zh' ? '4.99 美元' : '4,99 $';
}
