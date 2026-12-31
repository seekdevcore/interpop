/**
 * Orquestrador dos 5 estados da busca (CA01 / DESIGN-v3 §2.5).
 *
 * Estados (ordem de prioridade na renderização):
 *   1. Empty             — q < 2 chars (não chamou backend).
 *   2. Loading           — primeiro fetch ou fetchNextPage.
 *   3. RateLimited       — 429 sem lista na tela; mostra countdown + retry.
 *   4. Error             — outros 4xx/5xx sem lista na tela: THROW para subir
 *                          ao ErrorBoundary.
 *   5. NoResults         — `total_estimate === 0`.
 *   6. Results           — render dos cards + "Carregar mais" se hasNextPage.
 *
 * Por que "lançar" em error em vez de tratar localmente:
 *   ADR-030-FE define que o sub-tree de resultados é envolvido por
 *   ErrorBoundary com `resetKeys={[deferredQ]}` — quando a query muda,
 *   o boundary reseta automaticamente. Lançar aqui mantém a página
 *   declarativa (boundary cuida do rollback de UI).
 *
 * aria-live no cabeçalho "X resultados" permite que SR anuncie a
 * mudança de contagem sem mover foco — leitura editorial não-intrusiva.
 *
 * Com a lista na tela, uma falha não a apaga (o TanStack marca `isError` e
 * mantém `data`): "Carregar mais" que falha mostra um aviso junto do botão.
 *
 * "Carregar mais" leva o foco ao primeiro resultado novo: na última página
 * o botão some, e o foco cairia no início da página.
 */
import { useEffect, useRef } from 'react';
import { useCascade } from '@/motion/useCascade';
import { focusIsStillOn, moveFocus } from '@/utils/focusMove';
import { useSearch } from '../hooks/useSearch';
import { isSearchError } from '../services/searchService';
import { ResultCard } from './ResultCard';
import { ResultsSkeleton } from './Skeletons';
import { EmptyState } from './EmptyState';
import { EmptyResults } from './EmptyResults';
import { RateLimitedState } from './RateLimitedState';

/** Segundos de espera do 429: cabeçalho `Retry-After` ou corpo da resposta. */
function retryAfterOf(error: unknown): number | undefined {
  if (!isSearchError(error)) return undefined;
  const header = error.response?.headers?.['retry-after'];
  const seconds = typeof header === 'string' ? Number(header) : NaN;
  return Number.isFinite(seconds) ? seconds : error.response?.data?.retry_after;
}

const isRateLimited = (error: unknown) =>
  isSearchError(error) && error.response?.status === 429;

function loadMoreErrorMessage(error: unknown): string {
  if (!isRateLimited(error)) {
    return 'Não foi possível carregar mais resultados. Tente de novo.';
  }
  const seconds = retryAfterOf(error);
  const wait = seconds
    ? `${seconds} segundo${seconds === 1 ? '' : 's'}`
    : 'um pouco';
  return `Muitas buscas em pouco tempo. Aguarde ${wait} e tente de novo.`;
}

export function SearchResults() {
  const {
    data,
    isLoading,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
    hasNextPage,
    isEnabled,
    deferredQ,
    isError,
    error,
    refetch,
  } = useSearch();
  // Resultados em cascata na primeira vez que a lista aparece (Fatia 6b).
  const listRef = useCascade<HTMLUListElement>();
  const sectionRef = useRef<HTMLElement>(null);
  // O "Carregar mais" à espera da página: a lista e o botão do clique.
  const pendingMore = useRef<{
    pages: NonNullable<typeof data>['pages'];
    button: HTMLElement;
  } | null>(null);

  useEffect(() => {
    const pending = pendingMore.current;
    if (!pending) return;
    // Outra busca tomou o lugar desta: o pedido não vale mais.
    if (!data || data.pages[0] !== pending.pages[0]) {
      pendingMore.current = null;
      return;
    }
    if (data.pages.length <= pending.pages.length) return;
    pendingMore.current = null;
    if (!focusIsStillOn(pending.button)) return;
    const firstNew = pending.pages.flatMap((p) => p.results).length;
    const items = sectionRef.current?.querySelectorAll('.search-results__item');
    moveFocus(items?.[firstNew]?.querySelector('a') ?? null);
  }, [data]);

  // 1. Empty inicial — usuário ainda não digitou o suficiente.
  if (!isEnabled) {
    return <EmptyState />;
  }

  // 3. RateLimited — capturamos 429 antes do throw para mostrar countdown.
  if (isError && !data && isRateLimited(error)) {
    return (
      <RateLimitedState
        retryAfterSeconds={retryAfterOf(error)}
        onRetry={() => refetch()}
      />
    );
  }

  // 4. Erro genérico — lança para subir ao <ErrorBoundary>.
  if (isError && !data) {
    throw error instanceof Error
      ? error
      : new Error('Erro ao buscar artigos. Tente novamente.');
  }

  // 2. Loading — primeira chamada (sem data ainda).
  if (isLoading || (isFetching && !data)) {
    return <ResultsSkeleton count={6} />;
  }

  // Sem data depois de tudo isso: estado inconsistente; renderiza skeleton
  // para não quebrar (defensive).
  if (!data) {
    return <ResultsSkeleton count={6} />;
  }

  const firstPage = data.pages[0];
  const total = firstPage.total_estimate;
  const allResults = data.pages.flatMap((p) => p.results);
  const terms = firstPage.query_terms_expanded;

  // 5. NoResults — backend respondeu mas estimou 0.
  if (total === 0 && allResults.length === 0) {
    return <EmptyResults query={deferredQ} />;
  }

  const handleLoadMore = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (isFetchingNextPage) return;
    pendingMore.current = { pages: data.pages, button: e.currentTarget };
    fetchNextPage();
  };

  // 6. Results — header com contagem aria-live + cards + "Carregar mais".
  return (
    <section
      ref={sectionRef}
      className="search-results"
      aria-label="Resultados da busca"
      aria-busy={isFetching}
    >
      <header className="search-results__header" aria-live="polite">
        <span className="search-results__count">
          {total} resultado{total === 1 ? '' : 's'}
        </span>
      </header>

      <ul ref={listRef} className="search-results__list">
        {allResults.map((item) => (
          <li key={item.id} className="search-results__item">
            <ResultCard item={item} terms={terms} />
          </li>
        ))}
      </ul>

      {hasNextPage && (
        <div className="search-results__more">
          <button
            type="button"
            className="search-results__more-button"
            onClick={handleLoadMore}
            // `aria-disabled`, e não `disabled`: o botão mantém o foco.
            aria-disabled={isFetchingNextPage}
          >
            {isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}
          </button>
          {/* Sai durante a nova tentativa: se ela falhar, é lido de novo. */}
          {isFetchNextPageError && !isFetchingNextPage && (
            <p role="alert" className="search-results__more-error">
              {loadMoreErrorMessage(error)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
