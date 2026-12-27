/**
 * "Esta pessoa pode fazer isto?" na demo: a mesma regra de
 * `backend/apps/users/access.py` (ADR-054), sobre a mesma lista e as mesmas
 * travas (`permissionCatalog.json`, comparado com o backend por um teste).
 *
 * Funções puras: recebem o que já foi mudado pelo site (`changed`).
 */
import type {
  PermissionCell,
  PermissionCode,
  PermissionTable,
  RoleKey,
} from '@/services/permissionService';
import catalog from './permissionCatalog.json';

interface CatalogPermission {
  key: PermissionCode;
  label: string;
  needs_panel: boolean;
  initial: RoleKey[];
  /** Cargo → motivo. A célula travada fica no valor inicial. */
  locks: Partial<Record<RoleKey, string>>;
}

const { roles: ROLES, groups: GROUPS } = catalog as unknown as {
  roles: PermissionTable['roles'];
  groups: {
    key: string;
    label: string;
    description: string;
    permissions: CatalogPermission[];
  }[];
};
const PERMISSIONS = new Map(
  GROUPS.flatMap((group) => group.permissions).map((permission) => [
    permission.key,
    permission,
  ]),
);

/** Só as células mudadas, como a tabela `role_permissions`. */
export type ChangedPermissions = Partial<Record<string, boolean>>;

export const cellKey = (role: RoleKey, code: PermissionCode) =>
  `${role}:${code}`;

interface Person {
  role: RoleKey;
  is_banned: boolean;
}

export const isRole = (value: unknown): value is RoleKey =>
  ROLES.some((role) => role.key === value);
export const isPermission = (value: unknown): value is PermissionCode =>
  PERMISSIONS.has(value as PermissionCode);

/** O valor da célula, como a tela mostra. A trava vence o que foi salvo. */
export function cellValue(
  changed: ChangedPermissions,
  role: RoleKey,
  code: PermissionCode,
): boolean {
  const { initial, locks } = PERMISSIONS.get(code)!;
  const start = initial.includes(role);
  return locks[role] ? start : (changed[cellKey(role, code)] ?? start);
}

export const roleCan = (
  changed: ChangedPermissions,
  role: RoleKey,
  code: PermissionCode,
): boolean =>
  cellValue(changed, role, code) &&
  (!PERMISSIONS.get(code)!.needs_panel ||
    cellValue(changed, role, 'panel.access'));

/** Conta suspensa não pode nada, seja qual for o cargo. */
export const personCan = (
  changed: ChangedPermissions,
  person: Person | null | undefined,
  code: PermissionCode,
): boolean =>
  !!person && !person.is_banned && roleCan(changed, person.role, code);

/** A lista que `/auth/me/` traz. */
export const personPermissions = (
  changed: ChangedPermissions,
  person: Person,
): PermissionCode[] =>
  [...PERMISSIONS.keys()].filter((code) => personCan(changed, person, code));

/** Trava fixa da célula ou, na coluna Admin, para quem não é dev. */
const lockFor = (actor: Person, role: RoleKey, code: PermissionCode) =>
  PERMISSIONS.get(code)!.locks[role] ??
  (role === 'admin' && actor.role !== 'dev'
    ? catalog.refusals.admin_column
    : null);

/** Ninguém concede o que o próprio cargo não tem. */
const grantRefusal = (
  changed: ChangedPermissions,
  actor: Person,
  code: PermissionCode,
) => (personCan(changed, actor, code) ? null : catalog.refusals.cannot_grant);

/** A célula como o endpoint a devolve para quem está olhando. */
export function cellFor(
  changed: ChangedPermissions,
  actor: Person,
  role: RoleKey,
  code: PermissionCode,
): PermissionCell {
  const allowed = cellValue(changed, role, code);
  return {
    allowed,
    lock_reason:
      lockFor(actor, role, code) ??
      (allowed ? null : grantRefusal(changed, actor, code)),
  };
}

/** Por que o servidor recusaria esta mudança. `null` = aceita. */
export function changeRefusal(
  changed: ChangedPermissions,
  actor: Person,
  role: RoleKey,
  code: PermissionCode,
  allowed: boolean,
): string | null {
  const lock = lockFor(actor, role, code);
  if (lock || !allowed || cellValue(changed, role, code)) return lock;
  return grantRefusal(changed, actor, code);
}

export const permissionTable = (
  changed: ChangedPermissions,
  viewer: Person,
): PermissionTable => ({
  roles: ROLES,
  groups: GROUPS.map(({ key, label, description, permissions }) => ({
    key,
    label,
    description,
    permissions: permissions.map((permission) => ({
      key: permission.key,
      label: permission.label,
      needs_panel: permission.needs_panel,
      roles: Object.fromEntries(
        ROLES.map((role) => [
          role.key,
          cellFor(changed, viewer, role.key, permission.key),
        ]),
      ) as Record<RoleKey, PermissionCell>,
    })),
  })),
});
