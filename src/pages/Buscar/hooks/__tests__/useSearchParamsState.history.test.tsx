/**
 * Spec: F-31 / ADR-048 + T30.1.X18 — decisão push-vs-replace.
 *
 * Interaction-test (London): mocka `useSearchParams` para inspecionar a OPÇÃO
 * passada ao setter. Seleção de filtro = `push` (voltar do browser desfaz o
 * filtro — ADR-048); texto livre `q` = `replace` (não polui histórico em
 * debounce). O efeito observável (back do browser) é coberto em E2E (slice 4).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

const h = vi.hoisted(() => ({
  setParams: vi.fn(),
  params: new URLSearchParams('q=kpop&author=a1&category=2'),
}));

vi.mock('react-router-dom', () => ({
  useSearchParams: () => [h.params, h.setParams],
}));

import { useSearchParamsState } from '../useSearchParamsState';

describe('useSearchParamsState — push vs replace (ADR-048)', () => {
  beforeEach(() => h.setParams.mockClear());

  it('setFilter usa PUSH (replace:false)', () => {
    const { result } = renderHook(() => useSearchParamsState());
    result.current.setFilter('author', 'a2');
    expect(h.setParams).toHaveBeenCalledWith(expect.any(URLSearchParams), {
      replace: false,
    });
  });

  it('clearFilter usa PUSH (replace:false)', () => {
    const { result } = renderHook(() => useSearchParamsState());
    result.current.clearFilter();
    expect(h.setParams).toHaveBeenCalledWith(expect.any(URLSearchParams), {
      replace: false,
    });
  });

  it('setQ usa REPLACE (não polui histórico em debounce)', () => {
    const { result } = renderHook(() => useSearchParamsState());
    result.current.setQ('kpop news');
    expect(h.setParams).toHaveBeenCalledWith(expect.any(URLSearchParams), {
      replace: true,
    });
  });

  it('setFilter com opts.push=false força REPLACE', () => {
    const { result } = renderHook(() => useSearchParamsState());
    result.current.setFilter('category', 5, { push: false });
    expect(h.setParams).toHaveBeenCalledWith(expect.any(URLSearchParams), {
      replace: true,
    });
  });
});
