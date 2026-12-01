/**
 * 404: botões com movimento (Fatia 6a, ADR-050).
 *
 * "Ir para a home" ganha a mola; "Ver todas as notícias" ganha o
 * preenchimento circular. Continuam links (navegação), não botões.
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotFound } from '../NotFound';

vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

describe('NotFound — botões', () => {
  it('Ir para a home: link com mola', () => {
    render(
      <MemoryRouter initialEntries={['/nada']}>
        <NotFound />
      </MemoryRouter>,
    );
    const home = screen.getByRole('link', { name: 'Ir para a home' });
    expect(home).toHaveAttribute('href', '/');
    expect(home).toHaveClass('btn', 'btn--primary', 'btn--lg', 'btn--mo');
    expect(home.querySelector('.btn__fill')).toBeNull();
  });

  it('Ver todas as notícias: link com preenchimento', () => {
    render(
      <MemoryRouter initialEntries={['/nada']}>
        <NotFound />
      </MemoryRouter>,
    );
    const all = screen.getByRole('link', { name: 'Ver todas as notícias' });
    expect(all).toHaveAttribute('href', '/noticias');
    expect(all).toHaveClass('btn', 'btn--outline', 'btn--lg', 'btn--mo');
    expect(all.querySelector('.btn__fill')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });
});
