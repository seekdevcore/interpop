/** Sessão de mentira para os testes que simulam `useAuth`. */
import { vi } from 'vitest';
import type { useAuth } from '@/contexts/AuthContext';
import { personPermissions } from '@/mocks/demo/permissions';
import type { ApiUser } from '@/services/authService';
import type { PermissionCode, RoleKey } from '@/services/permissionService';

/** O que o cargo pode antes de alguém mudar algo no site. */
export const initialPermissions = (role: RoleKey): PermissionCode[] =>
  personPermissions({}, { role, is_banned: false });

interface FakeAuth {
  user?: Partial<ApiUser> | null;
  /** Padrão: as permissões iniciais do cargo de `user`. */
  permissions?: PermissionCode[];
  isLoading?: boolean;
}

/** O valor do contexto, pronto para `vi.mocked(useAuth).mockReturnValue(…)`. */
export function fakeAuth({ user = null, permissions, isLoading }: FakeAuth) {
  const list = permissions ?? (user?.role ? initialPermissions(user.role) : []);
  return {
    currentUser: user && { ...user, permissions: list },
    can: (code: PermissionCode) => list.includes(code),
    isLoading: isLoading ?? false,
    login: vi.fn(),
    completeLogin: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    refreshUser: vi.fn().mockResolvedValue(undefined),
    endSession: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>;
}
