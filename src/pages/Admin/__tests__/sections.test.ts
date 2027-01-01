/** Qual seção cada permissão abre, e para onde vai quem não pode abrir uma. */
import { describe, expect, it } from 'vitest';
import type { PermissionCode } from '@/services/permissionService';
import { initialPermissions } from '@/test/auth';
import {
  ADMIN_PATHS,
  canOpen,
  resolveSection,
  type AdminSection,
} from '../sections';

const having =
  (...codes: PermissionCode[]) =>
  (code: PermissionCode) =>
    codes.includes(code);
const SECTIONS = Object.keys(ADMIN_PATHS) as AdminSection[];

describe('seções do Painel', () => {
  it.each<[PermissionCode, AdminSection[]]>([
    ['users.view', ['pessoas']],
    ['permissions.manage', ['permissoes']],
    ['bans.apply', ['banimentos']],
    ['bans.review', ['banimentos']],
    ['articles.create', ['publicacoes']],
    ['articles.manage_own', ['publicacoes']],
    ['articles.edit_others', ['publicacoes']],
    ['articles.delete_others', ['publicacoes']],
    ['articles.review', ['publicacoes']],
    ['metrics.view', ['metricas']],
    ['bans.request', []],
    ['users.view_email', []],
    ['panel.access', []],
  ])('%s abre só %j', (code, sections) => {
    expect(SECTIONS.filter((key) => canOpen(key, having(code)))).toEqual(
      sections,
    );
  });

  it('com os valores iniciais, cada cargo tem as seções de sempre', () => {
    const open = (role: 'dev' | 'admin' | 'editor') =>
      SECTIONS.filter((key) =>
        canOpen(key, having(...initialPermissions(role))),
      );
    expect(open('dev')).toEqual(SECTIONS);
    expect(open('admin')).toEqual(SECTIONS);
    expect(open('editor')).toEqual(['pessoas', 'publicacoes']);
  });

  it('seção fechada leva para a primeira permitida', () => {
    const can = having('articles.create', 'metrics.view');
    const first = {
      section: 'publicacoes',
      redirectTo: ADMIN_PATHS.publicacoes,
    };
    expect(resolveSection('/admin', can)).toEqual(first);
    expect(resolveSection(ADMIN_PATHS.pessoas, can)).toEqual(first);
    expect(resolveSection(ADMIN_PATHS.banimentos, can)).toEqual(first);
    expect(resolveSection(ADMIN_PATHS.metricas, can)).toEqual({
      section: 'metricas',
    });
  });

  it('sem nenhuma seção, fica onde está (nada de redirecionar sem fim)', () => {
    const none = having('panel.access');
    expect(resolveSection('/admin', none)).toEqual({ section: null });
    expect(resolveSection(ADMIN_PATHS.pessoas, none)).toEqual({
      section: null,
    });
  });

  it('endereço que não existe continua 404', () => {
    expect(resolveSection('/admin/nada', having())).toBeNull();
  });
});
