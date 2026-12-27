/**
 * Rascunho com o token de acesso vencido.
 *
 * O servidor responde 404 para o rascunho que a pessoa não pode ver. Com o
 * token vencido (30 min) ele trata a pessoa como visitante, então quem está
 * na sessão renova o token e tenta mais uma vez antes de ver "não encontrado".
 */
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import articleService from '@/services/articleService';
import { authService } from '@/services/authService';
import { makeArticle } from '@/test/articles';
import { Article } from '../Article';

const session = vi.hoisted(() => ({
  value: { currentUser: null as object | null, isLoading: false },
}));

vi.mock('@/services/articleService', () => ({
  default: { get: vi.fn(), recordView: vi.fn() },
}));
vi.mock('@/services/authService', () => ({ authService: { me: vi.fn() } }));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ ...session.value, can: () => false }),
}));
vi.mock('@/components/article/ArticleComments', () => ({
  ArticleComments: () => null,
}));

const DRAFT = makeArticle(1, { status: 'draft' });
const EDITOR = { id: 'autor-1', role: 'editor' };
const get = vi.mocked(articleService.get);
const me = vi.mocked(authService.me);
const notFound = () => Promise.reject({ response: { status: 404, data: {} } });
const found = () => Promise.resolve({ data: DRAFT }) as never;

const openArticle = () =>
  render(
    <MemoryRouter initialEntries={[`/noticia/${DRAFT.slug}`]}>
      <Routes>
        <Route path="/noticia/:slug" element={<Article />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  get.mockReset(); // clearAllMocks não esvazia a fila dos `Once`
  vi.mocked(articleService.recordView).mockResolvedValue({} as never);
  me.mockResolvedValue({ data: EDITOR } as never);
  session.value = { currentUser: EDITOR, isLoading: false };
});

describe('matéria não encontrada com sessão aberta', () => {
  it('renova a sessão e mostra o rascunho', async () => {
    get.mockImplementationOnce(notFound).mockImplementationOnce(found);
    openArticle();
    expect(
      await screen.findByRole('heading', { name: DRAFT.title }),
    ).toBeInTheDocument();
    expect(me).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('vale também enquanto a sessão ainda está sendo restaurada', async () => {
    session.value = { currentUser: null, isLoading: true };
    get.mockImplementationOnce(notFound).mockImplementationOnce(found);
    openArticle();
    expect(
      await screen.findByRole('heading', { name: DRAFT.title }),
    ).toBeInTheDocument();
  });

  it('tenta só mais uma vez', async () => {
    get.mockImplementation(notFound);
    openArticle();
    expect(
      await screen.findByText('Artigo não encontrado.'),
    ).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('sessão que já caiu: não busca de novo', async () => {
    get.mockImplementation(notFound);
    me.mockRejectedValue({ response: { status: 401 } });
    openArticle();
    expect(
      await screen.findByText('Artigo não encontrado.'),
    ).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe('sem sessão', () => {
  it('visitante vê "não encontrado" direto', async () => {
    session.value = { currentUser: null, isLoading: false };
    get.mockImplementation(notFound);
    openArticle();
    expect(
      await screen.findByText('Artigo não encontrado.'),
    ).toBeInTheDocument();
    expect(me).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);
  });
});

it('entrar ou sair com a matéria aberta não a carrega de novo', async () => {
  get.mockImplementation(found);
  const page = openArticle();
  await screen.findByRole('heading', { name: DRAFT.title });
  session.value = { currentUser: null, isLoading: false };
  page.rerender(
    <MemoryRouter initialEntries={[`/noticia/${DRAFT.slug}`]}>
      <Routes>
        <Route path="/noticia/:slug" element={<Article />} />
      </Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
});
