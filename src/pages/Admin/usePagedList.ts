/**
 * Uma página de uma lista da API. Resposta atrasada não troca a lista mais
 * nova, e a página anterior continua à vista enquanto a próxima carrega.
 */
import { useEffect, useEffectEvent, useState } from 'react';
import { lastPageOf } from '@/components/ui/pageCount';
import type { ListQuery } from './useListQuery';
import { useRefusal } from './useRefusal';

type Params = Record<string, string>;
type FetchPage<T> = (
  params: Params,
) => Promise<{ data: { results: T[]; count: number } }>;

interface Loaded<T> {
  /** Pedido que esta resposta atende. */
  key: string;
  page: number;
  items: T[];
  count: number;
}

const isNotFound = (err: unknown) =>
  (err as { response?: { status?: number } })?.response?.status === 404;

export function usePagedList<T>(
  /** Precisa ser estável (um método do serviço). */
  fetchPage: FetchPage<T>,
  filters: Params,
  { page, setPage }: Pick<ListQuery, 'page' | 'setPage'>,
  /** Muda depois de uma ação, para buscar de novo. */
  version: number,
) {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const [failedKey, setFailedKey] = useState('');
  const [attempt, setAttempt] = useState(0);
  const noteRefusal = useRefusal();

  const query = JSON.stringify(filters);
  const key = JSON.stringify([version, attempt, page, query]);

  // Página que deixou de existir: vai para a última, sem entrar no histórico.
  const leavePage = useEffectEvent((count: number) =>
    setPage(Math.min(lastPageOf(count), page - 1), true),
  );

  useEffect(() => {
    let cancelled = false;
    const params = JSON.parse(query) as Params;

    async function load() {
      try {
        const { data } = await fetchPage(
          page > 1 ? { ...params, page: String(page) } : params,
        );
        if (!cancelled)
          setLoaded({ key, page, items: data.results, count: data.count });
      } catch (err) {
        if (page === 1 || !isNotFound(err)) throw err;
        const { data } = await fetchPage(params);
        if (!cancelled) leavePage(data.count);
      }
    }
    load().catch((err: unknown) => {
      if (cancelled) return;
      setFailedKey(key);
      noteRefusal(err);
    });

    return () => {
      cancelled = true;
    };
  }, [fetchPage, key, page, query, noteRefusal]);

  const failed = failedKey === key;
  return {
    /** `null` até a primeira resposta. */
    loaded,
    failed,
    loading: !failed && loaded?.key !== key,
    retry: () => setAttempt((n) => n + 1),
  };
}

export type PagedListState<T> = ReturnType<typeof usePagedList<T>>;
