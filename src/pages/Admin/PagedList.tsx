/** Corpo das listas do Painel: carregando, erro, vazia, página e rodapé. */
import type { ReactNode, RefObject } from 'react';
import { Button } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { lastPageOf } from '@/components/ui/pageCount';
import type { PagedListState } from './usePagedList';

interface PagedListProps<T> {
  list: PagedListState<T>;
  onPageChange: (page: number) => void;
  /** Título da lista: recebe o foco e a tela ao trocar de página. */
  headingRef: RefObject<HTMLHeadingElement | null>;
  errorText: string;
  empty: ReactNode;
  children: (items: T[]) => ReactNode;
}

export function PagedList<T>({
  list: { loaded, loading, failed, retry },
  onPageChange,
  headingRef,
  errorText,
  empty,
  children,
}: PagedListProps<T>) {
  function changePage(page: number) {
    onPageChange(page);
    headingRef.current?.focus({ preventScroll: true });
    // `instant`: o site rola suave (global.css) mesmo com movimento reduzido.
    headingRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  let body: ReactNode;
  if (failed)
    body = (
      <div className="admin__empty admin__list-error">
        <p role="alert">{errorText}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          Tentar de novo
        </Button>
      </div>
    );
  else if (!loaded || (loading && loaded.count === 0))
    body = <div className="admin__empty">Carregando…</div>;
  else if (loaded.count === 0)
    body = <div className="admin__empty">{empty}</div>;
  else
    body = (
      <>
        {/* `inert`: ninguém age numa linha que está para ser trocada. */}
        <div className="admin__list" aria-busy={loading} inert={loading}>
          {children(loaded.items)}
        </div>
        <Pagination
          page={loaded.page}
          count={loaded.count}
          busy={loading}
          onPageChange={changePage}
        />
      </>
    );

  return (
    <>
      <p className="admin__sr-only" role="status">
        {loaded &&
          !loading &&
          !failed &&
          `${loaded.count} ${loaded.count === 1 ? 'resultado' : 'resultados'}, página ${loaded.page} de ${lastPageOf(loaded.count)}`}
      </p>
      {body}
    </>
  );
}
