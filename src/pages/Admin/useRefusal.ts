/**
 * Recusa por permissão (403) numa ação do Painel: a permissão pode ter mudado
 * com o site aberto. Busca a sessão de novo e a tela se ajusta sozinha.
 */
import { useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';

export const isRefusal = (err: unknown) =>
  (err as { response?: { status?: number } })?.response?.status === 403;

/** Devolve uma função estável, que diz se o erro foi uma recusa. */
export function useRefusal() {
  const { refreshUser } = useAuth();
  return useCallback(
    (err: unknown) => {
      const refused = isRefusal(err);
      if (refused) void refreshUser();
      return refused;
    },
    [refreshUser],
  );
}
