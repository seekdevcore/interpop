/**
 * Spec: SearchResults orquestra 5 estados (DESIGN-v3 §2.5).
 *
 * Estratégia: mockamos `useSearch` para forçar cada branch. Não tocamos
 * em rede aqui — o teste do hook real cobre rede + Bug 6 + retry policy
 * em `hooks/__tests__/useSearch.test.tsx`. Aqui testamos a renderização.
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SearchResults } from '../components/SearchResults';
import * as useSearchModule from '../hooks/useSearch';
import type { SearchResultPage } from '../types';

function wrap(node: ReactNode) {
  return <MemoryRouter>{node}</MemoryRouter>;
}

const page = (overrides: Partial<SearchResultPage> = {}): SearchResultPage => ({
  results: [
    {
      id: 'id-1',
      title: 'O kpop hoje',
      slug: 'kpop-hoje',
      excerpt: 'Texto curto.',
      published_at: '2026-05-01T00:00:00Z',
      author: { id: 'a', display_name: 'Ana', slug: 'ana' },
      category: { id: 1, name: 'Música', slug: 'musica' },
      cover_url: null,
      score: 0.1,
    },
  ],
  next_cursor: null,
  total_estimate: 1,
  query_terms_expanded: ['kpop'],
  took_ms: 30,
  ...overrides,
});

type UseSearchReturn = ReturnType<typeof useSearchModule.useSearch>;

function mockUseSearch(partial: Partial<UseSearchReturn>) {
  // Cast intencional: o hook real retorna ~25 props do TanStack —
  // só nos importam as usadas pelo SearchResults.
  vi.spyOn(useSearchModule, 'useSearch').mockReturnValue(
    partial as UseSearchReturn,
  );
}

describe('SearchResults — 5 estados (CA01)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Empty: q < 2 chars → EmptyState', () => {
    mockUseSearch({ isEnabled: false, deferredQ: 'k' });
    render(wrap(<SearchResults />));
    expect(screen.getByText(/digite ao menos 2 caracteres/i)).toBeDefined();
  });

  it('Loading: primeiro fetch → ResultsSkeleton', () => {
    mockUseSearch({
      isEnabled: true,
      isLoading: true,
      isFetching: true,
      deferredQ: 'kpop',
    });
    render(wrap(<SearchResults />));
    expect(
      screen.getByRole('status', { name: /carregando resultados/i }),
    ).toBeDefined();
  });

  it('NoResults: total_estimate=0 → EmptyResults', () => {
    mockUseSearch({
      isEnabled: true,
      deferredQ: 'qzxzqzx',
      data: {
        pages: [page({ results: [], total_estimate: 0 })],
        pageParams: [],
      },
    });
    render(wrap(<SearchResults />));
    expect(screen.getByText(/nada encontrado para .qzxzqzx./i)).toBeDefined();
  });

  it('Results: renderiza cabeçalho + lista de ResultCards', () => {
    mockUseSearch({
      isEnabled: true,
      deferredQ: 'kpop',
      data: { pages: [page()], pageParams: [] },
    });
    render(wrap(<SearchResults />));
    expect(screen.getByText(/1 resultado/i)).toBeDefined();
    // HighlightedText quebra "O kpop hoje" em ["O ", <mark>kpop</mark>, " hoje"]
    // Buscar via textContent normalizado do link âncora do ResultCard
    const link = screen.getByRole('link', { name: /kpop/i });
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toContain(
      'O kpop hoje',
    );
  });

  it('Plural: total ≠ 1 escreve "resultados"', () => {
    mockUseSearch({
      isEnabled: true,
      deferredQ: 'kpop',
      data: {
        pages: [page({ total_estimate: 42 })],
        pageParams: [],
      },
    });
    render(wrap(<SearchResults />));
    expect(screen.getByText(/42 resultados/i)).toBeDefined();
  });

  it('hasNextPage: renderiza botão "Carregar mais"', () => {
    mockUseSearch({
      isEnabled: true,
      deferredQ: 'kpop',
      hasNextPage: true,
      data: { pages: [page()], pageParams: [] },
    });
    render(wrap(<SearchResults />));
    expect(
      screen.getByRole('button', { name: /carregar mais/i }),
    ).toBeDefined();
  });

  it('RateLimited (429): renderiza countdown', () => {
    mockUseSearch({
      isEnabled: true,
      deferredQ: 'kpop',
      isError: true,
      error: {
        isAxiosError: true,
        response: {
          status: 429,
          headers: { 'retry-after': '23' },
          data: { retry_after: 23 },
        },
      } as unknown as Error,
      refetch: vi.fn() as unknown as UseSearchReturn['refetch'],
    });
    render(wrap(<SearchResults />));
    expect(screen.getByText(/muitas buscas/i)).toBeDefined();
    expect(screen.getByText(/aguarde 23s/i)).toBeDefined();
  });

  it('Error genérico: throw para ErrorBoundary', () => {
    mockUseSearch({
      isEnabled: true,
      deferredQ: 'kpop',
      isError: true,
      error: new Error('Boom!'),
    });
    // React loga o throw em console.error — silenciamos para o test output
    // ficar limpo. (O throw é o comportamento esperado.)
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    expect(() => render(wrap(<SearchResults />))).toThrow('Boom!');
    consoleError.mockRestore();
  });
});

/*
 * "Carregar mais" some na última página, e o foco se perderia. O primeiro
 * resultado novo recebe o foco (WCAG 2.4.3), pelo link do título.
 */
describe('SearchResults — foco em "Carregar mais"', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const item = (n: number) => ({
    ...page().results[0],
    id: `id-${n}`,
    title: `Matéria ${n}`,
    slug: `materia-${n}`,
  });
  const pageOf = (...ns: number[]) => page({ results: ns.map(item) });
  const first = pageOf(1, 2);
  const state = (
    pages: SearchResultPage[],
    partial: Partial<UseSearchReturn> = {},
  ) =>
    mockUseSearch({
      isEnabled: true,
      deferredQ: 'kpop',
      hasNextPage: true,
      data: { pages, pageParams: [] },
      ...partial,
    } as Partial<UseSearchReturn>);
  const link = (n: number) =>
    screen.getByRole('link', { name: `Matéria ${n}` });

  it('o primeiro resultado novo recebe o foco quando a página chega', async () => {
    const user = userEvent.setup();
    const fetchNextPage = vi.fn();
    const partial = { fetchNextPage } as unknown as Partial<UseSearchReturn>;
    state([first], partial);
    const { rerender } = render(wrap(<SearchResults />));
    screen.getByRole('button', { name: 'Carregar mais' }).focus();
    await user.keyboard('{Enter}');
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    // Carregando: o botão segura o foco e não pede de novo.
    state([first], { ...partial, isFetchingNextPage: true, isFetching: true });
    rerender(wrap(<SearchResults />));
    const busy = screen.getByRole('button', { name: 'Carregando…' });
    expect(busy).toHaveFocus();
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    state([first, pageOf(3, 4)], { ...partial, hasNextPage: false });
    rerender(wrap(<SearchResults />));
    expect(link(3)).toHaveFocus();
  });

  it('outra busca no meio do caminho não puxa o foco', async () => {
    const user = userEvent.setup();
    const partial = {
      fetchNextPage: vi.fn(),
    } as unknown as Partial<UseSearchReturn>;
    state([first], partial);
    const { rerender } = render(wrap(<SearchResults />));
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    state([pageOf(5, 6)], { ...partial, deferredQ: 'moda' });
    rerender(wrap(<SearchResults />));
    // A busca antiga volta do cache, já com a página que tinha sido pedida.
    state([first, pageOf(3, 4)], partial);
    rerender(wrap(<SearchResults />));
    expect(link(3)).not.toHaveFocus();
  });
});

/*
 * Com resultados na tela, uma falha não os apaga: o TanStack marca `isError`
 * mas mantém `data`. O aviso aparece junto do botão, que segue disponível.
 */
describe('SearchResults — falha com resultados na tela', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const axiosError = (status: number, extra: object = {}) =>
    Object.assign(new Error(`Request failed with status code ${status}`), {
      isAxiosError: true,
      response: { status, headers: {}, data: {}, ...extra },
    });
  const loaded = (partial: Partial<UseSearchReturn> = {}) =>
    mockUseSearch({
      isEnabled: true,
      deferredQ: 'kpop',
      hasNextPage: true,
      data: { pages: [page()], pageParams: [] },
      ...partial,
    } as Partial<UseSearchReturn>);
  const failed = (error: Error, fetchNextPage = vi.fn()) =>
    loaded({
      isError: true,
      isFetchNextPageError: true,
      error,
      fetchNextPage,
    } as unknown as Partial<UseSearchReturn>);

  it('"Carregar mais" que falha mantém a lista, o foco e avisa em português', async () => {
    const user = userEvent.setup();
    const fetchNextPage = vi.fn();
    loaded({ fetchNextPage } as unknown as Partial<UseSearchReturn>);
    const { rerender } = render(wrap(<SearchResults />));
    const button = screen.getByRole('button', { name: 'Carregar mais' });
    await user.click(button);

    failed(axiosError(500), fetchNextPage);
    rerender(wrap(<SearchResults />));
    expect(screen.getByRole('link', { name: /kpop/i })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível carregar mais resultados. Tente de novo.',
    );
    expect(screen.queryByText(/request failed/i)).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    await user.click(button);
    expect(fetchNextPage).toHaveBeenCalledTimes(2);

    // O TanStack só limpa o erro quando a página chega. O aviso sai já, para
    // o leitor de tela ler de novo se a segunda tentativa também falhar.
    loaded({
      isError: true,
      isFetchNextPageError: true,
      isFetchingNextPage: true,
      error: axiosError(500),
      fetchNextPage,
    } as unknown as Partial<UseSearchReturn>);
    rerender(wrap(<SearchResults />));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a página que chega na segunda tentativa recebe o foco', async () => {
    const user = userEvent.setup();
    const first = page();
    const data = { pages: [first], pageParams: [] };
    const second = page({
      results: [
        { ...first.results[0], id: 'id-2', title: 'Matéria 2', slug: 'm-2' },
      ],
    });
    loaded({
      data,
      fetchNextPage: vi.fn(),
    } as unknown as Partial<UseSearchReturn>);
    const { rerender } = render(wrap(<SearchResults />));
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    loaded({
      data,
      isError: true,
      isFetchNextPageError: true,
      error: axiosError(500),
      fetchNextPage: vi.fn(),
    } as unknown as Partial<UseSearchReturn>);
    rerender(wrap(<SearchResults />));
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    loaded({
      data: { pages: [first, second], pageParams: [] },
      hasNextPage: false,
    } as unknown as Partial<UseSearchReturn>);
    rerender(wrap(<SearchResults />));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Matéria 2' })).toHaveFocus();
  });

  it('429 em "Carregar mais" diz quanto esperar, sem tirar a lista', () => {
    failed(axiosError(429, { headers: { 'retry-after': '23' } }));
    render(wrap(<SearchResults />));
    expect(screen.getByRole('link', { name: /kpop/i })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Muitas buscas em pouco tempo. Aguarde 23 segundos e tente de novo.',
    );
  });

  it('429 sem prazo pede um pouco de espera; 1 segundo fica no singular', () => {
    failed(axiosError(429));
    const { rerender } = render(wrap(<SearchResults />));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Muitas buscas em pouco tempo. Aguarde um pouco e tente de novo.',
    );
    failed(axiosError(429, { data: { retry_after: 1 } }));
    rerender(wrap(<SearchResults />));
    expect(screen.getByRole('alert')).toHaveTextContent('Aguarde 1 segundo e');
  });

  it('atualização de fundo que falha não apaga a lista nem mostra aviso', () => {
    loaded({
      isError: true,
      isFetchNextPageError: false,
      error: axiosError(500),
    } as unknown as Partial<UseSearchReturn>);
    render(wrap(<SearchResults />));
    expect(screen.getByRole('link', { name: /kpop/i })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
