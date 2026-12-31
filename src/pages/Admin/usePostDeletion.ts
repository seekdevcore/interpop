/**
 * Exclusão em Publicações (item 9 da A1): pergunta antes, esmaece a linha,
 * avisa e deixa o foco perto de onde a pessoa estava.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { prefersReducedMotion } from '@/motion/media';
import articleService, { type ApiArticle } from '@/services/articleService';
import { extractApiError } from '@/utils/extractApiError';
import { moveFocus } from '@/utils/focusMove';
import type { PagedListState } from './usePagedList';
import { useRefusal } from './useRefusal';

/** Igual à transição de `.admin-posts__row` (Admin.css). */
const FADE_MS = 250;

export const postMenuId = (article: ApiArticle) => `post-menu-${article.id}`;

interface PostDeletionOptions {
  list: PagedListState<ApiArticle>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Busca de novo a lista e os números. */
  reload: () => void;
  /** Motivo de uma recusa no aviso do Painel; vazio o apaga. */
  onNotice: (message: string) => void;
}

export function usePostDeletion({
  list: { loaded, loading },
  headingRef,
  reload,
  onNotice,
}: PostDeletionOptions) {
  const [article, setArticle] = useState<ApiArticle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leavingId, setLeavingId] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const noteRefusal = useRefusal();

  /** Lugar da linha excluída, até a lista nova chegar. */
  const place = useRef<{ page: number; index: number } | null>(null);
  useEffect(() => {
    const gone = place.current;
    if (!gone || loading) return;
    place.current = null;
    // Quem já foi para outro lugar da tela fica onde está.
    if (document.activeElement !== document.body) return;
    const following =
      loaded?.page === gone.page ? loaded.items[gone.index] : undefined;
    moveFocus(
      (following && document.getElementById(postMenuId(following))) ??
        headingRef.current,
    );
  }, [loaded, loading, headingRef]);

  function ask(target: ApiArticle) {
    onNotice('');
    setError('');
    setAnnouncement(''); // Vazio agora, para ser lido de novo depois.
    setArticle(target);
  }

  async function confirm() {
    if (!article || !loaded || busy) return;
    setBusy(true);
    setError('');
    try {
      await articleService.remove(article.slug);
    } catch (err) {
      const reason = extractApiError(
        err,
        'Não foi possível excluir a publicação.',
      );
      if (noteRefusal(err)) {
        setArticle(null);
        onNotice(reason);
      } else setError(reason);
      return;
    } finally {
      setBusy(false);
    }
    setArticle(null);
    setLeavingId(article.id);
    setAnnouncement('Publicação excluída');
    if (!prefersReducedMotion())
      await new Promise((done) => setTimeout(done, FADE_MS));
    place.current = {
      page: loaded.page,
      index: loaded.items.findIndex(({ id }) => id === article.id),
    };
    reload();
  }

  return {
    /** Matéria da pergunta aberta. */
    article,
    busy,
    error,
    leavingId,
    announcement,
    ask,
    cancel: () => {
      if (!busy) setArticle(null);
    },
    confirm,
  };
}
