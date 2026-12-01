/** Artigo de mentira para testes de página (formato da API). */
import type { ApiArticle } from '@/services/articleService';

export function makeArticle(
  n: number,
  overrides: Partial<ApiArticle> = {},
): ApiArticle {
  return {
    id: `art-${n}`,
    slug: `artigo-${n}`,
    title: `Título do artigo ${n}`,
    excerpt: `Resumo do artigo ${n}.`,
    body: 'Primeiro parágrafo do texto.',
    cover_image: null,
    author: {
      id: 'autor-1',
      username: 'ana',
      full_name: 'Ana Souza',
      avatar: null,
      avatar_initial: 'A',
      role: 'editor',
      bio: '',
    },
    category: { id: 1, name: 'Música', slug: 'musica' },
    status: 'published',
    is_featured: false,
    view_count: 0,
    comment_count: 0,
    published_at: '2026-11-30T12:00:00Z',
    created_at: '2026-11-30T12:00:00Z',
    ...overrides,
  };
}
