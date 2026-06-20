/**
 * Spec: F-31 — service das listas de filtro (autores/categorias).
 *
 * Separado do `searchService` (server-state distinto, ADR-048): categorias
 * são quase estáticas; autores são search-as-you-type. Mocka `@/services/api`
 * e verifica endpoints + montagem de params (interaction-test).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/services/api', () => ({ default: { get: apiGet } }));

import { fetchAuthors, fetchAuthor, fetchCategories } from '../filtersService';

beforeEach(() => apiGet.mockReset());

describe('filtersService — categorias', () => {
  it('desembrulha results da paginação DRF', async () => {
    apiGet.mockResolvedValue({
      data: {
        count: 1,
        next: null,
        previous: null,
        results: [{ id: 1, name: 'Música', slug: 'musica' }],
      },
    });
    const cats = await fetchCategories();
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/categories/',
      expect.anything(),
    );
    expect(cats).toHaveLength(1);
    expect(cats[0].slug).toBe('musica');
  });

  it('aceita também lista crua (sem envelope de paginação)', async () => {
    apiGet.mockResolvedValue({
      data: [{ id: 2, name: 'Cinema', slug: 'cinema' }],
    });
    expect(await fetchCategories()).toHaveLength(1);
  });
});

describe('filtersService — autores', () => {
  it('com q>=2 envia ?q e retorna results', async () => {
    apiGet.mockResolvedValue({
      data: {
        count: 1,
        next: null,
        previous: null,
        results: [{ id: 'a1', name: 'Ana', article_count: 3 }],
      },
    });
    const authors = await fetchAuthors('An');
    const cfg = apiGet.mock.calls[0][1];
    expect((cfg.params as URLSearchParams).get('q')).toBe('An');
    expect(authors[0].name).toBe('Ana');
  });

  it('com q<2 NÃO envia ?q (evita scan de 1 char)', async () => {
    apiGet.mockResolvedValue({
      data: { count: 0, next: null, previous: null, results: [] },
    });
    await fetchAuthors('a');
    const cfg = apiGet.mock.calls[0][1];
    expect((cfg.params as URLSearchParams).has('q')).toBe(false);
  });

  it('fetchAuthor resolve por id (label do chip em cold-load)', async () => {
    apiGet.mockResolvedValue({
      data: { id: 'a1', name: 'Ana Lima', article_count: 7 },
    });
    const a = await fetchAuthor('a1');
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/authors/a1/',
      expect.anything(),
    );
    expect(a.name).toBe('Ana Lima');
  });
});
