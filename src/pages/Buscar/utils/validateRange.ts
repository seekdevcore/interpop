/**
 * Validação pura do intervalo de datas do filtro (F-31 CA18 / ADR-048).
 *
 * Sem DOM, sem dependências — o `<FilterDateRange>` usa o retorno para habilitar
 * "Aplicar" e renderizar a mensagem de erro (`aria-describedby`). Datas no
 * formato nativo `<input type="date">` = `YYYY-MM-DD`.
 */
export type DateRangeErrorCode = 'invalid' | 'inverted';

export interface DateRangeError {
  field: 'de' | 'ate';
  code: DateRangeErrorCode;
  message: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `true` só para uma data de calendário real (rejeita 2026-13-40, 2026-02-30). */
function isValidISODate(s: string): boolean {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  return d.toISOString().slice(0, 10) === s;
}

export function validateRange(
  de?: string,
  ate?: string,
): DateRangeError | null {
  if (de && !isValidISODate(de)) {
    return { field: 'de', code: 'invalid', message: 'Data inicial inválida.' };
  }
  if (ate && !isValidISODate(ate)) {
    return { field: 'ate', code: 'invalid', message: 'Data final inválida.' };
  }
  // Comparação lexicográfica é correta para `YYYY-MM-DD`.
  if (de && ate && ate < de) {
    return {
      field: 'ate',
      code: 'inverted',
      message: 'A data final deve ser igual ou posterior à inicial.',
    };
  }
  return null;
}
