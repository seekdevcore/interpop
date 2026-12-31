/**
 * /buscar: resultados em cascata na primeira vez que aparecem (Fatia 6b).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { loadGsap } from '@/motion/gsap';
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
import { SearchResults } from '../components/SearchResults';
import * as useSearchModule from '../hooks/useSearch';
import type { SearchResultPage } from '../types';

const resultado = (n: number) => ({
  id: `id-${n}`,
  title: `Resultado ${n}`,
  slug: `resultado-${n}`,
  excerpt: 'Texto curto.',
  published_at: '2026-05-01T00:00:00Z',
  author: { id: 'a', display_name: 'Ana', slug: 'ana' },
  category: { id: 1, name: 'Música', slug: 'musica' },
  cover_url: null,
  score: 0.1,
});

const pagina: SearchResultPage = {
  results: [1, 2, 3, 4].map(resultado),
  next_cursor: null,
  total_estimate: 4,
  query_terms_expanded: ['kpop'],
  took_ms: 30,
};

type UseSearchReturn = ReturnType<typeof useSearchModule.useSearch>;

let clock: Awaited<ReturnType<typeof gsapClock>>;
let io: ReturnType<typeof stubIntersectionObserver>;
let unstubRects: () => void;

beforeEach(async () => {
  vi.spyOn(useSearchModule, 'useSearch').mockReturnValue({
    isEnabled: true,
    deferredQ: 'kpop',
    data: { pages: [pagina], pageParams: [null] },
    hasNextPage: false,
  } as unknown as UseSearchReturn);
  holdIdle();
  io = stubIntersectionObserver();
  // Resultados de 300 em 300 px: três na tela, o quarto abaixo.
  unstubRects = stubRects((el) => {
    if (!el.classList.contains('search-results__item')) return null;
    return { top: Array.from(el.parentElement!.children).indexOf(el) * 300 };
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
  vi.restoreAllMocks();
});

describe('SearchResults — resultados em cascata (Fatia 6b)', () => {
  it('os da tela entram; o de baixo espera a vez', () => {
    stubMotionMedia();
    render(
      <MemoryRouter>
        <SearchResults />
      </MemoryRouter>,
    );
    const itens = screen.getAllByRole('listitem');
    itens.forEach((li) => expect(li.style.opacity).toBe('0'));
    expect(io.observed()).toEqual([itens[3]]);
  });

  it('com movimento reduzido, nada se esconde', () => {
    stubMotionMedia({ reducedMotion: true });
    render(
      <MemoryRouter>
        <SearchResults />
      </MemoryRouter>,
    );
    screen
      .getAllByRole('listitem')
      .forEach((li) => expect(li).not.toHaveAttribute('style'));
  });
});
