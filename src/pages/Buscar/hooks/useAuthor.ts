/**
 * `useAuthor` — resolve o NOME de um autor a partir do `?author=<uuid>` da URL,
 * para o label do chip em cold-load (F-31, ADR-046 detail endpoint). Server-state
 * separado; cache de 5min. Desabilitado quando não há autor selecionado.
 */
import { useQuery } from '@tanstack/react-query';

import { fetchAuthor } from '../services/filtersService';

export function useAuthor(id: string | undefined) {
  return useQuery({
    queryKey: ['filters', 'author', id],
    queryFn: ({ signal }) => fetchAuthor(id as string, signal),
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
}
