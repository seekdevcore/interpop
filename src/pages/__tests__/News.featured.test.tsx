/**
 * /noticias: o primeiro card largo (F7).
 *
 * Só sem busca enviada: numa lista de resultados, o primeiro não vale mais
 * espaço que o segundo. Com categoria e sem busca, continua largo.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import articleService from '@/services/articleService';
import { makeArticle } from '@/test/articles';
import { stubMotionMedia, unstubMotionMedia } from '@/test/motion';
import { News } from '../News';

vi.mock('@/services/articleService', () => ({
  default: { list: vi.fn(), getCachedCategories: vi.fn() },
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

const list = vi.mocked(articleService.list);
const answer = (ids: number[], count = ids.length) =>
  ({
    data: {
      results: ids.map((n) =>
        makeArticle(n, { cover_image: `https://exemplo.test/${n}.webp` }),
      ),
      count,
    },
  }) as never;

const renderNews = (url = '/noticias') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <News />
    </MemoryRouter>,
  );
const card = (n: number) =>
  screen.findByRole('link', { name: `Título do artigo ${n}` });
const cards = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.home-grid > *'));
/** Um booleano por card, na ordem da tela: é largo? */
const wide = () =>
  cards().map((el) => el.classList.contains('news-card--featured'));
/** Um booleano por card: a imagem tem prioridade? */
const first = () =>
  cards().map((el) => {
    const img = el.querySelector('img')!;
    const high = img.getAttribute('fetchpriority') === 'high';
    expect(img).toHaveAttribute('loading', high ? 'eager' : 'lazy');
    return high;
  });

beforeEach(() => {
  stubMotionMedia({ reducedMotion: true });
  list.mockReset();
  list.mockResolvedValue(answer([1, 2, 3]));
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([
    { id: 1, name: 'Música', slug: 'musica' },
  ]);
});
afterEach(() => {
  unstubMotionMedia();
});

describe('News — primeiro card largo', () => {
  it('sem busca, só o primeiro é largo, e a imagem dele vem antes', async () => {
    renderNews();
    await card(1);
    expect(wide()).toEqual([true, false, false]);
    expect(first()).toEqual([true, false, false]);
  });

  it('com busca enviada, todos são iguais, e a primeira imagem ainda vem antes', async () => {
    renderNews('/noticias?busca=kpop');
    await card(1);
    expect(wide()).toEqual([false, false, false]);
    expect(first()).toEqual([true, false, false]);
  });

  it('com categoria e sem busca, o primeiro continua largo', async () => {
    renderNews('/noticias?categoria=musica');
    await card(1);
    expect(wide()).toEqual([true, false, false]);
  });

  it('com categoria e busca, todos são iguais', async () => {
    renderNews('/noticias?categoria=musica&busca=kpop');
    await card(1);
    expect(wide()).toEqual([false, false, false]);
  });

  it('texto só digitado não muda a lista; enviar iguala; escolher categoria devolve o largo', async () => {
    const user = userEvent.setup();
    renderNews();
    await card(1);
    await user.type(
      screen.getByRole('searchbox', { name: 'Buscar notícias' }),
      'kpop',
    );
    expect(wide()).toEqual([true, false, false]);

    await user.keyboard('{Enter}');
    await card(1);
    expect(wide()).toEqual([false, false, false]);

    await user.click(screen.getByRole('button', { name: 'Música' }));
    await card(1);
    expect(wide()).toEqual([true, false, false]);
  });

  it('"Ver mais" não cria outro card largo nem outra imagem na frente', async () => {
    const user = userEvent.setup();
    list.mockResolvedValueOnce(answer([1, 2], 4));
    list.mockResolvedValueOnce(answer([3, 4], 4));
    renderNews();
    await card(1);
    await user.click(screen.getByRole('button', { name: 'Ver mais notícias' }));
    const novo = await card(3);
    await waitFor(() => expect(novo).toHaveFocus());
    expect(wide()).toEqual([true, false, false, false]);
    expect(first()).toEqual([true, false, false, false]);
  });

  it('lista com uma matéria só: ela é larga', async () => {
    list.mockResolvedValue(answer([1]));
    renderNews();
    await card(1);
    expect(wide()).toEqual([true]);
    expect(screen.getByText('1 artigo')).toBeInTheDocument();
  });

  it('lista vazia: só o aviso, sem grade', async () => {
    list.mockResolvedValue(answer([]));
    renderNews();
    await screen.findByText('Nenhum artigo disponível no momento.');
    expect(document.querySelector('.home-grid')).toBeNull();
    expect(document.querySelector('.news-card')).toBeNull();
  });
});

describe('News — blocos de carregamento', () => {
  const blocks = () =>
    Array.from(document.querySelectorAll('.home-loading > *'), (el) =>
      el.classList.contains('home-skeleton--featured'),
    );

  beforeEach(() => {
    list.mockReturnValue(new Promise(() => {}));
  });

  it('sem busca, o primeiro bloco tem o tamanho do card largo', () => {
    renderNews();
    expect(blocks()).toEqual([true, false, false, false, false, false]);
  });

  it('com busca, os blocos são iguais', () => {
    renderNews('/noticias?busca=kpop');
    expect(blocks()).toEqual([false, false, false, false, false, false]);
  });
});
