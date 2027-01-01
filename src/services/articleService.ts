import api from './api';

export interface ApiCategory {
  id: number;
  name: string;
  slug: string;
}

/** Foto da biblioteca da matéria (ADR-062). O corpo a chama pelo nome. */
export interface ApiPhoto {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
}

export interface ApiArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body?: string;
  cover_image: string | null;
  /** Legenda da capa (G1-style: "Pessoa — Foto: Agência"). Só vem na detail
   *  view (`GET /api/v1/articles/<slug>/`), não na listagem — evita inflar payload. */
  cover_caption?: string;
  /** Só na detail view. */
  photos?: ApiPhoto[];
  author: {
    id: string;
    username: string;
    full_name: string;
    avatar: string | null;
    avatar_initial: string;
    role: 'dev' | 'admin' | 'editor' | 'user';
    bio: string;
  };
  category: ApiCategory | null;
  status: 'draft' | 'published';
  is_featured: boolean;
  view_count: number;
  comment_count: number;
  published_at: string | null;
  created_at: string;
  updated_at?: string;
  /** Última volta ao ar e última edição do texto ou da capa com a matéria no
   *  ar. Só na detail view. `published_at` é sempre a primeira publicação. */
  republished_at?: string | null;
  edited_at?: string | null;
  /** Sobe a cada mudança da matéria (ADR-052). Só na detail view. */
  version?: number;
}

// ApiComment vive em commentService.ts (versão completa com replies, likes,
// is_liked, etc.). Versão simplificada que existia aqui era dead code —
// nada importava dela. Removida em F2 do Improvement-system.md §11.3.

/** Quantas matérias a pessoa vê no Painel, com ou sem filtro na lista. */
export interface ArticleSummary {
  total: number;
  published: number;
  draft: number;
  /** Propostas e pedidos de destaque em aberto. Só para quem decide. */
  awaiting?: number;
}

/** O rascunho só precisa do título; o servidor cobra o resto ao publicar. */
export interface ArticleWritePayload {
  title: string;
  excerpt?: string;
  body?: string;
  category_id?: number | null;
  status?: 'draft' | 'published';
  /** Sem `articles.review` o servidor ignora. */
  is_featured?: boolean;
  /** A que a pessoa abriu. Se já houver outra, o servidor recusa (409). */
  version?: number;
  cover_image?: File | null;
  cover_caption?: string;
  /** O nome do arquivo é o nome da foto no corpo. */
  new_photos?: File[];
  /** Os `id` das fotos retiradas. */
  removed_photos?: string[];
}

/** O que a gravação devolve: os campos de escrita, o id e o endereço. */
export type SavedArticle = Pick<
  ApiArticle,
  | 'id'
  | 'slug'
  | 'title'
  | 'excerpt'
  | 'body'
  | 'cover_image'
  | 'cover_caption'
  | 'photos'
  | 'status'
  | 'is_featured'
  | 'version'
>;

// ── Cache de categorias ───────────────────────────────────────────────
// Categorias mudam muito raramente (admin Django). Em vez de cada página
// (News, CreatePost) refazer GET /api/v1/categories/ a cada montagem, mantemos
// um cache in-module simples. Primeira chamada → request real; chamadas
// subsequentes → resolvem com o array em memória.
let _categoriesCache: ApiCategory[] | null = null;
let _categoriesPromise: Promise<ApiCategory[]> | null = null;

/** Limpa o cache (use após criar/editar categoria — não temos UI pra isso ainda). */
export function invalidateCategoriesCache(): void {
  _categoriesCache = null;
  _categoriesPromise = null;
}

/** Campo ausente não muda; `null` vai vazio, e o servidor o limpa. A lista
 *  repete o campo. */
function toForm(payload: Partial<ArticleWritePayload>) {
  const form = new FormData();
  Object.entries(payload).forEach(([name, value]) => {
    if (value === undefined) return;
    for (const item of Array.isArray(value) ? value : [value])
      form.append(name, item instanceof Blob ? item : String(item ?? ''));
  });
  return form;
}

const articleService = {
  list: (params?: Record<string, string>) =>
    api.get<{ results: ApiArticle[]; count: number }>('/api/v1/articles/', {
      params,
    }),

  /** Cartões de Publicações no Painel. */
  summary: () => api.get<ArticleSummary>('/api/v1/article-summary/'),

  get: (slug: string) => api.get<ApiArticle>(`/api/v1/articles/${slug}/`),

  create: (payload: ArticleWritePayload) =>
    api.post<SavedArticle>('/api/v1/articles/', toForm(payload), {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),

  update: (slug: string, payload: Partial<ArticleWritePayload>) =>
    api.patch<SavedArticle>(`/api/v1/articles/${slug}/`, toForm(payload), {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),

  remove: (slug: string) => api.delete(`/api/v1/articles/${slug}/`),

  recordView: (slug: string) => api.post(`/api/v1/articles/${slug}/view/`),

  listCategories: () =>
    api.get<{ results: ApiCategory[]; count: number }>('/api/v1/categories/'),

  /** Versão cacheada — usar nas páginas que só precisam do array de categorias.
   *  Primeira chamada faz request, subsequentes resolvem com o cache em memória.
   *  Requests paralelos compartilham a mesma Promise (sem N requests simultâneos). */
  getCachedCategories(): Promise<ApiCategory[]> {
    if (_categoriesCache) return Promise.resolve(_categoriesCache);
    if (_categoriesPromise) return _categoriesPromise;
    _categoriesPromise = api
      .get<{ results: ApiCategory[]; count: number }>('/api/v1/categories/')
      .then((r) => {
        _categoriesCache = r.data.results;
        return _categoriesCache;
      })
      .catch((err) => {
        _categoriesPromise = null;
        throw err;
      });
    return _categoriesPromise;
  },
};

export default articleService;
