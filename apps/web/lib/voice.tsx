'use client';
// Messages vocaux (D-047) : enregistrement avec le micro du téléphone, envoi direct au stockage privé,
// lecture avec bouton ▶ et barre de progression. Le micro n'est utilisé qu'après accord du navigateur.
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { putPhoto } from './photo';
import { useI18n } from './i18n';

export const VOICE_MAX_MS = 120_000;
const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/aac'];

export const canRecord = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
export const fmt = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Enregistreur : start() demande le micro ; stop() rend le fichier ; cancel() jette tout. */
export function useRecorder(onDone: (blob: Blob, mime: string, durationMs: number) => void) {
  const rec = useRef<MediaRecorder | null>(null); const chunks = useRef<Blob[]>([]); const began = useRef(0); const keep = useRef(true);
  const [elapsed, setElapsed] = useState(0); const [recording, setRecording] = useState(false);
  useEffect(() => { if (!recording) return; const id = setInterval(() => { const e = Date.now() - began.current; setElapsed(e); if (e >= VOICE_MAX_MS) rec.current?.stop(); }, 200); return () => clearInterval(id); }, [recording]);
  const start = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mime = MIMES.find(m => MediaRecorder.isTypeSupported?.(m)) ?? '';
    const r = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    chunks.current = []; keep.current = true;
    r.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach(tr => tr.stop());
      setRecording(false);
      const duration = Date.now() - began.current;
      const type = (r.mimeType || mime || 'audio/webm').split(';')[0]!;
      if (keep.current && duration >= 600) onDone(new Blob(chunks.current, { type }), type, Math.min(duration, VOICE_MAX_MS));
    };
    rec.current = r; began.current = Date.now(); setElapsed(0); setRecording(true); r.start(250);
  };
  const stop = () => { keep.current = true; rec.current?.stop(); };
  const cancel = () => { keep.current = false; rec.current?.stop(); };
  return { start, stop, cancel, recording, elapsed };
}

async function sha256Hex(b: Blob) {
  const d = await crypto.subtle.digest('SHA-256', await b.arrayBuffer());
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/** Envoie un vocal : création, envoi direct du fichier, vérification par le serveur. */
export async function sendVoice<T>(clientId: string, blob: Blob, mime: string, durationMs: number): Promise<T> {
  const r = await api<{ message: T & { id: string }; upload: { url: string; headers: Record<string, string> } | null }>('/messages/voice', { clientId, mime, size: blob.size, sha256: await sha256Hex(blob), durationMs: Math.round(durationMs) });
  if (r.upload) await putPhoto(r.upload, blob);
  return api<T>(`/messages/${r.message.id}/complete`, {});
}

/** Lecteur dans la bulle : ▶ / ❚❚, progression, durée. */
export function VoicePlayer({ id, durationMs }: { id: string; durationMs: number }) {
  const { t } = useI18n();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false); const [pos, setPos] = useState(0);
  useEffect(() => () => { audio.current?.pause(); }, []);
  const toggle = () => {
    if (!audio.current) {
      const a = new Audio(`/api/messages/${id}/audio`); audio.current = a;
      a.ontimeupdate = () => setPos(a.currentTime * 1000);
      a.onended = () => { setPlaying(false); setPos(0); };
      a.onpause = () => setPlaying(false); a.onplay = () => setPlaying(true);
    }
    const a = audio.current;
    if (a.paused) void a.play().catch(() => setPlaying(false)); else a.pause();
  };
  const pct = Math.min(100, (pos / durationMs) * 100);
  return (
    <span className="voice">
      <button type="button" className="voice-play" onClick={toggle} aria-label={playing ? t.voicePause : t.voicePlay}>
        {playing
          ? <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /></svg>
          : <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>}
      </button>
      <span className="voice-track" aria-hidden="true"><span className="voice-fill" style={{ width: `${pct}%` }} /></span>
      <span className="voice-time">{fmt(playing || pos ? pos : durationMs)}</span>
    </span>
  );
}

/** Emojis les plus utilisés entre partenaires (insérés dans le message à l'endroit du curseur). */
export const EMOJIS = ['❤️', '😍', '🥰', '😘', '💕', '💖', '💛', '🌹', '😊', '😂', '🤣', '😅', '😉', '😇', '🤗', '😌', '😢', '😭', '🥺', '😔', '😡', '😴', '🤔', '🙄', '😎', '🤩', '👍', '👏', '🙏', '💪', '👌', '🤝', '🎉', '🎂', '🎁', '☕', '🍽️', '🌙', '☀️', '✨', '🔥', '💯', '🏠', '✈️', '📞', '💤', '🫶', '👫'];
