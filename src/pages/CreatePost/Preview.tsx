import { memo, useMemo } from 'react';
import { ArticleBody, type BodyPhoto } from '@/components/article/ArticleBody';
import { Avatar } from '@/components/ui/Avatar';
import { formatDateLong } from '@/utils/formatDate';
import { readingTime } from '@/utils/readingTime';
import { articlesIn } from './useCitedArticles';

interface PreviewProps {
  title: string;
  excerpt: string;
  body: string;
  category?: string;
  coverUrl: string | null;
  caption: string;
  author?: { full_name: string; avatar: string | null; avatar_initial: string };
  /** Data da matéria, ou a de hoje se ela ainda não foi ao ar. */
  date: string;
  /** Endereços citados que não estão no ar. */
  missing: ReadonlySet<string>;
  /** As da biblioteca, para o `\image{}`. */
  photos: BodyPhoto[];
  /** Ao lado do formulário ela rola sozinha, e precisa aceitar o foco. */
  beside: boolean;
}

/** `memo`: digitar não pode esperar a prévia de uma matéria longa. */
export const Preview = memo(function Preview({
  title,
  excerpt,
  body,
  category,
  coverUrl,
  caption,
  author,
  date,
  missing,
  photos,
  beside,
}: PreviewProps) {
  const articles = useMemo(() => articlesIn(body, missing), [body, missing]);

  return (
    <aside
      className="create-post__preview"
      aria-label="Pré-visualização do artigo"
      tabIndex={beside ? 0 : undefined}
    >
      <div className="create-post__preview-header">
        <span>Pré-visualização</span>
        {beside && <small>Atualizada em tempo real</small>}
      </div>
      <div className="create-post__preview-body">
        {coverUrl && (
          <figure className="create-post__preview-cover">
            <img src={coverUrl} alt="Capa do artigo" />
            {caption && <figcaption>{caption}</figcaption>}
          </figure>
        )}
        <p className="create-post__preview-category">
          {category ?? 'Categoria'}
        </p>
        <h2 className="create-post__preview-title">
          {title || 'Título do artigo'}
        </h2>
        <p className="create-post__preview-excerpt">
          {excerpt ||
            'O resumo da publicação aparecerá aqui e apresentará a matéria ao leitor.'}
        </p>
        <div className="create-post__preview-byline">
          <Avatar
            src={author?.avatar}
            initial={author?.avatar_initial ?? ''}
            className="create-post__preview-avatar"
          />
          <div>
            <strong>{author?.full_name}</strong>
            <small>
              {formatDateLong(date)} · {readingTime(body)} min de leitura
            </small>
          </div>
        </div>
        {body.trim() ? (
          <div className="create-post__preview-content article-body">
            <ArticleBody
              body={body}
              articles={articles}
              photos={photos}
              preview
            />
          </div>
        ) : (
          <div className="create-post__preview-blank" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
    </aside>
  );
});
