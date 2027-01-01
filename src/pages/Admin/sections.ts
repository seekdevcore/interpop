/** Endereços do Painel, um por seção, e a permissão que abre cada uma. */
import type { PermissionCode } from '@/services/permissionService';

export type AdminSection =
  | 'pessoas'
  | 'permissoes'
  | 'banimentos'
  | 'publicacoes'
  | 'metricas';

export const ADMIN_ROOT = '/admin';

export const ADMIN_PATHS: Record<AdminSection, string> = {
  pessoas: '/admin/usuarios',
  permissoes: '/admin/usuarios/permissoes',
  banimentos: '/admin/usuarios/banimentos',
  publicacoes: '/admin/publicacoes',
  metricas: '/admin/metricas',
};

const SECTIONS = Object.keys(ADMIN_PATHS) as AdminSection[];

/** Basta uma delas. São as mesmas que os endpoints da seção exigem. */
const SECTION_PERMISSIONS: Record<AdminSection, PermissionCode[]> = {
  pessoas: ['users.view'],
  permissoes: ['permissions.manage'],
  banimentos: ['bans.apply', 'bans.review'],
  publicacoes: [
    'articles.create',
    'articles.manage_own',
    'articles.edit_others',
    'articles.delete_others',
    'articles.review',
  ],
  metricas: ['metrics.view'],
};

type Can = (code: PermissionCode) => boolean;

export const canOpen = (section: AdminSection, can: Can) =>
  SECTION_PERMISSIONS[section].some(can);

interface ResolvedSection {
  /** `null`: o cargo entra no Painel, mas não tem nenhuma seção. */
  section: AdminSection | null;
  /** Preenchido quando o endereço aberto tem de ser trocado por outro. */
  redirectTo?: string;
}

/** Seção de um endereço do Painel, ou `null` se o endereço não existe. */
export function resolveSection(
  pathname: string,
  can: Can,
): ResolvedSection | null {
  // O React Router já aceita maiúsculas e barra no fim; aqui também.
  const path = pathname.toLowerCase().replace(/\/+$/, '');
  const section = SECTIONS.find((key) => ADMIN_PATHS[key] === path);
  if (!section && path !== ADMIN_ROOT) return null;
  if (section && canOpen(section, can)) return { section };

  // Raiz do Painel ou seção fechada: vai para a primeira permitida.
  const first = SECTIONS.find((key) => canOpen(key, can));
  return first
    ? { section: first, redirectTo: ADMIN_PATHS[first] }
    : { section: null };
}
