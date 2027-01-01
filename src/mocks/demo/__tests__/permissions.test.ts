/**
 * A regra das permissões na demo: a mesma de `access.py` (ADR-054). A lista,
 * os valores iniciais e as travas vêm de `permissionCatalog.json`, que um
 * teste do Django compara com o catálogo do backend.
 */
import { describe, expect, it } from 'vitest';
import { PERMISSION_CODES, type RoleKey } from '@/services/permissionService';
import {
  changeRefusal,
  permissionTable,
  personCan,
  personPermissions,
  roleCan,
  type ChangedPermissions,
} from '../permissions';

const person = (role: RoleKey, is_banned = false) => ({ role, is_banned });
const cell = (
  changed: ChangedPermissions,
  viewer: RoleKey,
  role: RoleKey,
  code: string,
) =>
  permissionTable(changed, person(viewer))
    .groups.flatMap((group) => group.permissions)
    .find((permission) => permission.key === code)!.roles[role];

const CANNOT_GRANT =
  'Seu cargo não tem esta permissão, por isso você não pode concedê-la.';

describe('permissões da demo', () => {
  it('a lista de códigos do site é a do catálogo', () => {
    const inTable = permissionTable({}, person('dev')).groups.flatMap((group) =>
      group.permissions.map((permission) => permission.key),
    );
    expect(inTable).toEqual([...PERMISSION_CODES]);
  });

  it('com os valores iniciais, cada cargo pode o que já podia', () => {
    expect(personPermissions({}, person('dev'))).toHaveLength(17);
    expect(personPermissions({}, person('admin'))).toHaveLength(16);
    expect(personPermissions({}, person('editor'))).toEqual([
      'comments.create',
      'comments.delete_own',
      'users.view',
      'bans.request',
      'articles.create',
      'articles.manage_own',
      'panel.access',
    ]);
    expect(personPermissions({}, person('user'))).toEqual([
      'comments.create',
      'comments.delete_own',
    ]);
  });

  it('conta suspensa não pode nada, seja qual for o cargo', () => {
    expect(personPermissions({}, person('dev', true))).toEqual([]);
    expect(personCan({}, person('editor', true), 'panel.access')).toBe(false);
    expect(personCan({}, null, 'comments.create')).toBe(false);
  });

  it('sem "Entrar no Painel", o que só existe no Painel não vale, mas fica salvo', () => {
    const changed = { 'editor:panel.access': false };
    expect(roleCan(changed, 'editor', 'users.view')).toBe(false);
    expect(roleCan(changed, 'editor', 'articles.create')).toBe(true);
    expect(cell(changed, 'dev', 'editor', 'users.view').allowed).toBe(true);
  });

  it('a trava vence o valor salvo', () => {
    const changed = {
      'dev:metrics.view': false,
      'user:panel.access': true,
      'editor:permissions.manage': true,
    };
    expect(roleCan(changed, 'dev', 'metrics.view')).toBe(true);
    expect(roleCan(changed, 'user', 'panel.access')).toBe(false);
    expect(roleCan(changed, 'editor', 'permissions.manage')).toBe(false);
  });

  it('a coluna Admin é só do dev', () => {
    expect(cell({}, 'dev', 'admin', 'metrics.view').lock_reason).toBeNull();
    expect(cell({}, 'admin', 'admin', 'metrics.view').lock_reason).toBe(
      'Só o dev muda as permissões do cargo Administrador.',
    );
  });

  it('ninguém concede o que o próprio cargo não tem; desligar pode', () => {
    const changed = { 'admin:metrics.view': false };
    expect(
      changeRefusal(changed, person('admin'), 'editor', 'metrics.view', true),
    ).toBe(CANNOT_GRANT);
    expect(cell(changed, 'admin', 'editor', 'metrics.view')).toEqual({
      allowed: false,
      lock_reason: CANNOT_GRANT,
    });

    const on = { ...changed, 'editor:metrics.view': true };
    expect(
      changeRefusal(on, person('admin'), 'editor', 'metrics.view', false),
    ).toBeNull();
    expect(cell(on, 'admin', 'editor', 'metrics.view')).toEqual({
      allowed: true,
      lock_reason: null,
    });
    expect(
      changeRefusal(changed, person('dev'), 'editor', 'metrics.view', true),
    ).toBeNull();
  });

  it('pedir o valor que já vale não é recusado, como no servidor', () => {
    const changed = { 'admin:metrics.view': false };
    expect(
      changeRefusal(changed, person('admin'), 'editor', 'metrics.view', false),
    ).toBeNull();
    // Travada recusa sempre, mesmo sem mudança.
    expect(changeRefusal({}, person('dev'), 'dev', 'metrics.view', true)).toBe(
      'O cargo Dev tem sempre todas as permissões.',
    );
  });
});
