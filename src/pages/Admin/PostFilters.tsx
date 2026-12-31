/** Busca, categoria e status de Publicações, guardados no endereço. */
import { useEffect, useState } from 'react';
import articleService, { type ApiCategory } from '@/services/articleService';
import { ListSearch } from './ListSearch';
import type { ListQuery } from './useListQuery';

const STATUSES = [
  { value: '', label: 'Todos' },
  { value: 'published', label: 'Publicados' },
  { value: 'draft', label: 'Rascunhos' },
] as const;

export function PostFilters({ query }: { query: ListQuery }) {
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  useEffect(() => {
    articleService
      .getCachedCategories()
      .then(setCategories)
      .catch(() => {}); // Sem as categorias, os outros filtros funcionam.
  }, []);
  const known = categories.some((c) => c.slug === query.category);

  return (
    <div className="admin__list-controls" role="search">
      <ListSearch
        value={query.search}
        onSearch={query.setSearch}
        label="Buscar publicações"
        placeholder="Buscar por título, conteúdo ou autor..."
      />
      <div className="admin__filter">
        <label htmlFor="posts-category">Categoria</label>
        <select
          id="posts-category"
          value={query.category}
          onChange={(e) => query.setCategory(e.target.value)}
        >
          <option value="">Todas</option>
          {/* A do endereço pode não estar na lista, ou a lista não ter vindo. */}
          {query.category && !known && (
            <option value={query.category}>{query.category}</option>
          )}
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div
        className="admin-posts__status-segmented"
        role="group"
        aria-label="Filtrar por status"
      >
        {STATUSES.map(({ value, label }) => (
          <button
            key={label}
            type="button"
            className={`admin-posts__seg-btn ${query.status === value ? 'admin-posts__seg-btn--active' : ''}`.trim()}
            aria-pressed={query.status === value}
            onClick={() => query.setStatus(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
