/**
 * Título do artigo subindo linha a linha (Fatia 6b).
 *
 * Só quando o SplitText já está na memória ao montar a página (navegação
 * dentro do site). A carga fria fica parada: ver useLineReveal.test.tsx.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import articleService from '@/services/articleService';
import { loadSplitText } from '@/motion/splitText';
import { makeArticle } from '@/test/articles';
import {
  gsapClock,
  holdIdle,
  releaseIdle,
  stubMotionMedia,
  unstubMotionMedia,
} from '@/test/motion';
import { Article } from '../Article';

vi.mock('@/services/articleService', () => ({
  default: { get: vi.fn(), recordView: vi.fn() },
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: null, can: () => false }),
}));
vi.mock('@/components/article/ArticleComments', () => ({
  ArticleComments: () => null,
}));

const A = makeArticle(1, {
  slug: 'primeiro',
  title: 'O K-pop como política externa da Coreia do Sul',
});
const B = makeArticle(2, {
  slug: 'segundo',
  title: 'Hollywood e o Pentágono',
});

function abrir(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/noticia/${slug}`]}>
      <Link to="/noticia/segundo">Ir para o segundo</Link>
      <Routes>
        <Route path="/noticia/:slug" element={<Article />} />
      </Routes>
    </MemoryRouter>,
  );
}

let clock: Awaited<ReturnType<typeof gsapClock>>;

beforeEach(async () => {
  vi.mocked(articleService.get).mockImplementation(
    (slug: string) =>
      Promise.resolve({ data: slug === 'segundo' ? B : A }) as never,
  );
  vi.mocked(articleService.recordView).mockResolvedValue({} as never);
  holdIdle();
  await loadSplitText();
  clock = await gsapClock();
});
afterEach(() => {
  clock.reset();
  releaseIdle();
  unstubMotionMedia();
});

describe('Article — título em linhas (Fatia 6b)', () => {
  it('sobe em linhas, e o leitor de tela ouve o título inteiro', async () => {
    stubMotionMedia();
    clock.pause();
    abrir('primeiro');
    const h1 = await screen.findByRole('heading', { level: 1, name: A.title });
    expect(h1).toHaveClass('article-title');
    expect(h1).toHaveAttribute('aria-label', A.title);
    expect(h1.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(
      0,
    );
  });

  it('no fim, o título volta a ser texto simples', async () => {
    stubMotionMedia();
    clock.fast(60);
    abrir('primeiro');
    const h1 = await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(h1.innerHTML).toBe(A.title));
    expect(h1).not.toHaveAttribute('aria-label');
  });

  it('indo para outro artigo, o título novo sobe', async () => {
    stubMotionMedia();
    clock.fast(60);
    abrir('primeiro');
    const h1 = await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(h1.innerHTML).toBe(A.title));

    clock.pause();
    fireEvent.click(screen.getByRole('link', { name: 'Ir para o segundo' }));
    const h1b = await screen.findByRole('heading', {
      level: 1,
      name: B.title,
    });
    expect(h1b).toHaveAttribute('aria-label', B.title);
  });

  it('com movimento reduzido, o título não se divide', async () => {
    stubMotionMedia({ reducedMotion: true });
    abrir('primeiro');
    const h1 = await screen.findByRole('heading', { level: 1, name: A.title });
    expect(h1.innerHTML).toBe(A.title);
    expect(h1).not.toHaveAttribute('aria-label');
  });
});
