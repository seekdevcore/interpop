/**
 * Spec: F-31 CA18 (slice 3.1) — `<FilterDateRange>`.
 *
 * Dois `<input type="date">` (De/Até) + validação por `validateRange`:
 *   - intervalo invertido → mensagem de erro (`role="alert"`), `aria-invalid`
 *     no campo "Até" e botão "Aplicar" desabilitado;
 *   - intervalo válido → "Aplicar" habilitado; ao clicar, grava `de`+`ate` na
 *     URL (estado = SSOT, ADR-027) numa única atualização (setFilters);
 *   - "Limpar" remove ambos os params.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';

import { FilterDateRange } from '../FilterDateRange';

function UrlProbe() {
  const [p] = useSearchParams();
  return <output data-testid="url">{p.toString()}</output>;
}

function setup(url = '/buscar?q=kpop'): {
  de: HTMLElement;
  ate: HTMLElement;
  apply: HTMLElement;
} {
  render(
    <MemoryRouter initialEntries={[url]}>
      <FilterDateRange />
      <UrlProbe />
    </MemoryRouter>,
  );
  return {
    de: screen.getByLabelText('De'),
    ate: screen.getByLabelText('Até'),
    apply: screen.getByRole('button', { name: /aplicar/i }),
  };
}

describe('FilterDateRange — render', () => {
  it('renderiza os dois campos de data e o botão Aplicar', () => {
    const { de, ate, apply } = setup();
    expect(de).toHaveAttribute('type', 'date');
    expect(ate).toHaveAttribute('type', 'date');
    expect(apply).toBeInTheDocument();
  });
});

describe('FilterDateRange — validação (CA18)', () => {
  it('intervalo invertido (ate < de) → erro + Aplicar desabilitado + aria-invalid', () => {
    const { de, ate, apply } = setup();
    fireEvent.change(de, { target: { value: '2026-12-31' } });
    fireEvent.change(ate, { target: { value: '2026-01-01' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/posterior|igual/i);
    expect(apply).toBeDisabled();
    expect(ate).toHaveAttribute('aria-invalid', 'true');
  });

  it('intervalo válido → sem erro, Aplicar habilitado', () => {
    const { de, ate, apply } = setup();
    fireEvent.change(de, { target: { value: '2026-01-01' } });
    fireEvent.change(ate, { target: { value: '2026-12-31' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(apply).toBeEnabled();
  });
});

describe('FilterDateRange — escrita na URL', () => {
  it('Aplicar grava de+ate na URL preservando q', () => {
    const { de, ate, apply } = setup('/buscar?q=kpop');
    fireEvent.change(de, { target: { value: '2026-01-01' } });
    fireEvent.change(ate, { target: { value: '2026-12-31' } });
    fireEvent.click(apply);
    const url = screen.getByTestId('url').textContent ?? '';
    expect(url).toMatch(/de=2026-01-01/);
    expect(url).toMatch(/ate=2026-12-31/);
    expect(url).toMatch(/q=kpop/);
  });

  it('Limpar remove de+ate da URL', () => {
    render(
      <MemoryRouter
        initialEntries={['/buscar?q=k&de=2026-01-01&ate=2026-12-31']}
      >
        <FilterDateRange />
        <UrlProbe />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /limpar/i }));
    const url = screen.getByTestId('url').textContent ?? '';
    expect(url).not.toMatch(/de=/);
    expect(url).not.toMatch(/ate=/);
    expect(url).toMatch(/q=k/);
  });
});
