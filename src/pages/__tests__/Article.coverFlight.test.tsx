/**
 * A página do artigo recebe a capa que voa do card (Fatia 6c).
 *
 * Os detalhes (interrupção, movimento reduzido, volta) estão em
 * coverFlight.test.tsx. Aqui: a capa de verdade do artigo é o destino, e um
 * artigo sem capa (ou que falha) não deixa a cópia na tela.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import articleService, { type ApiArticle } from '@/services/articleService';
import { NewsCard } from '@/components/ui/NewsCard';
import { loadGsap } from '@/motion/gsap';
import { makeArticle } from '@/test/articles';
import {
  gsapClock,
  holdIdle,
  releaseIdle,
  stubMotionMedia,
  stubRects,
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

const COM_CAPA = makeArticle(1, { cover_image: '/media/capa-1.jpg' });
/** O card tinha capa, mas o artigo chega sem. */
const SEM_CAPA = makeArticle(2, { cover_image: '/media/capa-2.jpg' });

function abrirLista() {
  window.history.replaceState({}, '', '/noticias');
  return render(
    <BrowserRouter>
      <Routes>
        <Route
          path="/noticias"
          element={
            <>
              <NewsCard article={COM_CAPA} />
              <NewsCard article={SEM_CAPA} />
            </>
          }
        />
        <Route path="/noticia/:slug" element={<Article />} />
      </Routes>
    </BrowserRouter>,
  );
}

const copias = () => document.querySelectorAll('img.cover-flight');
const capa = () =>
  document.querySelector<HTMLImageElement>('.article-cover img');

let clock: Awaited<ReturnType<typeof gsapClock>>;
let unstubRects: () => void;

beforeEach(async () => {
  vi.mocked(articleService.get).mockImplementation(
    (slug: string) =>
      Promise.resolve({
        data:
          slug === COM_CAPA.slug
            ? COM_CAPA
            : ({ ...SEM_CAPA, cover_image: null } as ApiArticle),
      }) as never,
  );
  vi.mocked(articleService.recordView).mockResolvedValue({} as never);
  holdIdle();
  unstubRects = stubRects((el) => {
    if (el.classList.contains('news-card__image'))
      return { top: 120, left: 24, width: 400, height: 225 };
    if (el.parentElement?.classList.contains('article-cover'))
      return { top: 320, left: 100, width: 960, height: 540 };
    if (el.classList.contains('cover-flight'))
      return { top: 0, left: 0, width: 400, height: 225 };
    return null;
  });
  // A imagem do card já chegou (o jsdom não baixa imagens).
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(
    800,
  );
  await loadGsap();
  clock = await gsapClock();
});
afterEach(() => {
  clock.reset();
  unstubRects();
  vi.restoreAllMocks();
  releaseIdle();
  unstubMotionMedia();
  copias().forEach((c) => c.remove());
  window.history.replaceState({}, '', '/');
});

describe('Article — capa que voa do card (Fatia 6c)', () => {
  it('a capa do artigo é o destino: escondida durante o voo, visível no fim', async () => {
    stubMotionMedia();
    abrirLista();
    clock.pause();
    fireEvent.click(screen.getByRole('link', { name: COM_CAPA.title }));
    expect(copias()).toHaveLength(1);
    await waitFor(() => expect(capa()?.style.visibility).toBe('hidden'));
    expect(capa()).toHaveAttribute('alt', COM_CAPA.title);

    clock.fast(60);
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(capa()!.style.visibility).toBe('');
  });

  it('a legenda da capa some junto com ela durante o voo e volta no fim', async () => {
    stubMotionMedia();
    vi.mocked(articleService.get).mockResolvedValue({
      data: { ...COM_CAPA, cover_caption: 'Foto: Agência Interpop' },
    } as never);
    abrirLista();
    clock.pause();
    fireEvent.click(screen.getByRole('link', { name: COM_CAPA.title }));
    const legenda = await screen.findByText('Foto: Agência Interpop');
    await waitFor(() => expect(capa()?.style.visibility).toBe('hidden'));
    // Sem a imagem por baixo, a legenda (texto claro sobre véu escuro)
    // ficaria solta sobre o fundo da página.
    expect(legenda.style.visibility).toBe('hidden');

    clock.fast(60);
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(legenda.style.visibility).toBe('');
    expect(capa()!.style.visibility).toBe('');
  });

  it('artigo que chega sem capa: a cópia some', async () => {
    stubMotionMedia();
    abrirLista();
    clock.fast(60);
    fireEvent.click(screen.getByRole('link', { name: SEM_CAPA.title }));
    expect(copias()).toHaveLength(1);
    await screen.findByRole('heading', { level: 1, name: SEM_CAPA.title });
    await waitFor(() => expect(copias()).toHaveLength(0));
  });

  it('artigo que falha ao carregar: a cópia some', async () => {
    stubMotionMedia();
    vi.mocked(articleService.get).mockRejectedValue({
      response: { status: 404 },
    });
    abrirLista();
    clock.fast(60);
    fireEvent.click(screen.getByRole('link', { name: COM_CAPA.title }));
    expect(copias()).toHaveLength(1);
    await screen.findByText('Artigo não encontrado.');
    await waitFor(() => expect(copias()).toHaveLength(0));
  });

  it('com movimento reduzido, a capa aparece sem voo', async () => {
    stubMotionMedia({ reducedMotion: true });
    abrirLista();
    fireEvent.click(screen.getByRole('link', { name: COM_CAPA.title }));
    expect(copias()).toHaveLength(0);
    await waitFor(() => expect(capa()).not.toBeNull());
    expect(capa()!.style.visibility).toBe('');
  });
});
