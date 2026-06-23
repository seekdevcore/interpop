/**
 * `<FilterDateRange>` — filtro de intervalo de datas (F-31 CA18).
 *
 * Dois `<input type="date">` nativos (De/Até): teclado, locale e leitor de tela
 * "de fábrica". A validação pura `validateRange` decide o erro; o componente só
 * o reflete (`aria-invalid` + `role="alert"` + "Aplicar" desabilitado). Ao
 * aplicar, grava `de`+`ate` na URL (SSOT, ADR-027) numa única atualização
 * atômica (`setFilters`) — evita que a 2ª escrita sobrescreva a 1ª.
 *
 * Self-contained: renderizável isolado (popover/`<dialog>` vêm nas sub-slices
 * de integração). `onApplied` permite ao container fechar o overlay.
 */
import { useId, useState } from 'react';

import { useSearchParamsState } from '../hooks/useSearchParamsState';
import { validateRange } from '../utils/validateRange';
import './FilterDateRange.css';

interface FilterDateRangeProps {
  /** Chamado após Aplicar/Limpar (fechar o popover na integração). */
  onApplied?: () => void;
}

export function FilterDateRange({ onApplied }: FilterDateRangeProps) {
  const { state, setFilters } = useSearchParamsState();
  const [de, setDe] = useState(state.de ?? '');
  const [ate, setAte] = useState(state.ate ?? '');
  const deId = useId();
  const ateId = useId();
  const errId = useId();

  const error = validateRange(de || undefined, ate || undefined);

  const apply = () => {
    if (error) return;
    setFilters({ de: de || undefined, ate: ate || undefined });
    onApplied?.();
  };

  const clear = () => {
    setDe('');
    setAte('');
    setFilters({ de: undefined, ate: undefined });
    onApplied?.();
  };

  return (
    <fieldset className="filter-daterange">
      <legend className="filter-daterange__legend">
        Período de publicação
      </legend>

      <div className="filter-daterange__field">
        <label htmlFor={deId}>De</label>
        <input
          id={deId}
          type="date"
          value={de}
          // `max`/`min` deixam o seletor nativo já barrar o inverso; a digitação
          // manual ainda é coberta por `validateRange` (cinto + suspensório).
          max={ate || undefined}
          onChange={(e) => setDe(e.target.value)}
          aria-invalid={error?.field === 'de' || undefined}
          aria-describedby={error ? errId : undefined}
        />
      </div>

      <div className="filter-daterange__field">
        <label htmlFor={ateId}>Até</label>
        <input
          id={ateId}
          type="date"
          value={ate}
          min={de || undefined}
          onChange={(e) => setAte(e.target.value)}
          aria-invalid={error?.field === 'ate' || undefined}
          aria-describedby={error ? errId : undefined}
        />
      </div>

      {error && (
        <p id={errId} className="filter-daterange__error" role="alert">
          {error.message}
        </p>
      )}

      <div className="filter-daterange__actions">
        <button
          type="button"
          className="filter-daterange__clear"
          onClick={clear}
        >
          Limpar
        </button>
        <button
          type="button"
          className="filter-daterange__apply"
          onClick={apply}
          disabled={!!error}
        >
          Aplicar
        </button>
      </div>
    </fieldset>
  );
}
