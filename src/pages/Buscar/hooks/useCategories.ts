/**
 * `useCategories` — lista de editorias para o filtro (F-31 CA17).
 *
 * Server-state SEPARADO da busca (ADR-048): categorias mudam raríssimo, então
 * `staleTime: Infinity` (sem refetch em background). NÃO entra na `queryKey`
 * dos resultados — selecionar editoria re-busca artigos; abrir o dropdown não.
 */
import { useQuery } from '@tanstack/react-query';

import {
  fetchCategories,
  CATEGORIES_STALE_TIME,
} from '../services/filtersService';

/** Query-key factory dos filtros (evita typos entre arquivos — TanStack). */
export const filterKeys = {
  categories: ['filters', 'categories'] as const,
};

export function useCategories() {
  return useQuery({
    queryKey: filterKeys.categories,
    queryFn: ({ signal }) => fetchCategories(signal),
    staleTime: CATEGORIES_STALE_TIME,
  });
}
