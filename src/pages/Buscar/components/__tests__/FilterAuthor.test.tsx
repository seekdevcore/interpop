/**
 * Spec: F-31 CA16 (slice 3.3) — `<FilterAuthor>` (combobox APG).
 *
 * Gatilho abre um popover com `input role="combobox"` + `ul role="listbox"`.
 * Search-as-you-type (≥2 chars) busca autores via TanStack Query (mockado).
 * Selecionar grava `?author=<uuid>` na URL e fecha. Teclado: ↓/↑ movem,
 * Enter seleciona, Escape fecha. Debounce é mockado como identidade (sem
 * fake-timers — evita o conflito waitFor × timers).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const { fetchAuthorsMock } = vi.hoisted(() => ({ fetchAuthorsMock: vi.fn() }));
vi.mock('../../services/filtersService', () => ({
  fetchAuthors: fetchAuthorsMock,
  AUTHORS_STALE_TIME: 0,
}));
vi.mock('../../hooks/useDebouncedValue', () => ({
  useDebouncedValue: (v: string) => v,
}));

import { FilterAuthor } from '../FilterAuthor';

const AUTHORS = [
  { id: 'a1', name: 'Ana Lima', article_count: 7 },
  { id: 'a2', name: 'Bruno Sá', article_count: 3 },
];

function UrlProbe() {
  const [p] = useSearchParams();
  return <output data-testid="url">{p.toString()}</output>;
}

function renderFA(url = '/buscar?q=k') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <FilterAuthor />
        <UrlProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function openAndType(text: string) {
  fireEvent.click(screen.getByRole('button', { name: /autor/i }));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: text } });
}

beforeEach(() => {
  fetchAuthorsMock.mockReset();
  fetchAuthorsMock.mockResolvedValue(AUTHORS);
});

describe('FilterAuthor', () => {
  it('abre o popover com combobox', () => {
    renderFA();
    fireEvent.click(screen.getByRole('button', { name: /autor/i }));
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('menos de 2 chars → dica, sem options', () => {
    renderFA();
    openAndType('A');
    expect(screen.getByText(/ao menos 2/i)).toBeInTheDocument();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(fetchAuthorsMock).not.toHaveBeenCalled();
  });

  it('≥2 chars → lista autores como options', async () => {
    renderFA();
    openAndType('An');
    expect(
      await screen.findByRole('option', { name: /Ana Lima/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('clicar numa option grava ?author=<id> e fecha', async () => {
    renderFA('/buscar?q=k');
    openAndType('An');
    fireEvent.click(await screen.findByRole('option', { name: /Ana Lima/ }));
    const url = screen.getByTestId('url').textContent ?? '';
    expect(url).toMatch(/author=a1/);
    expect(url).toMatch(/q=k/);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('teclado: ↓ + Enter seleciona o 2º autor', async () => {
    renderFA();
    openAndType('an');
    await screen.findByRole('option', { name: /Ana Lima/ });
    const input = screen.getByRole('combobox');
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // 0 -> 1 (Bruno)
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('url').textContent ?? '').toMatch(/author=a2/);
  });

  it('Escape fecha o popover', () => {
    renderFA();
    openAndType('An');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});
