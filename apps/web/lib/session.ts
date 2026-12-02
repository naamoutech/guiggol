'use client';
// Chargement du compte connecté ; renvoie vers la connexion si la session est refusée (révoquée, expirée).
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, type Me } from './api';

export function useMe() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null); const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try { setMe(await api<Me>('/me')); setError(null); try { localStorage.setItem('guiggol.hadAccount', '1'); } catch { /* ignoré */ } }
    catch (x) { if (x instanceof ApiError && x.status === 401) router.replace('/connexion'); else setError(x instanceof ApiError ? x.code : 'default'); }
  }, [router]);
  useEffect(() => { void reload(); }, [reload]);
  return { me, error, reload, setError };
}
