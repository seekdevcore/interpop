/**
 * Publicações do Painel (P7): cartões da coleção inteira, filtros sempre à
 * vista e no endereço, e a lista por página, com o menu "…" em cada linha.
 *
 * Editar e Excluir seguem `articleAccess`: a própria matéria pede
 * `articles.manage_own`; a dos outros, `articles.edit_others` e
 * `articles.delete_others`, que são separadas. Os rascunhos da lista são os
 * que a API manda.
 */
import { useCallback, useRef, useState, type RefObject } from 'react';
import { FilePen, Globe, Newspaper, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/contexts/AuthContext';
import articleService, {
  type ApiArticle,
  type ArticleSummary,
} from '@/services/articleService';
import { articleAccess } from '@/utils/contentAccess';
import { PagedList } from './PagedList';
import { PostFilters } from './PostFilters';
import { PostRows } from './PostRows';
import { RowMenu, type RowMenuItem } from './RowMenu';
import { StatCards } from './StatCards';
import { moveFocus } from '@/utils/focusMove';
import { useListQuery } from './useListQuery';
import { usePagedList } from './usePagedList';
import { postMenuId, usePostDeletion } from './usePostDeletion';
import { isRefusal } from './useRefusal';

interface AdminPostsProps {
  /** Título da lista: recebe o foco ao trocar de página e depois de excluir. */
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Motivo de uma recusa, que o Painel mostra no topo; vazio o apaga. */
  onNotice: (message: string) => void;
}

export function AdminPosts({ headingRef, onNotice }: AdminPostsProps) {
  const { currentUser, can } = useAuth();
  const query = useListQuery();
  const [version, setVersion] = useState(0);
  const [summary, setSummary] = useState<ArticleSummary | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);

  /**
   * Os números vêm antes da lista, e não ao mesmo tempo. Com o token de acesso
   * vencido, a lista, que é pública, responde só com as publicadas; os números
   * exigem login, então o 401 deles renova a sessão (services/api.ts).
   */
  const fetchPage = useCallback(async (params: Record<string, string>) => {
    try {
      const { data } = await articleService.summary();
      setSummary(data);
      setSummaryFailed(false);
    } catch (err) {
      setSummary(null);
      setSummaryFailed(true);
      if (isRefusal(err)) throw err;
    }
    return articleService.list(params);
  }, []);

  const list = usePagedList(
    fetchPage,
    {
      ...(query.search && { search: query.search }),
      ...(query.category && { category__slug: query.category }),
      ...(query.status && { status: query.status }),
    },
    query,
    version,
  );
  const filtered = Boolean(query.search || query.category || query.status);

  const deletion = usePostDeletion({
    list,
    headingRef,
    reload: () => setVersion((n) => n + 1),
    onNotice,
  });
  const cancelRef = useRef<HTMLButtonElement>(null);

  function menuOf(article: ApiArticle) {
    const { canEdit, canDelete } = articleAccess(can, currentUser, article);
    if (!canEdit && !canDelete) return null;
    const items: RowMenuItem[] = [];
    if (canEdit)
      items.push({
        label: 'Editar',
        Icon: Pencil,
        to: `/editar-publicacao/${article.slug}`,
      });
    if (canDelete)
      items.push({
        label: 'Excluir',
        Icon: Trash2,
        danger: true,
        onSelect: () => deletion.ask(article),
      });
    return (
      <RowMenu
        id={postMenuId(article)}
        label={`Ações de "${article.title}"`}
        items={items}
      />
    );
  }

  const empty = (
    <>
      <p className="admin__empty-title">Nenhuma publicação encontrada</p>
      <p>
        {filtered
          ? 'Tente ajustar os filtros acima.'
          : can('articles.create')
            ? 'Crie sua primeira publicação para começar.'
            : 'Quando houver uma publicação, ela aparece aqui.'}
      </p>
      {filtered && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            query.clearFilters();
            moveFocus(headingRef.current); // Este botão some com o filtro.
          }}
        >
          Limpar filtros
        </Button>
      )}
    </>
  );

  return (
    <>
      <StatCards
        cards={[
          {
            label: 'Total de publicações',
            value: summary?.total,
            Icon: Newspaper,
          },
          { label: 'Publicadas', value: summary?.published, Icon: Globe },
          { label: 'Rascunhos', value: summary?.draft, Icon: FilePen },
        ]}
        error={
          summaryFailed ? 'Erro ao carregar os números de publicações.' : ''
        }
      />
      <PostFilters query={query} />

      <section className="admin__section" aria-labelledby="posts-heading">
        <h2 id="posts-heading" ref={headingRef} tabIndex={-1}>
          Lista de publicações
          {list.loaded && (
            <span>{list.loaded.count.toLocaleString('pt-BR')}</span>
          )}
        </h2>
        <PagedList
          list={list}
          onPageChange={query.setPage}
          headingRef={headingRef}
          errorText="Não foi possível carregar as publicações."
          empty={empty}
        >
          {(articles) => (
            <PostRows
              articles={articles}
              leavingId={deletion.leavingId}
              menuOf={menuOf}
            />
          )}
        </PagedList>
      </section>

      <p className="admin__sr-only" aria-live="polite">
        {deletion.announcement}
      </p>
      <Modal
        open={deletion.article !== null}
        onClose={deletion.cancel}
        title="Excluir publicação"
        size="sm"
        initialFocusRef={cancelRef}
        footer={
          <>
            <Button
              variant="ghost"
              ref={cancelRef}
              aria-disabled={deletion.busy || undefined}
              onClick={deletion.cancel}
            >
              Cancelar
            </Button>
            {/* `aria-disabled` em vez de `disabled`: o foco fica no botão. */}
            <Button
              className="admin__danger-btn"
              aria-disabled={deletion.busy || undefined}
              onClick={deletion.confirm}
            >
              {deletion.busy ? 'Excluindo…' : 'Excluir'}
            </Button>
          </>
        }
      >
        <p>Excluir "{deletion.article?.title}"? Isso não pode ser desfeito.</p>
        {deletion.error && (
          <p className="admin__api-error" role="alert">
            {deletion.error}
          </p>
        )}
      </Modal>
    </>
  );
}
