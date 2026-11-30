import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminCan, type AdminAction } from '../src/admin-policy.ts';
import { can } from '../src/access-policy.ts';

const superAdmin = { roles: ['super_admin'] as const, twoFactorVerified: true, sessionRevoked: false };

test('super administrateur : gère toute la plateforme', () => {
  for (const a of ['view_metrics', 'view_account_status', 'suspend_account', 'restore_account', 'handle_report', 'review_certification', 'reply_support', 'manage_roles', 'manage_settings'] as AdminAction[])
    assert.deepEqual(adminCan(superAdmin, a), { allowed: true }, a);
});

test('personne, même le super administrateur, ne lit le contenu privé', () => {
  assert.equal(adminCan(superAdmin, 'read_private_content').allowed, false);
  // La politique des couples ne connaît aucun rôle : un administrateur hors du couple n'a aucun accès.
  const admin = { userId: 'admin', sessionRevoked: false, activeCoupleId: null };
  assert.equal(can(admin, 'read', { ownerUserId: 'awa', deleted: false, activeShareCoupleIds: ['c1'] }).allowed, false);
});

test('double authentification obligatoire ; session révoquée refusée', () => {
  assert.deepEqual(adminCan({ ...superAdmin, twoFactorVerified: false }, 'view_metrics'), { allowed: false, reason: 'two_factor_required' });
  assert.deepEqual(adminCan({ ...superAdmin, sessionRevoked: true }, 'view_metrics'), { allowed: false, reason: 'session_revoked' });
});

test('modérateur et assistance : droits limités', () => {
  const mod = { roles: ['moderator'] as const, twoFactorVerified: true, sessionRevoked: false };
  const sup = { roles: ['support'] as const, twoFactorVerified: true, sessionRevoked: false };
  assert.equal(adminCan(mod, 'handle_report').allowed, true);
  assert.equal(adminCan(mod, 'manage_roles').allowed, false);
  assert.equal(adminCan(sup, 'reply_support').allowed, true);
  assert.equal(adminCan(sup, 'suspend_account').allowed, false);
  assert.equal(adminCan(null, 'view_metrics').allowed, false);
  assert.equal(adminCan({ roles: [], twoFactorVerified: true, sessionRevoked: false }, 'view_metrics').allowed, false);
});
