/**
 * `<FilterCategory>` — filtro de editoria (F-31 CA17).
 *
 * Gatilho (`aria-haspopup`/`aria-expanded`) abre um `role="menu"` com as
 * editorias como `menuitemradio` (seleção ÚNICA — ADR-048). As categorias vêm
 * do endpoint já existente via `useCategories` (cache longo). Selecionar grava
 * `?category=<id>` na URL (SSOT, ADR-027); re-selecionar a ativa limpa o filtro.
 * `Escape`/clique-fora fecham; o foco volta ao gatilho.
 *
 * Self-contained (popover/`<dialog>` vêm na sub-slice de integração).
 */
import { useEffect, useRef, useState } from 'react';

import { useCategories } from '../hooks/useCategories';
import { useSearchParamsState } from '../hooks/useSearchParamsState';
import './FilterCategory.css';

interface FilterCategoryProps {
  /** Chamado após selecionar (fechar o overlay na integração). */
  onApplied?: () => void;
}

export function FilterCategory({ onApplied }: FilterCategoryProps) {
  const { data: categories = [], isLoading, isError } = useCategories();
  const { state, setFilter } = useSearchParamsState();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selected = state.category;
  const selectedName = categories.find((c) => c.id === selected)?.name;

  // Fecha ao clicar fora do componente.
  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const choose = (id: number) => {
    // Toggle: re-selecionar a editoria ativa limpa o filtro.
    setFilter('category', id === selected ? undefined : id);
    setOpen(false);
    onApplied?.();
  };

  return (
    <div className="filter-category" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="filter-category__trigger"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {selected ? `Editoria: ${selectedName ?? selected}` : 'Editoria'}
      </button>

      {open && (
        <ul
          className="filter-category__menu"
          role="menu"
          aria-label="Editorias"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              close();
            }
          }}
        >
          {isLoading && (
            <li role="none" className="filter-category__status">
              Carregando…
            </li>
          )}
          {isError && (
            <li role="none" className="filter-category__status">
              Não foi possível carregar as editorias.
            </li>
          )}
          {categories.map((c) => (
            <li role="none" key={c.id}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={c.id === selected}
                className="filter-category__item"
                onClick={() => choose(c.id)}
              >
                {c.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
