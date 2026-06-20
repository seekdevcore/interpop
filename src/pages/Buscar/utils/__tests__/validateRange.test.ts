/**
 * Spec: F-31 CA18 — intervalo de datas (de/até) com validação.
 *
 * `validateRange` é a lógica de domínio PURA (sem DOM) que o
 * `<FilterDateRange>` usa para decidir se habilita "Aplicar" e qual mensagem
 * de erro mostrar. Testada à parte (Chicago/state-based: assert no output,
 * zero mock) porque é o coração do CA18.
 */
import { describe, it, expect } from 'vitest';
import { validateRange } from '../validateRange';

describe('validateRange (F-31 CA18)', () => {
  it('sem datas → válido (filtro de período ausente)', () => {
    expect(validateRange()).toBeNull();
    expect(validateRange(undefined, undefined)).toBeNull();
  });

  it('só uma ponta preenchida → válido (intervalo aberto)', () => {
    expect(validateRange('2026-01-01')).toBeNull();
    expect(validateRange(undefined, '2026-12-31')).toBeNull();
  });

  it('intervalo coerente (de ≤ ate) → válido', () => {
    expect(validateRange('2026-01-01', '2026-12-31')).toBeNull();
  });

  it('datas iguais → válido (limite inclusivo)', () => {
    expect(validateRange('2026-05-20', '2026-05-20')).toBeNull();
  });

  it('ate < de → erro `inverted` no campo `ate`', () => {
    const err = validateRange('2026-12-31', '2026-01-01');
    expect(err).not.toBeNull();
    expect(err!.field).toBe('ate');
    expect(err!.code).toBe('inverted');
    expect(err!.message).toMatch(/posterior|igual/i);
  });

  it('data malformada → erro `invalid` no campo certo', () => {
    expect(validateRange('not-a-date', '2026-01-01')!.code).toBe('invalid');
    expect(validateRange('not-a-date', '2026-01-01')!.field).toBe('de');
    expect(validateRange('2026-01-01', 'xx')!.field).toBe('ate');
  });

  it('data fora do calendário (mês/dia impossível) → `invalid`', () => {
    expect(validateRange('2026-13-40')!.code).toBe('invalid');
    expect(validateRange('2026-02-30')!.code).toBe('invalid');
  });
});
