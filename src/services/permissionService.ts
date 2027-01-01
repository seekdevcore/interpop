import api from './api';
import type { ApiUser } from './authService';

/**
 * As permissões do backend (`permission_catalog.py`, ADR-054). O nome aqui é o
 * mesmo que o endpoint exige; um teste compara esta lista com o catálogo.
 */
export const PERMISSION_CODES = [
  'comments.create',
  'comments.delete_own',
  'comments.delete_others',
  'users.view',
  'users.view_email',
  'bans.request',
  'bans.review',
  'bans.apply',
  'bans.apply_admin',
  'articles.create',
  'articles.manage_own',
  'articles.edit_others',
  'articles.delete_others',
  'articles.review',
  'panel.access',
  'metrics.view',
  'permissions.manage',
] as const;

export type PermissionCode = (typeof PERMISSION_CODES)[number];

export type RoleKey = ApiUser['role'];

export interface PermissionCell {
  allowed: boolean;
  /** Por que quem está vendo não muda esta célula. `null` = pode mudar. */
  lock_reason: string | null;
}

export interface PermissionRow {
  key: PermissionCode;
  label: string;
  /** Só existe no Painel: sem "Entrar no Painel", o valor fica salvo e não
   *  vale. */
  needs_panel: boolean;
  roles: Record<RoleKey, PermissionCell>;
}

export interface PermissionGroup {
  key: string;
  label: string;
  description: string;
  permissions: PermissionRow[];
}

export interface PermissionTable {
  roles: { key: RoleKey; label: string }[];
  groups: PermissionGroup[];
}

export interface PermissionChange {
  role: RoleKey;
  permission: PermissionCode;
  allowed: boolean;
}

export const permissionService = {
  table: () => api.get<PermissionTable>('/api/v1/auth/permissions/'),
  /** Devolve a célula nova. O `lock_reason` pode ter mudado: ninguém concede
   *  de novo o que o próprio cargo não tem. */
  change: (change: PermissionChange) =>
    api.patch<PermissionChange & PermissionCell>(
      '/api/v1/auth/permissions/',
      change,
    ),
};
