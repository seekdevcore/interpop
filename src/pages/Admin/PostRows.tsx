/** Uma página de publicações: tabela ou, até 768 px, um bloco por matéria. */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui/Avatar';
import type { ApiArticle } from '@/services/articleService';
import { formatDateShort } from '@/utils/formatDate';
import { usePhoneLayout } from './usePhoneLayout';

interface PostRowsProps {
  articles: ApiArticle[];
  /** Matéria excluída, que esmaece antes de sair da lista. */
  leavingId: string;
  /** Menu da linha; `null` quando a pessoa não pode mexer na matéria. */
  menuOf: (article: ApiArticle) => ReactNode;
}

const titleLink = (article: ApiArticle) => (
  <Link to={`/noticia/${article.slug}`} className="admin-posts__title-link">
    {article.title}
  </Link>
);

const statusBadge = (status: ApiArticle['status']) => (
  <span className={`admin-posts__status admin-posts__status--${status}`}>
    {status === 'published' ? '● Publicado' : '○ Rascunho'}
  </span>
);

const dateOf = (article: ApiArticle) =>
  formatDateShort(article.published_at ?? article.created_at) || '—';

const cover = ({ cover_image }: ApiArticle) =>
  cover_image ? (
    <img
      src={cover_image}
      alt=""
      className="admin-posts__thumb"
      loading="lazy"
      decoding="async"
    />
  ) : (
    <div
      className="admin-posts__thumb admin-posts__thumb--placeholder"
      aria-hidden="true"
    >
      ▤
    </div>
  );

export function PostRows({ articles, leavingId, menuOf }: PostRowsProps) {
  const phone = usePhoneLayout();
  const leaving = (article: ApiArticle) =>
    article.id === leavingId ? ' admin-posts__row--leaving' : '';

  if (phone)
    return (
      // `role="list"`: sem marcador, o VoiceOver não anuncia a lista.
      <ul className="admin__blocks" role="list">
        {articles.map((article) => (
          <li
            key={article.id}
            className={`admin__block admin-posts__row${leaving(article)}`}
          >
            <div className="admin__block-text">
              {titleLink(article)}
              <div className="admin__block-support">
                {statusBadge(article.status)}
                <span>{dateOf(article)}</span>
              </div>
            </div>
            {menuOf(article)}
          </li>
        ))}
      </ul>
    );

  return (
    <div className="admin__table-wrapper">
      <table className="admin__table admin-posts__table">
        <thead>
          <tr>
            <th>Publicação</th>
            <th>Autor</th>
            <th>Categoria</th>
            <th>Status</th>
            <th>Data</th>
            <th className="admin__cell-actions">Ações</th>
          </tr>
        </thead>
        <tbody>
          {articles.map((article) => (
            <tr
              key={article.id}
              className={`admin-posts__row${leaving(article)}`}
            >
              <td>
                <div className="admin-posts__title-cell">
                  {cover(article)}
                  <div className="admin-posts__title-meta">
                    {titleLink(article)}
                    {article.excerpt && (
                      <p className="admin-posts__excerpt">{article.excerpt}</p>
                    )}
                  </div>
                </div>
              </td>
              <td>
                <div className="admin__user-cell">
                  <Avatar
                    src={article.author.avatar}
                    initial={article.author.avatar_initial}
                    className="admin__avatar admin__avatar--sm"
                  />
                  <p className="admin__user-cell-name">
                    {article.author.full_name}
                  </p>
                </div>
              </td>
              <td>
                {article.category ? (
                  <span className="admin-posts__cat-badge">
                    {article.category.name}
                  </span>
                ) : (
                  <span className="admin__cell-muted">—</span>
                )}
              </td>
              <td>{statusBadge(article.status)}</td>
              <td className="admin__cell-muted">{dateOf(article)}</td>
              <td className="admin__cell-actions">
                {menuOf(article) ?? (
                  <span className="admin__cell-muted">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
