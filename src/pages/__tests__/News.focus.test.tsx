/**
 * /noticias: para onde vai o foco quando o botão usado some ou a lista
 * cresce (WCAG 2.4.3), e o que "Ver mais" faz quando a página não chega.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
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
/** Página de 2 artigos (a API manda 20): página 1 = 1 e 2, página 2 = 3 e 4. */
const page = (n: number, count = 5) =>
  ({
    data: {
      results: [2 * n - 1, 2 * n]
        .filter((i) => i <= count)
        .map((i) => makeArticle(i)),
      count,
    },
  }) as never;
const byPage = (count?: number) => (params?: Record<string, string>) =>
  Promise.resolve(page(Number(params?.page ?? 1), count));

const card = (n: number) =>
  screen.findByRole('link', { name: `Título do artigo ${n}` });
/** O foco vai num efeito, que pode rodar logo depois de o card aparecer. */
const cardFocused = async (n: number) => {
  const link = await card(n);
  await waitFor(() => expect(link).toHaveFocus());
};
const more = () => screen.getByRole('button', { name: 'Ver mais notícias' });
const pages = () => list.mock.calls.map(([params]) => params?.page);

const renderNews = (url = '/noticias') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <News />
    </MemoryRouter>,
  );

beforeEach(() => {
  stubMotionMedia({ reducedMotion: true });
  list.mockReset();
  list.mockImplementation(byPage() as never);
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([
    { id: 1, name: 'Música', slug: 'musica' },
  ]);
});
afterEach(() => {
  unstubMotionMedia();
});

describe('News — "Ver mais notícias"', () => {
  it('leva o foco ao primeiro card novo, a cada página', async () => {
    const user = userEvent.setup();
    renderNews();
    await card(1);
    more().focus();
    await user.keyboard('{Enter}');
    await cardFocused(3);

    // A última página tira o botão da tela: o foco não pode se perder.
    more().focus();
    await user.keyboard('{Enter}');
    await cardFocused(5);
    expect(
      screen.queryByRole('button', { name: 'Ver mais notícias' }),
    ).not.toBeInTheDocument();
  });

  it('enquanto carrega, o botão segura o foco e não pede a página de novo', async () => {
    const user = userEvent.setup();
    renderNews();
    await card(1);
    list.mockReturnValue(new Promise(() => {}));
    more().focus();
    await user.keyboard('{Enter}');
    const busy = await screen.findByRole('button', { name: 'Carregando…' });
    expect(busy).toHaveFocus();
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(pages()).toEqual(['1', '2']);
  });

  it('se a página não chega, o foco fica no botão e a próxima tentativa pede a mesma', async () => {
    const user = userEvent.setup();
    renderNews();
    await card(1);
    list.mockRejectedValueOnce(new Error('rede'));
    more().focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(more()).toHaveFocus());

    await user.keyboard('{Enter}');
    await cardFocused(3);
    expect(pages()).toEqual(['1', '2', '2']);
  });

  it('se a página não chega, avisa e mantém a lista; o aviso sai na nova tentativa', async () => {
    const user = userEvent.setup();
    renderNews();
    await card(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    list.mockRejectedValueOnce(new Error('Network Error'));
    more().focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar mais notícias. Tente de novo.',
    );
    expect(screen.queryByText(/network error/i)).not.toBeInTheDocument();
    expect(await card(1)).toBeInTheDocument();
    expect(more()).toHaveFocus();

    // Sai já no clique: se falhar de novo, o leitor de tela lê de novo.
    let fail!: (reason: Error) => void;
    list.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: 'Carregando…' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(async () => fail(new Error('Network Error')));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    await cardFocused(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(pages()).toEqual(['1', '2', '2', '2']);
  });

  it('o aviso é da lista que falhou: trocar o filtro o tira da tela', async () => {
    const user = userEvent.setup();
    renderNews();
    await card(1);
    list.mockRejectedValueOnce(new Error('rede'));
    await user.click(more());
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Música' }));
    await card(1);
    expect(more()).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('se a pessoa já foi para outro lugar, o foco não é puxado', async () => {
    const user = userEvent.setup();
    renderNews();
    await card(1);
    let arrive!: (value: never) => void;
    list.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
    await user.click(more());
    const field = screen.getByRole('searchbox', { name: 'Buscar notícias' });
    await user.click(field);
    await act(async () => arrive(page(2)));
    await card(3);
    expect(field).toHaveFocus();
  });

  it('trocar o filtro no meio do caminho descarta a página da lista antiga', async () => {
    const user = userEvent.setup();
    renderNews();
    await card(1);
    let arrive!: (value: never) => void;
    list.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
    await user.click(more());
    const musica = screen.getByRole('button', { name: 'Música' });
    await user.click(musica);
    await card(1);
    await act(async () => arrive(page(2)));
    expect(
      screen.queryByRole('link', { name: 'Título do artigo 3' }),
    ).not.toBeInTheDocument();
    expect(musica).toHaveFocus();

    await user.click(more());
    await card(3);
    expect(pages()).toEqual(['1', '2', '1', '2']);
  });
});

describe('News — "Limpar filtros"', () => {
  it('some com o aviso de lista vazia e leva o foco para "Todos"', async () => {
    const user = userEvent.setup();
    list.mockImplementation(((params?: Record<string, string>) =>
      params?.search
        ? Promise.resolve({ data: { results: [], count: 0 } })
        : byPage()(params)) as never);
    renderNews('/noticias?busca=nada');
    (await screen.findByRole('button', { name: 'Limpar filtros' })).focus();
    await user.keyboard('{Enter}');
    await card(1);
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveFocus();
  });
});
