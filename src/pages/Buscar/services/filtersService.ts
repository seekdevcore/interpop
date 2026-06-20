/**
 * Cliente das LISTAS de filtro (F-31): autores e categorias.
 *
 * Server-state SEPARADO do `searchService` (ADR-048): categorias são
 * quase-estáticas (cache longo); autores são search-as-you-type. Nenhuma
 * destas chamadas entra na `queryKey` dos resultados de busca — digitar o nome
 * de um autor NÃO re-busca artigos.
 */
import api from '@/services/api';
import type {
  AuthorLookupItem,
  CategoryLookupItem,
  PaginatedAuthors,
} from '../types';

const AUTHORS = '/api/v1/authors/';
const CATEGORIES = '/api/v1/categories/';

/** ≥2 chars para search-as-you-type (espelha o backend; evita scan de 1 char). */
const Q_MIN = 2;

/** Categorias mudam raríssimo → cache "infinito" no TanStack. */
export const CATEGORIES_STALE_TIME = Infinity;
/** Autores: janela curta (search-as-you-type, mas resultados estáveis ~min). */
export const AUTHORS_STALE_TIME = 5 * 60_000;

export async function fetchCategories(
  signal?: AbortSignal,
): Promise<CategoryLookupItem[]> {
  const { data } = await api.get<
    { results?: CategoryLookupItem[] } | CategoryLookupItem[]
  >(CATEGORIES, { signal });
  // Tolera tanto envelope DRF paginado quanto lista crua.
  return Array.isArray(data) ? data : (data.results ?? []);
}

export async function fetchAuthors(
  q: string,
  signal?: AbortSignal,
): Promise<AuthorLookupItem[]> {
  const params = new URLSearchParams();
  const term = q.trim();
  if (term.length >= Q_MIN) params.set('q', term);
  const { data } = await api.get<PaginatedAuthors>(AUTHORS, { params, signal });
  return data.results;
}

/** Resolve o label do chip em cold-load da URL (`?author=<uuid>`). */
export async function fetchAuthor(
  id: string,
  signal?: AbortSignal,
): Promise<AuthorLookupItem> {
  const { data } = await api.get<AuthorLookupItem>(`${AUTHORS}${id}/`, {
    signal,
  });
  return data;
}
