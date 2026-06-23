/**
 * Pequena fachada sobre `useSearchParams` para tratar a URL como SSOT
 * (DESIGN-v3 §2.5 / ADR-027). Compatível com Sprint 5 (filtros) sem
 * mudar API pública.
 *
 * Por que existe (vs usar `useSearchParams` direto):
 *   - Centraliza set/get para sempre passar `replace: true` quando o
 *     usuário ainda está digitando (debounce), evitando entupir o
 *     histórico do browser com 1 entrada por keystroke.
 *   - Apaga o param quando o valor é vazio (cleaner URLs: `/buscar`
 *     em vez de `/buscar?q=`).
 *   - Mantém `q` na position 0 (estável para debug + deep-link estético).
 */
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

export interface SearchState {
  q: string;
  author?: string;
  category?: number;
  de?: string;
  ate?: string;
}

/** Chaves de filtro manipuláveis por `setFilter`/`clearFilter` (F-31). */
export type FilterKey = 'author' | 'category' | 'de' | 'ate';
const FILTER_KEYS: readonly FilterKey[] = ['author', 'category', 'de', 'ate'];

export function useSearchParamsState(): {
  state: SearchState;
  setQ: (value: string, opts?: { push?: boolean }) => void;
  setFilter: (
    key: FilterKey,
    value: string | number | undefined,
    opts?: { push?: boolean },
  ) => void;
  clearFilter: (keys?: readonly FilterKey[]) => void;
  setFilters: (
    updates: Partial<Record<FilterKey, string | number | undefined>>,
    opts?: { push?: boolean },
  ) => void;
} {
  const [params, setParams] = useSearchParams();

  const state = useMemo<SearchState>(() => {
    const categoryRaw = params.get('category');
    const categoryNum = categoryRaw ? Number(categoryRaw) : NaN;
    return {
      q: params.get('q') ?? '',
      author: params.get('author') ?? undefined,
      category: Number.isFinite(categoryNum) ? categoryNum : undefined,
      de: params.get('de') ?? undefined,
      ate: params.get('ate') ?? undefined,
    };
  }, [params]);

  const setQ = useCallback(
    (value: string, opts: { push?: boolean } = {}) => {
      const next = new URLSearchParams(params);
      const trimmed = value.trim();
      if (trimmed.length === 0) {
        next.delete('q');
      } else {
        next.set('q', value);
      }
      // Default: replace — não polui histórico em search-as-you-type.
      // Caller pode opt-in para push quando o usuário pressionar Enter.
      setParams(next, { replace: !opts.push });
    },
    [params, setParams],
  );

  // Seleção de filtro escreve na URL. Default: PUSH (ADR-048) — "voltar" do
  // browser desfaz o filtro. `opts.push=false` força replace (raro).
  const setFilter = useCallback(
    (
      key: FilterKey,
      value: string | number | undefined,
      opts: { push?: boolean } = {},
    ) => {
      const next = new URLSearchParams(params);
      const raw =
        value === undefined || value === null ? '' : String(value).trim();
      if (raw.length === 0) {
        next.delete(key);
      } else {
        next.set(key, raw);
      }
      const push = opts.push ?? true;
      setParams(next, { replace: !push });
    },
    [params, setParams],
  );

  // Remove os filtros dados (default: todos), PRESERVANDO `q` (CA21). PUSH.
  const clearFilter = useCallback(
    (keys: readonly FilterKey[] = FILTER_KEYS) => {
      const next = new URLSearchParams(params);
      keys.forEach((k) => next.delete(k));
      setParams(next, { replace: false });
    },
    [params, setParams],
  );

  // Escrita ATÔMICA de vários filtros numa única atualização de URL. Dois
  // `setFilter` no mesmo handler leem o mesmo `params` (stale) e o segundo
  // sobrescreve o primeiro — `setFilters` constrói UM `URLSearchParams` e chama
  // `setParams` UMA vez. Mesma regra push/replace (default PUSH, ADR-048).
  const setFilters = useCallback(
    (
      updates: Partial<Record<FilterKey, string | number | undefined>>,
      opts: { push?: boolean } = {},
    ) => {
      const next = new URLSearchParams(params);
      (
        Object.entries(updates) as [FilterKey, string | number | undefined][]
      ).forEach(([key, value]) => {
        const raw =
          value === undefined || value === null ? '' : String(value).trim();
        if (raw.length === 0) next.delete(key);
        else next.set(key, raw);
      });
      const push = opts.push ?? true;
      setParams(next, { replace: !push });
    },
    [params, setParams],
  );

  return { state, setQ, setFilter, clearFilter, setFilters };
}
