/**
 * Home: o "Ver todas" do cabeçalho de Últimas Notícias (Fatia 5 da réplica
 * animada).
 *
 * Antes era um link de texto "Ver todas →". Agora é o link de seta, com a
 * seta em SVG decorativo. O nome acessível continua diferente do botão
 * "Ver todas as notícias" do fim da seção, que aponta para o mesmo lugar
 * (o WAVE acusa "Redundant link" quando os dois nomes são iguais).
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import articleService from '@/services/articleService';
import { Home } from '../Home';

vi.mock('@/services/articleService', () => ({
  default: { list: vi.fn() },
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

beforeEach(() => {
  vi.mocked(articleService.list).mockResolvedValue({
    data: { results: [] },
  } as never);
});

describe('Home — "Ver todas" de Últimas Notícias', () => {
  it('é o link de seta para frente, apontando para /noticias', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    await screen.findByText('Nenhum artigo disponível no momento.');

    const link = screen.getByRole('link', {
      name: 'Ver todas as notícias do header',
    });
    expect(link).toHaveAttribute('href', '/noticias');
    expect(link).toHaveClass(
      'home-news__see-all',
      'arrow-link',
      'arrow-link--forward',
    );
    expect(link.textContent).toBe('Ver todas');
    expect(
      link.querySelector('.arrow-link__icon svg[aria-hidden="true"]'),
    ).not.toBeNull();
  });

  it('o botão do fim da seção continua com o nome próprio', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    await screen.findByText('Nenhum artigo disponível no momento.');

    const cta = screen.getByRole('link', { name: 'Ver todas as notícias' });
    expect(cta).toHaveClass('btn', 'btn--outline');
    expect(cta).not.toHaveClass('arrow-link');
  });

  it('o botão do fim da seção ganha o preenchimento circular (Fatia 6a)', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    await screen.findByText('Nenhum artigo disponível no momento.');

    const cta = screen.getByRole('link', { name: 'Ver todas as notícias' });
    expect(cta).toHaveClass('btn--mo', 'btn--lg');
    expect(cta.querySelector('.btn__fill')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });
});
