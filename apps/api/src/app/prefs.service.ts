// Réglages personnels (Profil › Réglages, D-049). Les confirmations de lecture sont réciproques :
// si l'un des deux les coupe, aucun des deux ne voit « Lu ».
export const PREF_DEFAULTS = { messages: true, reminders: true, news: false, lockPreview: false, readReceipts: true };
export type Prefs = typeof PREF_DEFAULTS;
export type PrefKey = keyof Prefs;
export const PREF_KEYS = Object.keys(PREF_DEFAULTS) as PrefKey[];

export interface PrefsRepo {
  get(userId: string): Promise<Partial<Prefs>>;
  merge(userId: string, patch: Partial<Prefs>): Promise<Partial<Prefs>>;
  providers(userId: string): Promise<string[]>;
  setLook(userId: string, look: { avatar?: string | null | undefined; gender?: 'male' | 'female' | undefined }): Promise<void>;
}

export class PrefsService {
  constructor(private repo: PrefsRepo) {}
  async get(userId: string): Promise<Prefs> { return { ...PREF_DEFAULTS, ...pick(await this.repo.get(userId)) }; }
  async set(userId: string, patch: { [K in PrefKey]?: boolean | undefined }): Promise<Prefs> { return { ...PREF_DEFAULTS, ...pick(await this.repo.merge(userId, pick(patch))) }; }
  async settings(userId: string) { return { prefs: await this.get(userId), providers: await this.repo.providers(userId) }; }
  /** Avatar (signe ou aucun = avatar selon le genre) et genre, modifiables dans Profil. */
  async setLook(userId: string, look: { avatar?: string | null | undefined; gender?: 'male' | 'female' | undefined }) { await this.repo.setLook(userId, look); return { ok: true }; }
  async readReceipts(userId: string) { return (await this.get(userId)).readReceipts; }
}

function pick(x: { [K in PrefKey]?: boolean | undefined }): Partial<Prefs> {
  const out: Partial<Prefs> = {};
  for (const k of PREF_KEYS) if (typeof x[k] === 'boolean') out[k] = x[k];
  return out;
}
