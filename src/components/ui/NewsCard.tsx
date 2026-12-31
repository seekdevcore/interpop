import type { Ref } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { categoryVariant } from '@/utils/categoryVariant';
import { formatDateShort } from '@/utils/formatDate';
import type { ApiArticle } from '@/services/articleService';
import { useCardFlight } from '@/motion/coverFlight';
import './NewsCard.css';

interface NewsCardProps {
  article: ApiArticle;
  variant?: 'default' | 'featured' | 'compact';
  /** Nível do título do card. Em /noticias os cards vêm direto sob o h1 da
   *  página → h2 (evita salto h1→h3). Na Home ficam sob h2 de seção → h3 (default). */
  titleAs?: 'h2' | 'h3';
  /** Imagem que abre a página (Destaque da Home, primeiro card de Notícias):
   *  carrega já e na frente das outras. No máximo uma por tela. */
  priority?: boolean;
  /** O link do card (o card inteiro), para receber o foco por código. */
  ref?: Ref<HTMLAnchorElement>;
}

// P3: placeholder SVG inline (data URI) substitui dependência externa
// `placehold.co` — elimina request third-party + indisponibilidade do serviço.
// Atributos width/height match com aspect-ratio 16:9 do container (P2 anti-CLS).
const PLACEHOLDER_SVG =
  `data:image/svg+xml;utf8,` +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">' +
      '<rect width="800" height="450" fill="#1a1a1a"/>' +
      '<text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" ' +
      'fill="#ffffff" font-family="serif" font-size="48" font-weight="700">Interpop</text>' +
      '</svg>',
  );

export function NewsCard({
  article,
  variant = 'default',
  titleAs = 'h3',
  priority = false,
  ref,
}: NewsCardProps) {
  const catVariant = categoryVariant(
    article.category?.slug ?? article.category?.name,
  );
  const Title = titleAs;
  // A capa voa do card até o artigo (Fatia 6c). Sem capa, sem voo.
  const { attachBox, onClick } = useCardFlight(
    article.slug,
    Boolean(article.cover_image),
  );

  return (
    <Link
      ref={ref}
      to={`/noticia/${article.slug}`}
      className={`news-card news-card--${variant}`}
      data-category={catVariant}
      aria-label={article.title}
      onClick={onClick}
    >
      <div className="news-card__image" ref={attachBox}>
        <img
          src={article.cover_image ?? PLACEHOLDER_SVG}
          alt=""
          {...(priority
            ? { loading: 'eager', decoding: 'async', fetchPriority: 'high' }
            : { loading: 'lazy' })}
          width={800}
          height={450}
        />
        {article.category && (
          <Badge category={catVariant}>{article.category.name}</Badge>
        )}
      </div>
      <div className="news-card__body">
        <Title className="news-card__title">{article.title}</Title>
        {variant !== 'compact' && (
          <p className="news-card__excerpt">{article.excerpt}</p>
        )}
        <div className="news-card__meta">
          <div className="news-card__author">
            <Avatar
              src={article.author.avatar}
              initial={article.author.avatar_initial}
              className="news-card__avatar"
            />
            <span>{article.author.full_name}</span>
          </div>
          <div className="news-card__info">
            <span>{formatDateShort(article.published_at)}</span>
            {article.comment_count > 0 && (
              <>
                <span>·</span>
                <span>
                  {article.comment_count} comentário
                  {article.comment_count !== 1 ? 's' : ''}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
