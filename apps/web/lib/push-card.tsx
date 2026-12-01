'use client';
// Carte « Notifications sur cet appareil » (Réglages, et rappel à l'accueil tant qu'elles sont coupées).
import { useEffect, useState } from 'react';
import { useI18n } from './i18n';
import { disablePush, enablePush, pushState, type PushState } from './push';

export function PushCard({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const [st, setSt] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { void pushState().then(setSt); try { setHidden(compact && localStorage.getItem('guiggol.pushPrompt') === 'no'); } catch { /* ignoré */ } }, [compact]);
  if (!st || st === 'unsupported' || (compact && (st === 'on' || hidden))) return null;
  const act = async (fn: () => Promise<PushState>) => { setBusy(true); try { setSt(await fn()); } catch { setSt(await pushState()); } finally { setBusy(false); } };
  return (
    <section className={`card push-card${compact ? ' compact' : ''}`} aria-labelledby="push-title">
      <p className="row"><strong id="push-title">🔔 {t.pushTitle}</strong>{compact && <button type="button" className="link" onClick={() => { setHidden(true); try { localStorage.setItem('guiggol.pushPrompt', 'no'); } catch { /* ignoré */ } }} aria-label={t.cancel}>✕</button>}</p>
      {st === 'on' && <><p className="ok small">✓ {t.pushOn}</p><button type="button" className="ghost" disabled={busy} onClick={() => void act(disablePush)}>{t.pushDisable}</button></>}
      {st === 'off' && <><p className="muted small">{t.pushWhy}</p><button type="button" disabled={busy} onClick={() => void act(enablePush)}>{t.pushEnable}</button></>}
      {st === 'denied' && <p className="info-box">{t.pushDenied}</p>}
      {st === 'needs-install' && <p className="info-box">{t.pushInstall}</p>}
    </section>
  );
}
