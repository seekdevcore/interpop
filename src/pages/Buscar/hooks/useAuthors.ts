/**
 * `useAuthors` — busca de autores para o filtro (F-31 CA16, search-as-you-type).
 *
 * Server-state SEPARADO da busca de artigos (ADR-048): o termo do autor NÃO
 * entra na `queryKey` dos resultados, então digitar não re-busca artigos.
 * `enabled` só a partir de 2 chars (espelha o backend); `keepPreviousData`
 * evita flicker da lista enquanto o usuário digita.
 */
import { useQuery, keepPreviousData } from '@tanstack/react-query';

import { fetchAuthors, AUTHORS_STALE_TIME } from '../services/filtersService';

export function useAuthors(term: string) {
  const q = term.trim();
  return useQuery({
    queryKey: ['filters', 'authors', q],
    queryFn: ({ signal }) => fetchAuthors(q, signal),
    enabled: q.length >= 2,
    staleTime: AUTHORS_STALE_TIME,
    placeholderData: keepPreviousData,
  });
}
