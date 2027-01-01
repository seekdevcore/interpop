import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Avatar } from '../components/ui/Avatar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ArticleShareBar } from '../components/article/ArticleShareBar';
import { ArticleAdminActions } from '../components/article/ArticleAdminActions';
import { articleAccess } from '../utils/contentAccess';
import { formatDateLong } from '../utils/formatDate';
import { ArticleComments } from '../components/article/ArticleComments';
import { ReadingProgress } from '../components/article/ReadingProgress';
import { useAuth } from '../contexts/AuthContext';
import articleService, { type ApiArticle } from '../services/articleService';
import { authService } from '../services/authService';
import { renderArticleBody } from '../utils/renderArticleBody';
import { useLineReveal } from '../motion/useLineReveal';
import { useCoverFlight, type CoverState } from '../motion/coverFlight';
import '../styles/article-body.css';
import './Article.css';

/** Estado da capa para o voo do card (Fatia 6c). */
function coverState(
  slug: string | undefined,
  article: ApiArticle | null,
  loading: boolean,
  error: string,
): CoverState {
  if (loading) return 'loading';
  if (error || !article) return 'none';
  // Um render com o artigo anterior, logo depois de trocar de slug.
  if (article.slug !== slug) return 'loading';
  return article.cover_image ? 'cover' : 'none';
}

/**
 * Rascunho responde 404 a quem não pode vê-lo, e quem está com o token de
 * acesso vencido (30 min) chega ao servidor como visitante. Com sessão aberta,
 * um 404 renova o token (`me` passa pelo refresh do api.ts) e tenta mais uma
 * vez. Se a sessão caiu, vale a primeira resposta.
 */
async function fetchArticle(slug: string, hasSession: () => boolean) {
  try {
    return await articleService.get(slug);
  } catch (err) {
    const { response } = err as { response?: { status?: number } };
    if (response?.status !== 404 || !hasSession()) throw err;
    try {
      await authService.me();
    } catch {
      throw err;
    }
    return articleService.get(slug);
  }
}

function readingTime(body: string): number {
  const words = body.trim().split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** O aviso ao lado da data original: vale a mudança mais recente. */
function changeNotice({ republished_at, edited_at }: ApiArticle) {
  const at = (date?: string | null) => (date ? Date.parse(date) : 0);
  if (!republished_at && !edited_at) return '';
  return at(edited_at) > at(republished_at) ? 'Editada' : 'Publicada novamente';
}

export function Article() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { currentUser, can, isLoading } = useAuth();

  const [article, setArticle] = useState<ApiArticle | null>(null);
  const [loadError, setLoadError] = useState<string>('');
  const [loadingArticle, setLoading] = useState(true);
  const viewedRef = useRef(false);

  // Ref, e não dependência do carregamento: entrar ou sair com a matéria
  // aberta não a carrega de novo.
  const hasSessionRef = useRef(false);
  useEffect(() => {
    hasSessionRef.current = isLoading || currentUser !== null;
  }, [isLoading, currentUser]);

  // Load article
  useEffect(() => {
    if (!slug) {
      navigate('/');
      return;
    }
    // A segunda tentativa pode chegar depois de a pessoa abrir outra matéria.
    let active = true;
    setLoading(true);
    setLoadError('');
    fetchArticle(slug, () => hasSessionRef.current)
      .then((r) => {
        if (active) setArticle(r.data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const e = err as {
          response?: { status?: number; data?: { detail?: string } };
          request?: unknown;
        };
        const status = e?.response?.status;
        const detail = e?.response?.data?.detail;
        if (status === 404) {
          setLoadError('Artigo não encontrado.');
        } else if (status) {
          setLoadError(
            detail ?? `Erro inesperado do servidor (HTTP ${status}).`,
          );
        } else if (e?.request) {
          setLoadError(
            'Não foi possível alcançar o servidor. Verifique se o backend está rodando.',
          );
        } else {
          setLoadError('Erro inesperado ao carregar o artigo.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, navigate]);

  // Record view once
  useEffect(() => {
    if (article && !viewedRef.current) {
      viewedRef.current = true;
      articleService.recordView(article.slug).catch(() => {});
    }
  }, [article]);

  // Título subindo linha a linha (Fatia 6b), uma vez por artigo. Na carga
  // fria da página fica parado (ver useLineReveal).
  const titleRef = useRef<HTMLHeadingElement>(null);
  useLineReveal(titleRef, loadingArticle ? null : article?.title, {
    duration: 0.8,
    stagger: 0.08,
    delay: 0.1,
  });

  // Capa que voa do card (Fatia 6c): destino da ida, ponto de partida da
  // volta.
  const coverRef = useCoverFlight(
    slug,
    coverState(slug, article, loadingArticle, loadError),
  );

  if (loadingArticle) {
    return (
      <PageLayout>
        <div
          className="article-loading"
          role="status"
          aria-label="Carregando artigo"
        >
          <div className="article-loading__spinner" />
        </div>
      </PageLayout>
    );
  }

  if (loadError || !article) {
    return (
      <PageLayout>
        <div
          className="container-sm"
          style={{ paddingBlock: '4rem', textAlign: 'center' }}
        >
          <h1
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '2rem',
              marginBottom: '1rem',
            }}
          >
            {loadError
              ? 'Não foi possível abrir o artigo'
              : 'Artigo indisponível'}
          </h1>
          <p style={{ color: 'var(--clr-muted)', marginBottom: '2rem' }}>
            {loadError || 'Tente novamente em instantes.'}
          </p>
          <Button variant="primary" onClick={() => navigate('/')}>
            Voltar ao início
          </Button>
        </div>
      </PageLayout>
    );
  }

  const { canEdit, canDelete } = articleAccess(can, currentUser, article);

  const notice = changeNotice(article);

  return (
    <PageLayout>
      <ReadingProgress />

      <article className="article-page">
        <div className="container-sm">
          <nav className="article-breadcrumb" aria-label="Localização atual">
            <Link to="/">Início</Link>
            <span aria-hidden="true">›</span>
            {article.category && (
              <Link to={`/noticias?categoria=${article.category.slug}`}>
                {article.category.name}
              </Link>
            )}
            {article.category && <span aria-hidden="true">›</span>}
            <span aria-current="page">Artigo</span>
          </nav>

          <header className="article-header">
            {article.category && (
              <Badge variant="subtle">{article.category.name}</Badge>
            )}
            <h1 key={article.title} ref={titleRef} className="article-title">
              {article.title}
            </h1>
            <p className="article-excerpt">{article.excerpt}</p>

            <div className="article-byline">
              <div className="article-author">
                <Avatar
                  src={article.author.avatar}
                  initial={article.author.avatar_initial}
                  className="article-author__avatar"
                />
                <div className="article-author__info">
                  <strong>{article.author.full_name}</strong>
                  <span>
                    {article.author.role === 'admin' ||
                    article.author.role === 'dev'
                      ? 'Editor'
                      : 'Colaborador'}
                  </span>
                </div>
              </div>
              <div className="article-meta">
                {article.published_at && (
                  <time dateTime={article.published_at}>
                    {formatDateLong(article.published_at)}
                  </time>
                )}
                {notice && <span>{notice}</span>}
                <span>{readingTime(article.body ?? '')} min de leitura</span>
              </div>
            </div>

            <ArticleShareBar title={article.title} />

            <ArticleAdminActions
              slug={article.slug}
              canEdit={canEdit}
              canDelete={canDelete}
            />
          </header>
        </div>

        {article.cover_image && (
          <figure className="article-cover">
            {/* P2: width/height hint para o browser reservar área antes do
                load (anti-CLS). Aspect-ratio do container (16:9) e o CSS
                aplicam object-fit: cover — atributos NÃO travam o tamanho
                renderizado, só dão a proporção. */}
            <img
              ref={coverRef}
              src={article.cover_image}
              alt={article.title}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              width={1600}
              height={900}
            />
            {article.cover_caption && (
              <figcaption className="article-cover__caption">
                {article.cover_caption}
              </figcaption>
            )}
          </figure>
        )}

        <div className="container-sm">
          <div className="article-body">
            {renderArticleBody(article.body ?? '', article.author.full_name)}
          </div>

          <hr className="article-divider" />

          <div className="article-author-card">
            <Avatar
              src={article.author.avatar}
              initial={article.author.avatar_initial}
              className="article-author-card__avatar"
            />
            <div>
              <p className="article-author-card__name">
                {article.author.full_name}
              </p>
              {article.author.username && (
                <p className="article-author-card__username">
                  @{article.author.username}
                </p>
              )}
              <p className="article-author-card__role">
                {article.author.role === 'admin' ||
                article.author.role === 'dev'
                  ? 'Editor'
                  : 'Colaborador'}
              </p>
              {article.author.bio && (
                <p className="article-author-card__bio">{article.author.bio}</p>
              )}
            </div>
          </div>

          <hr className="article-divider" />

          <ArticleComments
            slug={article.slug}
            currentUser={currentUser}
            canComment={can('comments.create')}
          />
        </div>
      </article>
    </PageLayout>
  );
}
