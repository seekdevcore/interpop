/**
 * Spec: F-31 (slice 3.4) — `<FilterBar>` integra os 3 filtros + chips ativos
 * com labels RESOLVIDOS (editoria id→nome, autor uuid→nome) e remoção.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const { fetchCategoriesMock, fetchAuthorMock, fetchAuthorsMock } = vi.hoisted(
  () => ({
    fetchCategoriesMock: vi.fn(),
    fetchAuthorMock: vi.fn(),
    fetchAuthorsMock: vi.fn(),
  }),
);
vi.mock('../../services/filtersService', () => ({
  fetchCategories: fetchCategoriesMock,
  fetchAuthor: fetchAuthorMock,
  fetchAuthors: fetchAuthorsMock,
  CATEGORIES_STALE_TIME: Infinity,
  AUTHORS_STALE_TIME: 0,
}));
vi.mock('../../hooks/useDebouncedValue', () => ({
  useDebouncedValue: (v: string) => v,
}));

import { FilterBar } from '../FilterBar';

function UrlProbe() {
  const [p] = useSearchParams();
  return <output data-testid="url">{p.toString()}</output>;
}

function renderFB(url = '/buscar?q=k') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <FilterBar />
        <UrlProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchCategoriesMock.mockReset().mockResolvedValue([
    { id: 1, name: 'Música', slug: 'musica' },
    { id: 2, name: 'Moda', slug: 'moda' },
  ]);
  fetchAuthorMock.mockReset().mockResolvedValue({
    id: 'a1',
    name: 'Ana Lima',
    article_count: 7,
  });
  fetchAuthorsMock.mockReset().mockResolvedValue([]);
});

describe('FilterBar — controles + estado vazio', () => {
  it('renderiza os 3 filtros e "Sem filtros ativos"', () => {
    renderFB();
    expect(screen.getByRole('button', { name: /autor/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /editoria/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('De')).toBeInTheDocument();
    expect(screen.getByLabelText('Até')).toBeInTheDocument();
    expect(screen.getByText(/sem filtros ativos/i)).toBeInTheDocument();
  });
});

describe('FilterBar — chips com labels resolvidos', () => {
  // Mira o CHIP (botão "Remover filtro: …") — o trigger de editoria também
  // mostra o nome resolvido, então `findByText` casaria 2 elementos.
  it('editoria id → nome (chip "Editoria: Música")', async () => {
    renderFB('/buscar?q=k&category=1');
    expect(
      await screen.findByRole('button', {
        name: /Remover filtro: Editoria: Música/,
      }),
    ).toBeInTheDocument();
  });

  it('autor uuid → nome (chip "Autor: Ana Lima")', async () => {
    renderFB('/buscar?q=k&author=a1');
    expect(
      await screen.findByRole('button', {
        name: /Remover filtro: Autor: Ana Lima/,
      }),
    ).toBeInTheDocument();
  });

  it('período formatado', () => {
    renderFB('/buscar?q=k&de=2026-01-01&ate=2026-12-31');
    expect(
      screen.getByRole('button', {
        name: /Remover filtro: Período: 2026-01-01 a 2026-12-31/,
      }),
    ).toBeInTheDocument();
  });
});

describe('FilterBar — remoção de chip', () => {
  it('remover o chip de editoria limpa o param (preserva q)', async () => {
    renderFB('/buscar?q=k&category=1');
    const chip = await screen.findByRole('button', {
      name: /Remover filtro: Editoria: Música/,
    });
    fireEvent.click(chip);
    const url = screen.getByTestId('url').textContent ?? '';
    expect(url).not.toMatch(/category=/);
    expect(url).toMatch(/q=k/);
  });
});
