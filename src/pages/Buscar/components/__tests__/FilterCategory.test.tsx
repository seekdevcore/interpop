/**
 * Spec: F-31 CA17 (slice 3.2) — `<FilterCategory>`.
 *
 * Dropdown de editoria: gatilho (`aria-haspopup`/`aria-expanded`) abre um
 * `role="menu"` com as categorias como `menuitemradio` (seleção única). As
 * categorias vêm de `/api/v1/categories/` via TanStack Query (mockado aqui).
 * Selecionar grava `?category=<id>` na URL (SSOT); re-selecionar a ativa limpa;
 * `Escape` fecha. `aria-checked` reflete o estado da URL.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const { fetchCategoriesMock } = vi.hoisted(() => ({
  fetchCategoriesMock: vi.fn(),
}));
vi.mock('../../services/filtersService', () => ({
  fetchCategories: fetchCategoriesMock,
  CATEGORIES_STALE_TIME: Infinity,
}));

import { FilterCategory } from '../FilterCategory';

const CATS = [
  { id: 1, name: 'Música', slug: 'musica' },
  { id: 2, name: 'Moda', slug: 'moda' },
  { id: 3, name: 'Cinema', slug: 'cinema' },
];

function UrlProbe() {
  const [p] = useSearchParams();
  return <output data-testid="url">{p.toString()}</output>;
}

function renderFC(url = '/buscar?q=k') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <FilterCategory />
        <UrlProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchCategoriesMock.mockReset();
  fetchCategoriesMock.mockResolvedValue(CATS);
});

describe('FilterCategory', () => {
  it('abre o menu e lista as categorias como menuitemradio', async () => {
    renderFC();
    fireEvent.click(screen.getByRole('button', { name: /editoria/i }));
    expect(
      await screen.findByRole('menuitemradio', { name: 'Música' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(3);
  });

  it('selecionar grava ?category=<id> na URL', async () => {
    renderFC('/buscar?q=k');
    fireEvent.click(screen.getByRole('button', { name: /editoria/i }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Moda' }));
    const url = screen.getByTestId('url').textContent ?? '';
    expect(url).toMatch(/category=2/);
    expect(url).toMatch(/q=k/);
  });

  it('reflete a categoria da URL (aria-checked) e re-selecionar limpa', async () => {
    renderFC('/buscar?q=k&category=1');
    fireEvent.click(screen.getByRole('button', { name: /editoria/i }));
    const musica = await screen.findByRole('menuitemradio', { name: 'Música' });
    expect(musica).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(musica); // toggle off
    expect(screen.getByTestId('url').textContent ?? '').not.toMatch(
      /category=/,
    );
  });

  it('Escape fecha o menu', async () => {
    renderFC();
    fireEvent.click(screen.getByRole('button', { name: /editoria/i }));
    await screen.findByRole('menu');
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
