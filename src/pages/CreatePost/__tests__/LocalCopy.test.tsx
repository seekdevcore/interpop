/** A cópia local e o aviso ao sair do editor (P4). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createContext, use } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { useAuth } from '@/contexts/AuthContext';
import { AdminRoute } from '@/router/AdminRoute';
import articleService from '@/services/articleService';
import { fakeAuth, initialPermissions } from '@/test/auth';
import { readDraftCopy, writeDraftCopy } from '@/utils/draftCopy';
import { CreatePost } from '../index';
import {
  acceptSaves,
  BODY,
  button,
  enter,
  field,
  openArticle,
  openEditor,
  pickCover,
  resetEditor,
  TITLE,
  type,
} from './editor';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/articleService', () => ({
  default: {
    getCachedCategories: vi.fn(),
    get: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

const user = userEvent.setup();
const SAVED_AT = '2027-01-01T14:32:00';
const offer = () => screen.queryByRole('region', { name: 'Cópia não salva' });
const copyOf = (who: string, id: string | null) =>
  readDraftCopy<{ title: string }>(who, id)?.form.title;
const keep = (
  form: object,
  { id = null as string | null, who = 'ana', hadCover = false } = {},
) =>
  writeDraftCopy(who, id, {
    form,
    savedAt: SAVED_AT,
    hadCover,
    hadPhotos: false,
  });

beforeEach(resetEditor);

describe('Guardar a cópia', () => {
  it('guarda enquanto a pessoa escreve e diz que é só neste navegador', async () => {
    openEditor();
    type(TITLE, 'Em andamento');
    const status = await screen.findByText('Salvo neste navegador');
    expect(status.parentElement).toHaveTextContent(
      /^Salvo neste navegador às \d{2}:\d{2}$/,
    );
    expect(copyOf('ana', null)).toBe('Em andamento');

    // De volta ao que era: não há mais o que recuperar.
    type(TITLE, '');
    await waitFor(() => expect(copyOf('ana', null)).toBeUndefined());
    expect(screen.queryByText('Salvo neste navegador')).toBeNull();
  });

  it('guarda na hora ao esconder a página e quando a sessão expira', () => {
    openEditor();
    type(TITLE, 'Fechando');
    fireEvent(window, new Event('pagehide'));
    expect(copyOf('ana', null)).toBe('Fechando');

    type(TITLE, 'Expirando');
    fireEvent(window, new Event('auth:logout'));
    expect(copyOf('ana', null)).toBe('Expirando');
  });

  it('armazenamento cheio não quebra a tela nem diz "Salvo"', async () => {
    const full = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('cheio', 'QuotaExceededError');
      });
    openEditor();
    type(TITLE, 'Não cabe');
    expect(
      await screen.findByText(/não conseguiu guardar uma cópia/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Salvo/)).toBeNull();
    full.mockRestore();
  });

  it('some ao salvar, na matéria nova e na que já tem id', async () => {
    acceptSaves({ status: 'draft' });
    openEditor();
    type(TITLE, 'Um rascunho');
    await screen.findByText('Salvo neste navegador');
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');
    expect(localStorage).toHaveLength(0);

    type(TITLE, 'Um rascunho e mais');
    await screen.findByText('Salvo neste navegador');
    expect(copyOf('ana', '9')).toBe('Um rascunho e mais');
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');
    expect(localStorage).toHaveLength(0);
  });

  it('fica guardada quando a gravação falha', async () => {
    vi.mocked(articleService.create).mockRejectedValue({
      response: { status: 401 },
    });
    openEditor();
    type(TITLE, 'Sem sessão');
    await user.click(button('Salvar rascunho'));
    await screen.findByRole('alert');
    expect(copyOf('ana', null)).toBe('Sem sessão');
  });
});

describe('Recuperar a cópia', () => {
  it('oferece a cópia; recuperar traz o texto e o foco', async () => {
    keep({ title: 'Guardado', body: 'Texto guardado' });
    const { container } = openEditor();
    expect(offer()).toHaveTextContent('14:32');
    expect(field(TITLE)).toHaveValue('');
    // Sem escolher, não há o que salvar por cima.
    expect(screen.queryByRole('button', { name: 'Publicar' })).toBeNull();
    expect((await axe(container)).violations).toEqual([]);

    await user.click(button('Recuperar'));
    expect(offer()).toBeNull();
    expect(field(TITLE)).toHaveValue('Guardado');
    expect(field(BODY)).toHaveValue('Texto guardado');
    expect(field(TITLE)).toHaveFocus();
    expect(copyOf('ana', null)).toBe('Guardado');
  });

  it('descartar apaga a cópia e deixa a matéria como está no servidor', async () => {
    keep({ title: 'Guardado' }, { id: '7' });
    await openArticle();
    expect(offer()).toBeInTheDocument();
    await user.click(button('Descartar'));
    expect(offer()).toBeNull();
    expect(field(TITLE)).toHaveValue('Título');
    expect(field(TITLE)).toHaveFocus();
    expect(copyOf('ana', '7')).toBeUndefined();
  });

  it('avisa para escolher a capa de novo', async () => {
    keep({ title: 'Guardado' }, { hadCover: true });
    openEditor();
    await user.click(button('Recuperar'));
    expect(screen.getByText(/Escolha a capa de novo/)).toBeVisible();
    pickCover();
    expect(screen.queryByText(/Escolha a capa de novo/)).toBeNull();
  });

  it('cópia igual ao que está no servidor some sem perguntar', async () => {
    keep({ title: 'Título' }, { id: '7' });
    await openArticle();
    expect(offer()).toBeNull();
    await waitFor(() => expect(copyOf('ana', '7')).toBeUndefined());
  });

  it('o destaque da cópia não volta para quem não pode marcar', async () => {
    keep({ title: 'Título', is_featured: true }, { id: '7' });
    const { unmount } = await openArticle();
    expect(offer()).toBeNull();
    await waitFor(() => expect(copyOf('ana', '7')).toBeUndefined());
    unmount();

    keep({ title: 'Título', is_featured: true }, { id: '7' });
    enter('ana', [...initialPermissions('editor'), 'articles.review']);
    await openArticle();
    await user.click(button('Recuperar'));
    expect(
      screen.getByRole('checkbox', { name: 'Destacar na home' }),
    ).toBeChecked();
  });

  it('uma pessoa não vê a cópia de outra, nem a de outra matéria', async () => {
    keep({ title: 'Da Ana' }, { id: '7' });
    const { unmount } = openEditor();
    expect(offer()).toBeNull();
    unmount();

    enter('bia', ['articles.edit_others']);
    await openArticle();
    expect(offer()).toBeNull();
    expect(copyOf('ana', '7')).toBe('Da Ana');
  });
});

describe('Sair com alteração não salva', () => {
  const dialog = () =>
    screen.findByRole('dialog', { name: 'Sair sem salvar?' });
  const leave = () => user.click(screen.getByRole('link', { name: 'Painel' }));
  const closing = () => {
    const event = new Event('beforeunload', { cancelable: true });
    fireEvent(window, event);
    return event.defaultPrevented;
  };

  it('sem alteração sai direto, e fechar a aba não avisa', async () => {
    await openArticle();
    expect(closing()).toBe(false);
    await leave();
    expect(await screen.findByText('Outra página')).toBeInTheDocument();
  });

  it('com alteração pergunta; continuar deixa tudo como estava', async () => {
    await openArticle();
    type(TITLE, 'Mudei');
    expect(closing()).toBe(true);
    await leave();
    expect(await dialog()).toHaveTextContent(/guardad[oa] neste navegador/);
    await user.click(
      within(await dialog()).getByRole('button', {
        name: 'Continuar editando',
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field(TITLE)).toHaveValue('Mudei');
  });

  it('sair leva à outra página, e a cópia fica para depois', async () => {
    const { router } = await openArticle();
    type(TITLE, 'Mudei');
    act(() => void router.navigate(-1));
    await user.click(
      within(await dialog()).getByRole('button', { name: 'Sair sem salvar' }),
    );
    expect(await screen.findByText('Outra página')).toBeInTheDocument();
    expect(copyOf('ana', '7')).toBe('Mudei');
  });

  it('só a capa trocada também pergunta, sem prometer que ela fica', async () => {
    await openArticle();
    pickCover();
    await leave();
    expect(await dialog()).toHaveTextContent(/capa/);
    expect(await dialog()).not.toHaveTextContent(/guardad[oa] neste navegador/);
    expect(localStorage).toHaveLength(0);
  });

  it('depois de salvar não pergunta mais', async () => {
    acceptSaves();
    openEditor();
    type(TITLE, 'Rascunho');
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');
    await leave();
    expect(await screen.findByText('Outra página')).toBeInTheDocument();
  });

  it('sessão expirada sai sem perguntar, e a cópia fica', async () => {
    const ana = fakeAuth({ user: { id: 'ana', role: 'editor' } });
    const Session = createContext(ana);
    vi.mocked(useAuth).mockImplementation(() => use(Session));
    const router = createMemoryRouter(
      [
        {
          path: '/criar-publicacao',
          element: (
            <AdminRoute anyOf={['articles.create']}>
              <CreatePost />
            </AdminRoute>
          ),
        },
        { path: '*', element: <p>Outra página</p> },
      ],
      { initialEntries: ['/criar-publicacao'] },
    );
    const page = (auth: ReturnType<typeof useAuth>) => (
      <Session value={auth}>
        <RouterProvider router={router} />
      </Session>
    );
    const { rerender } = render(page(ana));
    type(TITLE, 'Não some');
    // O AuthContext ouve o mesmo evento e tira a pessoa da sessão.
    fireEvent(window, new Event('auth:logout'));
    rerender(page(fakeAuth({ user: null })));
    expect(await screen.findByText('Outra página')).toBeInTheDocument();
    expect(copyOf('ana', null)).toBe('Não some');
  });
});
