/**
 * A página do artigo com a barra de leitura nova (Fatia 6d).
 *
 * O motor está em ReadingProgress.test.tsx. Aqui: a barra aparece com o
 * artigo, é decorativa, e rolar a página não renderiza o artigo de novo
 * (antes, cada evento de rolagem passava por um setState da página toda).
 */
import { Profiler, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import articleService from '@/services/articleService';
import { makeArticle } from '@/test/articles';
import { holdIdle, releaseIdle } from '@/test/motion';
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

const A = makeArticle(1, { slug: 'primeiro', title: 'Soft power em K-dramas' });

let frames: FrameRequestCallback[];

function quadro() {
  const due = frames;
  frames = [];
  act(() => due.forEach((cb) => cb(performance.now())));
}

function rolar(y: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
  Object.defineProperty(document.documentElement, 'scrollTop', {
    configurable: true,
    value: y,
  });
  fireEvent.scroll(window);
}

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  // O afterEach apaga a propriedade, e o jsdom não a recria.
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  const root = document.documentElement;
  Object.defineProperty(root, 'scrollHeight', {
    configurable: true,
    value: 3000,
  });
  Object.defineProperty(root, 'clientHeight', {
    configurable: true,
    value: 1000,
  });
  vi.mocked(articleService.get).mockResolvedValue({ data: A } as never);
  vi.mocked(articleService.recordView).mockResolvedValue({} as never);
  holdIdle();
});

afterEach(() => {
  releaseIdle();
  vi.unstubAllGlobals();
  const root = document.documentElement;
  for (const prop of ['scrollHeight', 'clientHeight', 'scrollTop'])
    Reflect.deleteProperty(root, prop);
  Reflect.deleteProperty(window, 'scrollY');
});

describe('Article — barra de leitura (Fatia 6d)', () => {
  it('aparece com o artigo, decorativa, sem progressbar', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/noticia/primeiro']}>
        <Routes>
          <Route path="/noticia/:slug" element={<Article />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1, name: A.title });
    const barra = container.querySelector('.article-progress');
    expect(barra).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('rolar a página não renderiza o artigo de novo', async () => {
    const renders = vi.fn();
    render(
      <MemoryRouter initialEntries={['/noticia/primeiro']}>
        <Routes>
          <Route
            path="/noticia/:slug"
            element={
              <Profiler id="artigo" onRender={renders}>
                <Article />
              </Profiler>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1, name: A.title });
    const fill = document.querySelector<HTMLElement>('.article-progress__fill');
    // A barra só escuta a rolagem depois do efeito que a pinta em 0.
    await waitFor(() => expect(fill?.style.transform).toBe('scaleX(0)'));
    quadro();
    renders.mockClear();

    rolar(500);
    quadro();
    rolar(1000);
    quadro();
    rolar(2000);
    quadro();

    expect(renders).not.toHaveBeenCalled();
    expect(fill?.style.transform).toBe('scaleX(1)');
    expect(fill?.style.width).toBe('');
  });
});
