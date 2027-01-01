/**
 * O que os testes do editor repetem. Cada arquivo simula `useAuth` e
 * `articleService` por conta própria: o `vi.mock` só vale no arquivo dele.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import { vi } from 'vitest';
import { useAuth } from '@/contexts/AuthContext';
import articleService from '@/services/articleService';
import type { PermissionCode } from '@/services/permissionService';
import { fakeAuth } from '@/test/auth';
import { CreatePost } from '../index';

export const MUSIC = { id: 1, name: 'Música', slug: 'musica' };
export const TITLE = 'Título da publicação *';
export const BODY = 'Corpo do artigo *';

export function enter(id = 'ana', permissions?: PermissionCode[]) {
  vi.mocked(useAuth).mockReturnValue(
    fakeAuth({
      user: { id, full_name: 'Ana Souza', role: 'editor' },
      permissions,
    }),
  );
}

/** Como a API de matérias responde quando ninguém diz outra coisa. */
export function resetEditor() {
  vi.clearAllMocks();
  localStorage.clear();
  // O jsdom não tem as duas.
  URL.createObjectURL = vi.fn((file) => `blob:${(file as File).name}`);
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('scrollTo', vi.fn());
  narrowScreen(false);
  enter();
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([MUSIC]);
  vi.mocked(articleService.list).mockResolvedValue({
    data: { results: [], count: 0 },
  } as never);
}

export function narrowScreen(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

export const article = (fields = {}) => ({
  id: '7',
  slug: 'um-artigo',
  status: 'published',
  title: 'Título',
  excerpt: 'Resumo',
  body: 'Corpo',
  author: { id: 'ana' },
  category: MUSIC,
  cover_caption: 'Legenda',
  is_featured: false,
  cover_image: 'https://example.com/capa.jpg',
  version: 1,
  ...fields,
});

export const serveArticle = (fields = {}) =>
  vi
    .mocked(articleService.get)
    .mockResolvedValue({ data: article(fields) } as never);

/** A gravação devolve o que recebeu e a versão seguinte, como o servidor. */
export function acceptSaves(fields = {}) {
  vi.mocked(articleService.create).mockImplementation((async (
    sent: object,
  ) => ({
    data: {
      id: '9',
      slug: 'materia-nova',
      status: 'draft',
      ...sent,
      version: 1,
      ...fields,
    },
  })) as never);
  vi.mocked(articleService.update).mockImplementation((async (
    slug: string,
    sent: { version?: number },
  ) => ({
    data: {
      ...article(),
      slug,
      ...sent,
      version: (sent.version ?? 1) + 1,
      ...fields,
    },
  })) as never);
}

export const refusal = (data: object) => ({ response: { status: 400, data } });

/** As duas rotas, como no AppRouter, com outra página para onde sair. */
export function openEditor(path = '/criar-publicacao') {
  const router = createMemoryRouter(
    [
      { path: '/criar-publicacao', element: <CreatePost /> },
      { path: '/editar-publicacao/:slug', element: <CreatePost /> },
      { path: '/login', element: <p>Login</p> },
      { path: '*', element: <Link to="/criar-publicacao">Outra página</Link> },
    ],
    { initialEntries: ['/antes', path], initialIndex: 1 },
  );
  return { router, ...render(<RouterProvider router={router} />) };
}

export async function openArticle(fields = {}) {
  serveArticle(fields);
  const opened = openEditor('/editar-publicacao/um-artigo');
  await screen.findByDisplayValue(
    (fields as { title?: string }).title ?? 'Título',
  );
  return opened;
}

export const button = (name: string | RegExp) =>
  screen.getByRole('button', { name });
export const field = (label: string) =>
  screen.getByLabelText<HTMLTextAreaElement>(label);
export const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });

/** Escreve no corpo com o cursor no `|` do texto. */
export function typeBody(marked: string) {
  const caret = marked.indexOf('|');
  type(BODY, marked.replace('|', ''));
  field(BODY).focus();
  field(BODY).setSelectionRange(caret, caret);
  fireEvent.keyUp(field(BODY));
}

/** Arquivo de mentira, com o tamanho que o teste disser. */
export const file = (name: string, fileType = 'image/jpeg', bytes = 1) => {
  const made = new File(['x'], name, { type: fileType });
  Object.defineProperty(made, 'size', { value: bytes });
  return made;
};

export const pickCover = (chosen = file('capa.png', 'image/png')) =>
  fireEvent.change(field('Selecionar imagem de capa do dispositivo'), {
    target: { files: [chosen] },
  });

export async function fillForm(title = 'Matéria nova') {
  await screen.findByRole('option', { name: 'Música' });
  type(TITLE, title);
  type('Resumo *', 'Outro resumo');
  type(BODY, 'Outro corpo');
  type('Categoria *', '1');
  type('Legenda e crédito da capa *', 'Outra legenda');
  pickCover();
}
