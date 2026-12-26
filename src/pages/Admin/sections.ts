/** Endereços do Painel: um por seção (fatia 10a). */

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

/** Seções que o editor não tem: ao abrir o endereço, vai para Usuários. */
const ADMIN_ONLY: AdminSection[] = ['permissoes', 'banimentos', 'metricas'];

interface ResolvedSection {
  section: AdminSection;
  /** Preenchido quando o endereço aberto tem de ser trocado por outro. */
  redirectTo?: string;
}

/** Seção de um endereço do Painel, ou `null` se o endereço não existe. */
export function resolveSection(
  pathname: string,
  isAdmin: boolean,
): ResolvedSection | null {
  // O React Router já aceita maiúsculas e barra no fim; aqui também.
  const path = pathname.toLowerCase().replace(/\/+$/, '');
  const home: ResolvedSection = {
    section: 'pessoas',
    redirectTo: ADMIN_PATHS.pessoas,
  };
  if (path === ADMIN_ROOT) return home;

  const section = (Object.keys(ADMIN_PATHS) as AdminSection[]).find(
    (key) => ADMIN_PATHS[key] === path,
  );
  if (!section) return null;
  return !isAdmin && ADMIN_ONLY.includes(section) ? home : { section };
}
