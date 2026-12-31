import { useEffect, useRef, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { NewsCard } from '../components/ui/NewsCard';
import { Button } from '../components/ui/Button';
import { categoryVariant } from '../utils/categoryVariant';
import { focusIsStillOn, moveFocus, useFocusMove } from '../utils/focusMove';
import { useCascade } from '../motion/useCascade';
import articleService, {
  type ApiArticle,
  type ApiCategory,
} from '../services/articleService';
import './News.css';

/**
 * Dedicated news archive — wired to the navbar "Notícias" link and the
 * per-category footer/navbar shortcuts (e.g. /noticias?categoria=música).
 *
 * Differs from Home (which is an editorial showcase with hero + featured):
 *   - No hero. The first card opens the archive in the wide format, unless a
 *     search was submitted: results are all the same size (F7).
 *   - URL is the source of truth for category + search, so deep-links
 *     from navbar/footer roundtrip cleanly and the active chip syncs.
 *   - Page size follows the backend default (DRF PAGE_SIZE=20). "Ver mais"
 *     button paginates incrementally — keyboard- and screen-reader-friendly
 *     (preferred over infinite scroll per WCAG 2.4.5).
 */
export function News() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCategory = searchParams.get('categoria') ?? '';
  const urlSearch = searchParams.get('busca') ?? '';

  const [articles, setArticles] = useState<ApiArticle[]>([]);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [activeCategory, setActiveCategory] = useState(urlCategory);
  const [search, setSearch] = useState(urlSearch);
  const [searchInput, setSearchInput] = useState(urlSearch);
  // Cards em cascata na primeira lista (Fatia 6b). Filtro e busca trocam a
  // grade por outra (key abaixo), que aparece parada.
  const gridRef = useCascade<HTMLDivElement>();
  // Foco: "Ver mais" leva ao primeiro card novo; "Limpar filtros", a "Todos".
  const [firstNew, setFirstNew] = useState<number>();
  const newCardRef = useRef<HTMLAnchorElement>(null);
  const allRef = useRef<HTMLButtonElement>(null);
  const focusAfterRender = useFocusMove();
  // Muda a cada filtro ou busca: diz se um "Ver mais" ainda é desta lista.
  const listId = useRef(0);

  // Keep state in sync with URL changes coming from the navbar/footer.
  useEffect(() => {
    setActiveCategory(urlCategory);
  }, [urlCategory]);
  useEffect(() => {
    setSearch(urlSearch);
    setSearchInput(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    // Cache em memória — primeira página/montagem busca; demais reusam.
    articleService
      .getCachedCategories()
      .then(setCategories)
      .catch(() => {});
  }, []);

  /** Devolve se a página chegou e entrou na lista. */
  const fetchArticles = useCallback(
    async (
      pageNum: number,
      searchVal: string,
      categorySlug: string,
      append: boolean,
    ) => {
      const params: Record<string, string> = {
        status: 'published',
        page: String(pageNum),
      };
      if (searchVal) params.search = searchVal;
      if (categorySlug) params.category__slug = categorySlug;

      const list = listId.current;
      try {
        const { data } = await articleService.list(params);
        if (append && list !== listId.current) return false;
        if (append) setArticles((prev) => [...prev, ...data.results]);
        else setArticles(data.results);
        setTotalCount(data.count);
        return true;
      } catch {
        // silent — keeping existing list is the least-disruptive failure
        return false;
      }
    },
    [],
  );

  useEffect(() => {
    listId.current += 1;
    setLoading(true);
    setLoadingMore(false);
    setMoreFailed(false);
    setPage(1);
    fetchArticles(1, search, activeCategory, false).finally(() =>
      setLoading(false),
    );
  }, [search, activeCategory, fetchArticles]);

  const handleLoadMore = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (loadingMore) return;
    const button = e.currentTarget;
    const list = listId.current;
    const next = page + 1;
    setLoadingMore(true);
    // Sai durante a nova tentativa: se ela falhar, é lido de novo.
    setMoreFailed(false);
    const arrived = await fetchArticles(next, search, activeCategory, true);
    if (list !== listId.current) return;
    setLoadingMore(false);
    // Falhou: a página não avança, e o próximo clique pede a mesma.
    if (!arrived) {
      setMoreFailed(true);
      return;
    }
    setPage(next);
    if (focusIsStillOn(button)) {
      setFirstNew(articles.length);
      focusAfterRender(newCardRef);
    }
  };

  const updateUrl = (cat: string, srch: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (cat) next.set('categoria', cat);
        else next.delete('categoria');
        if (srch) next.set('busca', srch);
        else next.delete('busca');
        return next;
      },
      { replace: true },
    );
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput);
    updateUrl(activeCategory, searchInput);
  };

  const handleCategoryChange = (slug: string) => {
    setActiveCategory(slug);
    setSearch('');
    setSearchInput('');
    updateUrl(slug, '');
  };

  const hasMore = articles.length < totalCount;
  // `search` é a busca enviada; o texto ainda no campo não muda a lista.
  const wideFirst = !search;
  const activeCategoryName =
    categories.find((c) => c.slug === activeCategory)?.name ?? '';

  return (
    <PageLayout>
      <section className="news-page" aria-labelledby="news-page-title">
        <div className="container">
          <header className="news-page__header">
            <p className="news-page__eyebrow">Arquivo</p>
            <h1 id="news-page-title" className="news-page__title">
              {activeCategoryName ? activeCategoryName : 'Notícias'}
            </h1>
            <p className="news-page__count">
              {loading
                ? 'Carregando…'
                : `${totalCount} artigo${totalCount !== 1 ? 's' : ''}${
                    activeCategoryName && !loading ? '' : ''
                  }`}
            </p>
          </header>

          <div className="home-filters" role="search">
            <form
              className="home-filters__search"
              onSubmit={handleSearchSubmit}
            >
              <svg
                className="home-filters__icon"
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="8.5"
                  cy="8.5"
                  r="5.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <path
                  d="M13 13l3 3"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar notícias..."
                aria-label="Buscar notícias"
              />
            </form>

            <div
              className="home-filters__categories"
              role="group"
              aria-label="Filtrar por categoria"
            >
              <button
                ref={allRef}
                onClick={() => handleCategoryChange('')}
                className={`home-filters__cat ${activeCategory === '' ? 'home-filters__cat--active' : ''}`}
                aria-pressed={activeCategory === ''}
              >
                Todos
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.slug}
                  onClick={() => handleCategoryChange(cat.slug)}
                  className={`home-filters__cat ${activeCategory === cat.slug ? 'home-filters__cat--active' : ''}`}
                  data-category={categoryVariant(cat.slug)}
                  aria-pressed={activeCategory === cat.slug}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div
              className="home-loading"
              role="status"
              aria-label="Carregando artigos"
            >
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className={`home-skeleton ${wideFirst && i === 0 ? 'home-skeleton--featured' : ''}`}
                />
              ))}
            </div>
          ) : articles.length > 0 ? (
            <div key="grade" ref={gridRef} className="home-grid">
              {articles.map((article, i) => (
                <NewsCard
                  key={article.id}
                  ref={i === firstNew ? newCardRef : undefined}
                  article={article}
                  variant={wideFirst && i === 0 ? 'featured' : 'default'}
                  titleAs="h2"
                  priority={i === 0}
                />
              ))}
            </div>
          ) : (
            <div className="home-empty" role="status">
              <p>
                {search ? (
                  <>
                    Nenhum artigo encontrado para "<strong>{search}</strong>".
                  </>
                ) : activeCategoryName ? (
                  <>
                    Nenhum artigo em <strong>{activeCategoryName}</strong>{' '}
                    ainda.
                  </>
                ) : (
                  'Nenhum artigo disponível no momento.'
                )}
              </p>
              {(search || activeCategory) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setSearchInput('');
                    handleCategoryChange('');
                    moveFocus(allRef.current);
                  }}
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          )}

          {!loading && hasMore && (
            <div className="home-load-more">
              {moreFailed && (
                <p role="alert" className="news-page__more-error">
                  Não foi possível carregar mais notícias. Tente de novo.
                </p>
              )}
              <Button
                variant="outline"
                size="lg"
                onClick={handleLoadMore}
                // `aria-disabled`, e não `disabled`: o botão mantém o foco.
                aria-disabled={loadingMore}
              >
                {loadingMore ? 'Carregando…' : 'Ver mais notícias'}
              </Button>
            </div>
          )}
        </div>
      </section>
    </PageLayout>
  );
}
