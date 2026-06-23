/**
 * `<FilterBar>` — barra de filtros da busca (F-31). Substitui o shell
 * `FilterChips` do Sprint 4 (que já se anunciava "a ser plugado no Sprint 5").
 *
 * Compõe os 3 controles (autor, editoria, período) + os chips dos filtros
 * ATIVOS, com labels RESOLVIDOS: editoria `id → nome` (useCategories), autor
 * `uuid → nome` (useAuthor), período formatado. Cada chip remove via
 * `clearFilter` (preserva `q`, CA21).
 *
 * Diferido p/ slice 4 (validado em E2E/a11y): `<dialog>` mobile agregando os 3
 * (ADR-047) e uniformizar o date-range como popover.
 */
import type { FilterKey } from '../hooks/useSearchParamsState';
import { useSearchParamsState } from '../hooks/useSearchParamsState';
import { useCategories } from '../hooks/useCategories';
import { useAuthor } from '../hooks/useAuthor';
import { FilterAuthor } from './FilterAuthor';
import { FilterCategory } from './FilterCategory';
import { FilterDateRange } from './FilterDateRange';
import './FilterBar.css';

interface Chip {
  key: string;
  label: string;
  clear: FilterKey[];
}

function formatPeriod(de?: string, ate?: string): string | null {
  if (de && ate) return `Período: ${de} a ${ate}`;
  if (de) return `Período: desde ${de}`;
  if (ate) return `Período: até ${ate}`;
  return null;
}

export function FilterBar() {
  const { state, clearFilter } = useSearchParamsState();
  const { data: categories = [] } = useCategories();
  const { data: author } = useAuthor(state.author);

  const chips: Chip[] = [];
  if (state.author) {
    chips.push({
      key: 'author',
      label: `Autor: ${author?.name ?? '…'}`,
      clear: ['author'],
    });
  }
  if (state.category) {
    const name = categories.find((c) => c.id === state.category)?.name;
    chips.push({
      key: 'category',
      label: `Editoria: ${name ?? state.category}`,
      clear: ['category'],
    });
  }
  const period = formatPeriod(state.de, state.ate);
  if (period) {
    chips.push({ key: 'dateRange', label: period, clear: ['de', 'ate'] });
  }

  return (
    <div className="filter-bar">
      <div className="filter-bar__triggers">
        <FilterAuthor />
        <FilterCategory />
        <FilterDateRange />
      </div>

      {chips.length === 0 ? (
        <div className="filter-chips filter-chips--empty" aria-live="polite">
          <span className="filter-chips__empty-label">Sem filtros ativos</span>
        </div>
      ) : (
        <ul className="filter-chips" aria-label="Filtros aplicados">
          {chips.map((c) => (
            <li key={c.key} className="filter-chip-item">
              <button
                type="button"
                className="filter-chip"
                aria-label={`Remover filtro: ${c.label}`}
                onClick={() => clearFilter(c.clear)}
              >
                <span className="filter-chip__label">{c.label}</span>
                <span aria-hidden="true" className="filter-chip__x">
                  ×
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
