// Cycle de vie du compte (Phase 2, B-19 et B-20) sur la vraie base :
// - quitter l'espace couple (D-024) : l'espace est dissous, chacun garde ce qu'il a créé, tous les partages
//   tombent (déclencheur SQL), chacun peut ensuite créer un nouvel espace ;
// - supprimer son compte (D-023) : accès bloqué tout de suite, contenus retirés, photos effacées du stockage,
//   effacement définitif de la ligne après 30 jours (purge) ;
// - exporter ses données (B-20) : archive JSON documentée, uniquement ce qui appartient à la personne.
import type { Repo, Clock, PasswordHasher } from './ports.ts';
import { AppError } from './ports.ts';
import { actorContext } from './access.ts';
import type { MemoriesRepo, MemoriesService } from './memories.service.ts';
import type { ObjectStore } from '../infra/storage.ts';

export interface LifecycleRepo {
  /** Atomique : les deux membres quittent, l'espace passe « dissous ». Renvoie les membres concernés. */
  dissolveCouple(coupleId: string, at: Date): Promise<string[]>;
  /** Atomique : compte « supprimé », canaux, mot de passe, comptes externes et sessions retirés, contenus supprimés. */
  softDeleteUser(userId: string, at: Date): Promise<void>;
  /** Efface définitivement les comptes supprimés avant `before`. */
  purgeUsers(before: Date): Promise<number>;
  coupleInfo(coupleId: string): Promise<{ createdAt: Date; since: string | null } | null>;
}

export const DELETE_WORDS = { fr: 'SUPPRIMER', en: 'DELETE', zh: '删除' } as const;
const RECENT_LOGIN_MS = 15 * 60 * 1000;
export const ACCOUNT_RETENTION_DAYS = 30;

export class LifecycleService {
  constructor(private d: { repo: Repo; life: LifecycleRepo; memories: MemoriesRepo; memoriesService: MemoriesService; store: ObjectStore; hasher: PasswordHasher; clock: Clock }) {}

  async leaveCouple(userId: string) {
    const { coupleId } = await actorContext(this.d.repo, userId);
    if (!coupleId) throw new AppError('no_couple', 409);
    const members = await this.d.life.dissolveCouple(coupleId, this.d.clock.now());
    await this.d.memories.event(coupleId, 'couple.dissolved', coupleId);
    await this.d.repo.audit({ actorId: userId, action: 'couple.left', resourceId: coupleId, meta: { members: members.length } });
    return { ok: true };
  }

  /**
   * Confirmation : le mot « SUPPRIMER » (dans la langue du compte) et le mot de passe ; un compte sans mot de passe
   * (connexion Google, Facebook, Apple) doit s'être connecté il y a moins de 15 minutes.
   */
  async deleteAccount(userId: string, sessionId: string, confirm: { word: string; password?: string | undefined }) {
    const { user } = await actorContext(this.d.repo, userId);
    if (confirm.word.trim().toUpperCase() !== DELETE_WORDS[user.locale].toUpperCase()) throw new AppError('confirmation_mismatch');
    const stored = await this.d.repo.getPassword(userId);
    if (stored) {
      if (!confirm.password || !(await this.d.hasher.verify(stored, confirm.password))) throw new AppError('invalid_credentials', 401);
    } else {
      const s = (await this.d.repo.sessionsOf(userId)).find(x => x.id === sessionId);
      if (!s || this.d.clock.now().getTime() - s.createdAt.getTime() > RECENT_LOGIN_MS) throw new AppError('recent_login_required', 401);
    }
    const now = this.d.clock.now();
    const { coupleId } = await actorContext(this.d.repo, userId);
    if (coupleId) {
      await this.d.life.dissolveCouple(coupleId, now);
      await this.d.memories.event(coupleId, 'couple.dissolved', coupleId);
    }
    await this.d.repo.audit({ actorId: userId, action: 'account.deleted', resourceId: userId });
    await this.d.life.softDeleteUser(userId, now);
    await this.d.memoriesService.purge(1000).catch(() => undefined);
    return { ok: true };
  }

  /** Purge horaire : objets restants, puis comptes supprimés depuis plus de 30 jours. */
  async purge() {
    const objects = await this.d.memoriesService.purge(500);
    const users = await this.d.life.purgeUsers(new Date(this.d.clock.now().getTime() - ACCOUNT_RETENTION_DAYS * 86400_000));
    return { objects, users };
  }

  async export(userId: string) {
    const { user, coupleId } = await actorContext(this.d.repo, userId);
    const now = this.d.clock.now();
    const channels = (await this.d.repo.channelsOf(userId)).filter(c => c.verifiedAt).map(c => ({ kind: c.kind, value: c.value, verifiedAt: c.verifiedAt!.toISOString() }));
    const sessions = (await this.d.repo.sessionsOf(userId)).filter(s => !s.revokedAt && s.expiresAt > now).map(s => ({ device: s.device, createdAt: s.createdAt.toISOString() }));
    const couple = coupleId ? await this.d.life.coupleInfo(coupleId) : null;
    const memories = [];
    for (const r of await this.d.memories.listOwn(userId)) {
      if (r.deletedAt) continue;
      const photo = r.media && r.media.backupState === 'saved'
        ? { type: r.media.mime, size: r.media.size, sha256: r.media.sha256.toString('hex'), download: await this.d.store.presignGet(r.media.storageKey, 3600, `guiggol-${r.id}.${r.media.mime.split('/')[1]}`) }
        : null;
      memories.push({ id: r.id, title: r.title, note: r.note, takenOn: r.takenOn, createdAt: r.createdAt.toISOString(), sharedWithPartner: r.shareCoupleIds.length > 0, photo });
    }
    await this.d.repo.audit({ actorId: userId, action: 'account.exported', resourceId: userId, meta: { memories: memories.length } });
    return {
      format: 'guiggol-export-v1',
      exportedAt: now.toISOString(),
      readme: README[user.locale],
      profile: { displayName: user.displayName, birthDate: user.birthDate, country: user.country, language: user.locale, createdAt: user.createdAt.toISOString() },
      channels, sessions,
      couple: couple ? { createdAt: couple.createdAt.toISOString(), since: couple.since } : null,
      memories,
    };
  }
}

const README = {
  fr: 'Export GUIGGOL : vos informations de compte et les souvenirs que vous avez créés. Les contenus de votre partenaire n’y figurent pas. Les liens « download » des photos sont valables 1 heure : téléchargez-les tout de suite ; l’empreinte sha256 permet de vérifier chaque fichier.',
  en: 'GUIGGOL export: your account information and the memories you created. Your partner’s content is not included. Photo “download” links are valid for 1 hour: download them right away; the sha256 checksum lets you verify each file.',
  zh: 'GUIGGOL 数据导出：您的账户信息和您创建的回忆。不包含您伴侣的内容。照片的“download”链接有效期为 1 小时，请立即下载；可用 sha256 校验值核对每个文件。',
} as const;
