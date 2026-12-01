/**
 * /noticias: cards em cascata na primeira vez que aparecem (Fatia 6b).
 *
 * Os detalhes (GSAP fora da memória, foco, impressão) estão em
 * useCascade.test.tsx. Aqui: a grade usa o efeito, só na primeira lista.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import articleService from '@/services/articleService';
import { loadGsap } from '@/motion/gsap';
import { makeArticle } from '@/test/articles';
import {
  gsapClock,
  holdIdle,
  releaseIdle,
  stubIntersectionObserver,
  stubMotionMedia,
  stubRects,
  unstubIntersectionObserver,
  unstubMotionMedia,
} from '@/test/motion';
import { News } from '../News';

vi.mock('@/services/articleService', () => ({
  default: { list: vi.fn(), getCachedCategories: vi.fn() },
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

const ARTIGOS = [1, 2, 3, 4].map((n) => makeArticle(n));

let clock: Awaited<ReturnType<typeof gsapClock>>;
let io: ReturnType<typeof stubIntersectionObserver>;
let unstubRects: () => void;

beforeEach(async () => {
  vi.mocked(articleService.list).mockResolvedValue({
    data: { results: ARTIGOS, count: ARTIGOS.length },
  } as never);
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([
    { id: 1, name: 'Música', slug: 'musica' },
  ]);
  holdIdle();
  io = stubIntersectionObserver();
  // Cards da grade empilhados de 400 em 400 px: os dois primeiros na tela.
  unstubRects = stubRects((el) => {
    const grid = el.parentElement;
    if (!grid?.classList.contains('home-grid')) return null;
    return { top: Array.from(grid.children).indexOf(el) * 400 };
  });
  await loadGsap();
  clock = await gsapClock();
  clock.pause();
});
afterEach(() => {
  clock.reset();
  unstubRects();
  unstubIntersectionObserver();
  releaseIdle();
  unstubMotionMedia();
});

const cards = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.home-grid > *'));

describe('News — cards em cascata (Fatia 6b)', () => {
  it('na primeira lista, os cards da tela entram e os de baixo esperam a vez', async () => {
    stubMotionMedia();
    render(
      <MemoryRouter>
        <News />
      </MemoryRouter>,
    );
    await screen.findByText(ARTIGOS[0].title);
    const [a, b, c, d] = cards();
    [a, b, c, d].forEach((card) => expect(card.style.opacity).toBe('0'));
    expect(io.observed()).toEqual([c, d]);
  });

  it('trocar o filtro mostra a lista nova parada', async () => {
    stubMotionMedia();
    render(
      <MemoryRouter>
        <News />
      </MemoryRouter>,
    );
    await screen.findByText(ARTIGOS[0].title);
    fireEvent.click(await screen.findByRole('button', { name: 'Música' }));
    await screen.findByRole('status', { name: 'Carregando artigos' });
    await screen.findByText(ARTIGOS[0].title);
    cards().forEach((card) => expect(card).not.toHaveAttribute('style'));
  });

  it('com movimento reduzido, nenhum card se esconde', async () => {
    stubMotionMedia({ reducedMotion: true });
    render(
      <MemoryRouter>
        <News />
      </MemoryRouter>,
    );
    await screen.findByText(ARTIGOS[0].title);
    cards().forEach((card) => expect(card).not.toHaveAttribute('style'));
    expect(io.observed()).toHaveLength(0);
  });
});
