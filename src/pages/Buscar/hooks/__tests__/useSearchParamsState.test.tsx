/**
 * Spec: F-31 (filtros) + T30.1.X18 — generalização de `useSearchParamsState`.
 *
 * Testa a DERIVAÇÃO de estado e os resultados de `setFilter`/`clearFilter`
 * (Chicago/state-based) com MemoryRouter real — a URL é a SSOT (ADR-027), então
 * lemos o `state` de volta após cada ação. A decisão push-vs-replace (ADR-048)
 * é testada à parte em `useSearchParamsState.history.test.tsx`.
 */
import type { ReactNode } from 'react';
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { useSearchParamsState } from '../useSearchParamsState';

function wrapper(initialUrl: string) {
  return ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[initialUrl]}>{children}</MemoryRouter>
  );
}

describe('useSearchParamsState — derivação', () => {
  it('lê q + filtros da URL', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper(
        '/buscar?q=kpop&author=a1&category=2&de=2026-01-01&ate=2026-12-31',
      ),
    });
    expect(result.current.state).toMatchObject({
      q: 'kpop',
      author: 'a1',
      category: 2,
      de: '2026-01-01',
      ate: '2026-12-31',
    });
  });

  it('NaN guard: category não-numérica → undefined (não quebra)', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=x&category=abc'),
    });
    expect(result.current.state.category).toBeUndefined();
  });
});

describe('useSearchParamsState — setFilter', () => {
  it('grava um filtro e PRESERVA q', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=kpop'),
    });
    act(() => result.current.setFilter('author', 'a1'));
    expect(result.current.state.author).toBe('a1');
    expect(result.current.state.q).toBe('kpop');
  });

  it('valor vazio/undefined REMOVE o param', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=kpop&author=a1'),
    });
    act(() => result.current.setFilter('author', undefined));
    expect(result.current.state.author).toBeUndefined();
  });

  it('aceita category numérica', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=kpop'),
    });
    act(() => result.current.setFilter('category', 3));
    expect(result.current.state.category).toBe(3);
  });
});

describe('useSearchParamsState — clearFilter', () => {
  it('clear-all remove os filtros mas MANTÉM q (CA21)', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=kpop&author=a1&category=2&de=2026-01-01'),
    });
    act(() => result.current.clearFilter());
    expect(result.current.state.q).toBe('kpop');
    expect(result.current.state.author).toBeUndefined();
    expect(result.current.state.category).toBeUndefined();
    expect(result.current.state.de).toBeUndefined();
  });

  it('clear seletivo remove só os keys dados', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=kpop&author=a1&category=2'),
    });
    act(() => result.current.clearFilter(['author']));
    expect(result.current.state.author).toBeUndefined();
    expect(result.current.state.category).toBe(2);
  });
});
