/**
 * `<FilterAuthor>` — filtro de autor (F-31 CA16), combobox APG.
 *
 * Gatilho abre um popover (`role="dialog"`) com um `input role="combobox"` +
 * `ul role="listbox"`. Search-as-you-type (≥2 chars, debounce 250ms) busca
 * autores via `useAuthors`. Selecionar grava `?author=<uuid>` na URL (SSOT,
 * ADR-027) e fecha. Teclado: ↓/↑ movem o `aria-activedescendant`, Enter
 * seleciona, Escape fecha; clique-fora fecha. Exceção justificada à ADR-028
 * (que veda combobox só no `SearchInput`).
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useAuthors } from '../hooks/useAuthors';
import { useSearchParamsState } from '../hooks/useSearchParamsState';
import type { AuthorLookupItem } from '../types';
import './FilterAuthor.css';

const EMPTY: AuthorLookupItem[] = [];

interface FilterAuthorProps {
  /** Chamado após selecionar (fechar o overlay na integração). */
  onApplied?: () => void;
}

export function FilterAuthor({ onApplied }: FilterAuthorProps) {
  const { state, setFilter } = useSearchParamsState();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const debounced = useDebouncedValue(term, 250);
  const { data, isFetching } = useAuthors(debounced);
  const authors = data ?? EMPTY;
  const [activeIndex, setActiveIndex] = useState(-1);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const optionId = (i: number) => `${listId}-opt-${i}`;

  const tooShort = debounced.trim().length < 2;

  // Realça a 1ª option quando a lista muda (base do aria-activedescendant).
  useEffect(() => {
    setActiveIndex(authors.length ? 0 : -1);
  }, [authors]);

  // Fecha ao clicar fora.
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

  // Foca o input ao abrir.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const choose = (a: AuthorLookupItem) => {
    setFilter('author', a.id);
    setTerm('');
    setOpen(false);
    onApplied?.();
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, authors.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const a = authors[activeIndex];
      if (a) choose(a);
    }
  };

  return (
    <div className="filter-author" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="filter-author__trigger"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Autor{state.author ? ' (1)' : ''}
      </button>

      {open && (
        <div
          className="filter-author__popover"
          role="dialog"
          aria-label="Filtrar por autor"
        >
          <input
            ref={inputRef}
            type="text"
            className="filter-author__input"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 ? optionId(activeIndex) : undefined
            }
            placeholder="Buscar autor…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={onInputKeyDown}
          />
          <ul
            id={listId}
            role="listbox"
            aria-label="Autores"
            className="filter-author__list"
          >
            {tooShort && (
              <li role="presentation" className="filter-author__status">
                Digite ao menos 2 letras.
              </li>
            )}
            {!tooShort && isFetching && authors.length === 0 && (
              <li role="presentation" className="filter-author__status">
                Buscando…
              </li>
            )}
            {!tooShort && !isFetching && authors.length === 0 && (
              <li role="presentation" className="filter-author__status">
                Nenhum autor encontrado.
              </li>
            )}
            {authors.map((a, i) => (
              <li
                key={a.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === activeIndex}
                className="filter-author__option"
                // mousedown preventDefault mantém o foco no input ao clicar.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(a)}
              >
                {a.name}
                {typeof a.article_count === 'number'
                  ? ` (${a.article_count})`
                  : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
