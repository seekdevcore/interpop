import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { ReactNode } from 'react';
import type { PermissionCode } from '../services/permissionService';

interface AdminRouteProps {
  /** Basta ter uma delas para abrir. */
  anyOf: PermissionCode[];
  children: ReactNode;
}

/**
 * Gate para as rotas da equipe (/admin/*, /criar-publicacao,
 * /editar-publicacao/:slug), pela permissão que cada uma exige. Quem não tem
 * vai para a home. Dentro do /admin, cada seção confere a permissão dela.
 */
export function AdminRoute({ anyOf, children }: AdminRouteProps) {
  const { can, isLoading } = useAuth();

  // Enquanto o /auth/me/ inicial não resolve, não há lista de permissões e a
  // resposta é não. SEM este guard, um reload duro de /admin redirecionava a
  // equipe pra home antes da sessão carregar. Espera o auth resolver.
  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Carregando"
        style={{
          minHeight: '60vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--clr-muted)',
          fontSize: 'var(--text-sm)',
        }}
      >
        Carregando…
      </div>
    );
  }

  return anyOf.some(can) ? <>{children}</> : <Navigate to="/" replace />;
}
