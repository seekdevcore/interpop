/**
 * Spec: F-31 / slice 3.1 — `setFilters` (escrita ATÔMICA de múltiplos params).
 *
 * Por que existe: aplicar `de`+`ate` juntos via dois `setFilter` sequenciais
 * falha — ambos leem o mesmo `params` (stale no mesmo render) e o segundo
 * sobrescreve o primeiro. `setFilters` constrói UM `URLSearchParams` e chama
 * `setParams` UMA vez. Mesma regra push/replace da ADR-048 (default push).
 */
import type { ReactNode } from 'react';
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { useSearchParamsState } from '../useSearchParamsState';

function wrapper(url: string) {
  return ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
  );
}

describe('useSearchParamsState — setFilters (atômico)', () => {
  it('grava de+ate numa única atualização, preservando q', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=kpop'),
    });
    act(() =>
      result.current.setFilters({ de: '2026-01-01', ate: '2026-12-31' }),
    );
    expect(result.current.state.de).toBe('2026-01-01');
    expect(result.current.state.ate).toBe('2026-12-31');
    expect(result.current.state.q).toBe('kpop');
  });

  it('valor vazio/undefined em setFilters REMOVE o param', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=k&de=2026-01-01&ate=2026-12-31'),
    });
    act(() => result.current.setFilters({ de: undefined, ate: '' }));
    expect(result.current.state.de).toBeUndefined();
    expect(result.current.state.ate).toBeUndefined();
    expect(result.current.state.q).toBe('k');
  });

  it('aceita category numérica junto', () => {
    const { result } = renderHook(() => useSearchParamsState(), {
      wrapper: wrapper('/buscar?q=k'),
    });
    act(() => result.current.setFilters({ category: 3, author: 'ana' }));
    expect(result.current.state.category).toBe(3);
    expect(result.current.state.author).toBe('ana');
  });
});
