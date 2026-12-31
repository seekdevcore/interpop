/**
 * Publicações do Painel (fatia 11a, P7 e item 9 da A1): cartões da coleção
 * inteira, página, busca e filtros no endereço, menu "…" por linha e exclusão
 * com confirmação, aviso e foco.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import articleService, { type ApiArticle } from '@/services/articleService';
import type { PermissionCode } from '@/services/permissionService';
import { makeArticle } from '@/test/articles';
import {
  mockAuth,
  permissionsOf,
  refusal,
  renderAdmin,
  serve,
  stubViewport,
  unstubViewport,
} from './helpers';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}

expect.extend({ toHaveNoViolations });

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/moderationService', () => ({
  default: { listBanRequests: vi.fn(() => new Promise(() => {})) },
}));
vi.mock('@/services/metricsService', () => ({ default: { get: vi.fn() } }));
vi.mock('@/services/articleService', () => ({
  default: {
    list: vi.fn(),
    summary: vi.fn(),
    getCachedCategories: vi.fn(),
    remove: vi.fn(),
  },
}));

const POSTS = '/admin/publicacoes';
/** A caixa de busca espera uma pausa na digitação. */
const AFTER_TYPING = { timeout: 3000 };

const api = vi.mocked(articleService);
const query = () => screen.getByTestId('consulta').textContent;
const title = (n: number) => `Título do artigo ${n}`;
const heading = () =>
  screen.getByRole('heading', { level: 2, name: /^Lista de publicações/ });
const menuButton = (n: number) =>
  screen.getByRole('button', { name: `Ações de "${title(n)}"` });
const footer = () =>
  within(screen.getByRole('navigation', { name: 'Paginação' }));
const next = () => footer().getByRole('button', { name: 'Próxima' });
const back = () => screen.getByText('Voltar do navegador');
const searchBox = () =>
  screen.getByRole('searchbox', { name: 'Buscar publicações' });
const card = (label: string) =>
  screen.getByText(label, { selector: 'dt' }).closest('dl');
/** A região que anuncia a exclusão. */
const announcement = () =>
  document.querySelector('[aria-live="polite"]')?.textContent;

const matches = (article: ApiArticle, params: Record<string, string>) =>
  (!params.status || article.status === params.status) &&
  (!params.category__slug ||
    article.category?.slug === params.category__slug) &&
  (!params.search ||
    article.title.toLowerCase().includes(params.search.toLowerCase()));

/** 45 matérias; as três primeiras são rascunhos, e a 5 é de Moda. */
let articles: ApiArticle[];

beforeEach(() => {
  vi.resetAllMocks();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  mockAuth('admin');
  articles = Array.from({ length: 45 }, (_, i) =>
    makeArticle(i + 1, {
      status: i < 3 ? 'draft' : 'published',
      ...(i === 4 && { category: { id: 2, name: 'Moda', slug: 'moda' } }),
    }),
  );
  api.list.mockImplementation((params) =>
    serve(articles, matches)(params as Record<string, string>),
  );
  api.summary.mockImplementation(
    () =>
      Promise.resolve({
        data: {
          total: articles.length,
          draft: articles.filter((a) => a.status === 'draft').length,
          published: articles.filter((a) => a.status === 'published').length,
        },
      }) as never,
  );
  api.getCachedCategories.mockResolvedValue([
    { id: 1, name: 'Música', slug: 'musica' },
    { id: 2, name: 'Moda', slug: 'moda' },
  ] as never);
  api.remove.mockImplementation((slug) => {
    articles = articles.filter((a) => a.slug !== slug);
    return Promise.resolve({}) as never;
  });
});

afterEach(unstubViewport);

describe('Cartões', () => {
  it('contam a coleção inteira, e o título da lista conta o filtro', async () => {
    renderAdmin(`${POSTS}?status=rascunhos`);
    await screen.findByText(title(1));

    expect(card('Total de publicações')).toHaveTextContent('45');
    expect(card('Publicadas')).toHaveTextContent('42');
    expect(card('Rascunhos')).toHaveTextContent('3');
    expect(heading()).toHaveTextContent(/^Lista de publicações3$/);
  });

  it('sem os números, a lista aparece mesmo assim', async () => {
    const { refreshUser } = mockAuth('admin');
    api.summary.mockRejectedValue(new Error('500'));
    renderAdmin(POSTS);
    await screen.findByText(title(1));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Erro ao carregar os números de publicações.',
    );
    expect(card('Total de publicações')).toHaveTextContent('—');
    expect(refreshUser).not.toHaveBeenCalled();
  });

  it('resumo recusado (403) busca a sessão uma vez', async () => {
    const { refreshUser } = mockAuth('admin');
    api.summary.mockRejectedValue(refusal('Você não tem permissão.'));
    renderAdmin(POSTS);
    await screen.findByText('Não foi possível carregar as publicações.');
    expect(refreshUser).toHaveBeenCalledOnce();
  });
});

describe('Página, busca e filtros no endereço', () => {
  it('a próxima página entra no endereço, e Voltar desfaz', async () => {
    const user = userEvent.setup();
    renderAdmin(POSTS);
    await screen.findByText(title(1));

    await user.click(next());
    expect(await screen.findByText(title(21))).toBeInTheDocument();
    expect(query()).toBe('?pagina=2');
    expect(screen.queryByText(title(1))).toBeNull();
    expect(screen.getByText('Mostrando 21–40 de 45')).toBeInTheDocument();
    expect(heading()).toHaveFocus();

    await user.click(back());
    expect(await screen.findByText(title(1))).toBeInTheDocument();
    expect(query()).toBe('');
  });

  it('abre no lugar que o endereço diz', async () => {
    renderAdmin(
      `${POSTS}?busca=artigo&categoria=musica&status=publicadas&pagina=2`,
    );
    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith({
        search: 'artigo',
        category__slug: 'musica',
        status: 'published',
        page: '2',
      }),
    );
    expect(searchBox()).toHaveValue('artigo');
    await waitFor(() =>
      expect(screen.getByLabelText('Categoria')).toHaveValue('musica'),
    );
    expect(screen.getByRole('button', { name: 'Publicados' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('status que não existe no endereço vale como "Todos"', async () => {
    renderAdmin(`${POSTS}?status=revisao`);
    await screen.findByText(title(1));
    expect(api.list).toHaveBeenCalledExactlyOnceWith({});
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('os filtros são três, sem "Aguardando revisão"', async () => {
    renderAdmin(POSTS);
    const group = within(
      await screen.findByRole('group', { name: 'Filtrar por status' }),
    );
    expect(group.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Todos',
      'Publicados',
      'Rascunhos',
    ]);
  });

  it('filtrar volta à primeira página', async () => {
    const user = userEvent.setup();
    renderAdmin(`${POSTS}?pagina=2`);
    await screen.findByText(title(21));

    await user.click(screen.getByRole('button', { name: 'Rascunhos' }));
    expect(query()).toBe('?status=rascunhos');
    expect(await screen.findByText(title(1))).toBeInTheDocument();
    expect(heading()).toHaveTextContent('3');

    await user.click(screen.getByRole('button', { name: 'Todos' }));
    expect(query()).toBe('');

    await user.selectOptions(screen.getByLabelText('Categoria'), 'Moda');
    expect(query()).toBe('?categoria=moda');
    await waitFor(() => expect(heading()).toHaveTextContent('1'));
    expect(screen.getByText(title(5))).toBeInTheDocument();
  });

  it('a busca entra no endereço como foi digitada', async () => {
    const user = userEvent.setup();
    renderAdmin(`${POSTS}?pagina=2`);
    await screen.findByText(title(21));
    await user.type(searchBox(), '@artigo 45');
    await waitFor(() => expect(query()).toBe('?busca=%40artigo+45'), {
      timeout: AFTER_TYPING.timeout,
    });
    // O Painel pede os números antes da lista.
    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith({ search: '@artigo 45' }),
    );
  });

  it('"Limpar filtros" limpa tudo e leva o foco ao título da lista', async () => {
    const user = userEvent.setup();
    renderAdmin(`${POSTS}?busca=nada&categoria=moda&status=rascunhos`);
    expect(
      await screen.findByText('Nenhuma publicação encontrada'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(query()).toBe('');
    expect(searchBox()).toHaveValue('');
    expect(await screen.findByText(title(1))).toBeInTheDocument();
    expect(heading()).toHaveFocus();
  });

  it.each<[string, PermissionCode[], string]>([
    ['com', [], 'Crie sua primeira publicação para começar.'],
    [
      'sem',
      ['articles.create'],
      'Quando houver uma publicação, ela aparece aqui.',
    ],
  ])('lista vazia %s articles.create', async (_, minus, text) => {
    mockAuth('admin', permissionsOf('admin', { minus }));
    articles = [];
    renderAdmin(POSTS);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).toBeNull();
  });
});

describe('Menu "…" da linha', () => {
  const items = () =>
    within(screen.getByRole('menu'))
      .getAllByRole('menuitem')
      .map((item) => item.textContent);

  it.each<[string, PermissionCode[], string[]]>([
    ['articles.edit_others', ['articles.edit_others'], ['Editar']],
    ['articles.delete_others', ['articles.delete_others'], ['Excluir']],
    [
      'as duas',
      ['articles.edit_others', 'articles.delete_others'],
      ['Editar', 'Excluir'],
    ],
  ])('%s: só o que a pessoa pode fazer', async (_, plus, expected) => {
    const user = userEvent.setup();
    mockAuth('editor', permissionsOf('editor', { plus }));
    renderAdmin(POSTS);
    await screen.findByText(title(1));
    await user.click(menuButton(1));
    expect(items()).toEqual(expected);
  });

  it('sem nenhuma das duas, não há menu', async () => {
    mockAuth('editor');
    renderAdmin(POSTS);
    const row = (await screen.findByText(title(1))).closest('tr')!;
    expect(within(row).queryByRole('button')).toBeNull();
  });

  it('abre com o foco no primeiro item e anda com as setas', async () => {
    const user = userEvent.setup();
    renderAdmin(POSTS);
    await screen.findByText(title(1));
    const trigger = menuButton(1);
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    trigger.focus();
    await user.keyboard('{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const edit = screen.getByRole('menuitem', { name: 'Editar' });
    const remove = screen.getByRole('menuitem', { name: 'Excluir' });
    expect(edit).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(remove).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(edit).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(remove).toHaveFocus();
    await user.keyboard('{Home}');
    expect(edit).toHaveFocus();
    await user.keyboard('{End}');
    expect(remove).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('a seta para baixo abre, e Tab fecha e segue adiante', async () => {
    const user = userEvent.setup();
    renderAdmin(POSTS);
    await screen.findByText(title(1));
    menuButton(1).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.tab();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('link', { name: title(2) })).toHaveFocus();
  });

  it('clicar fora fecha; abrir outro fecha o primeiro', async () => {
    const user = userEvent.setup();
    renderAdmin(POSTS);
    await screen.findByText(title(1));
    await user.click(menuButton(1));
    await user.click(menuButton(2));
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(menuButton(2)).toHaveAttribute('aria-expanded', 'true');
    await user.click(menuButton(2));
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(menuButton(1));
    await user.click(heading());
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it.each(['{Enter}', ' '])(
    'Editar abre o editor com a tecla "%s"',
    async (key) => {
      const user = userEvent.setup();
      renderAdmin(POSTS);
      await screen.findByText(title(4));
      menuButton(4).focus();
      await user.keyboard('{Enter}');
      expect(screen.getByRole('menuitem', { name: 'Editar' })).toHaveAttribute(
        'href',
        '/editar-publicacao/artigo-4',
      );
      await user.keyboard(key);
      expect(screen.getByTestId('endereco')).toHaveTextContent(
        '/editar-publicacao/artigo-4',
      );
    },
  );

  it('axe não acha problema com o menu aberto', async () => {
    const user = userEvent.setup();
    const { container } = renderAdmin(POSTS);
    await screen.findByText(title(1));
    await user.click(menuButton(1));
    expect(await axe(container.querySelector('main')!)).toHaveNoViolations();
  });
});

describe('Excluir', () => {
  /** Abre o menu da matéria e escolhe Excluir. */
  async function askToDelete(
    user: ReturnType<typeof userEvent.setup>,
    n: number,
  ) {
    await screen.findByText(title(n));
    await user.click(menuButton(n));
    await user.click(screen.getByRole('menuitem', { name: 'Excluir' }));
    const dialog = within(
      screen.getByRole('dialog', { name: 'Excluir publicação' }),
    );
    const cancel = dialog.getByRole('button', { name: 'Cancelar' });
    await waitFor(() => expect(cancel).toHaveFocus());
    return {
      dialog,
      cancel,
      confirm: dialog.getByRole('button', { name: 'Excluir' }),
    };
  }

  it('pergunta antes, com o foco em "Cancelar"', async () => {
    const user = userEvent.setup();
    renderAdmin(POSTS);
    const { dialog } = await askToDelete(user, 4);
    expect(
      dialog.getByText(`Excluir "${title(4)}"? Isso não pode ser desfeito.`),
    ).toBeInTheDocument();

    // Mais um Enter não apaga: fecha e volta para o menu da linha.
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(menuButton(4)).toHaveFocus();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it('avisa, atualiza os números e leva o foco ao menu da linha seguinte', async () => {
    const user = userEvent.setup();
    renderAdmin(POSTS);
    const { confirm } = await askToDelete(user, 4);
    expect(announcement()).toBe('');
    await user.click(confirm);

    await waitFor(() => expect(screen.queryByText(title(4))).toBeNull());
    expect(api.remove).toHaveBeenCalledExactlyOnceWith('artigo-4');
    expect(announcement()).toBe('Publicação excluída');
    await waitFor(() => expect(menuButton(5)).toHaveFocus());
    expect(heading()).toHaveTextContent('44');
    expect(card('Total de publicações')).toHaveTextContent('44');
    expect(card('Publicadas')).toHaveTextContent('41');

    // O aviso some ao abrir a próxima, para ser lido de novo.
    await askToDelete(user, 5);
    expect(announcement()).toBe('');
  });

  it('era a última da lista: o foco vai para o título', async () => {
    const user = userEvent.setup();
    renderAdmin(`${POSTS}?pagina=3`);
    const { confirm } = await askToDelete(user, 45);
    await user.click(confirm);
    await waitFor(() => expect(screen.queryByText(title(45))).toBeNull());
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(query()).toBe('?pagina=3');
  });

  it('era a única da página: volta uma página, com o foco no título', async () => {
    const user = userEvent.setup();
    articles = articles.slice(0, 41);
    renderAdmin(`${POSTS}?pagina=3`);
    const { confirm } = await askToDelete(user, 41);
    await user.click(confirm);
    expect(await screen.findByText(title(40))).toBeInTheDocument();
    expect(query()).toBe('?pagina=2');
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it('a linha seguinte sem menu: o foco vai para o título', async () => {
    const user = userEvent.setup();
    mockAuth('editor');
    articles[3] = makeArticle(4, {
      author: { ...articles[3].author, id: '1' },
    });
    renderAdmin(POSTS);
    const { confirm } = await askToDelete(user, 4);
    await user.click(confirm);
    await waitFor(() => expect(screen.queryByText(title(4))).toBeNull());
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it('não tira o foco de quem já foi para outro lugar', async () => {
    const user = userEvent.setup();
    renderAdmin(POSTS);
    const { confirm } = await askToDelete(user, 4);
    let answer!: () => void;
    const list = api.list.getMockImplementation()!;
    api.list.mockImplementationOnce(
      (params) =>
        new Promise<void>((done) => {
          answer = done;
        }).then(() => list(params)) as never,
    );
    await user.click(confirm);
    await waitFor(() => expect(answer).toBeDefined());
    await user.click(searchBox());
    await act(async () => answer());
    await waitFor(() => expect(screen.queryByText(title(4))).toBeNull());
    expect(searchBox()).toHaveFocus();
  });

  it('esmaece a linha por 0,25 s antes de tirar da lista', async () => {
    const user = userEvent.setup();
    const media = vi.fn((text: string) => ({
      matches: false,
      media: text,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal('matchMedia', media);
    try {
      renderAdmin(POSTS);
      const { confirm } = await askToDelete(user, 4);
      const calls = api.list.mock.calls.length;
      await user.click(confirm);
      const row = screen.getByText(title(4)).closest('tr');
      await waitFor(() => expect(row).toHaveClass('admin-posts__row--leaving'));
      expect(api.list).toHaveBeenCalledTimes(calls);
      await waitFor(() => expect(row).not.toBeInTheDocument());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('enquanto exclui, não aceita outro clique nem fecha', async () => {
    const user = userEvent.setup();
    api.remove.mockReturnValue(new Promise(() => {}) as never);
    renderAdmin(POSTS);
    const { dialog, confirm, cancel } = await askToDelete(user, 4);
    await user.click(confirm);
    expect(confirm).toHaveTextContent('Excluindo…');
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    expect(confirm).toHaveFocus();
    await user.click(confirm);
    await user.click(cancel);
    await user.keyboard('{Escape}');
    expect(api.remove).toHaveBeenCalledOnce();
    expect(dialog.getByText(/Isso não pode ser desfeito/)).toBeInTheDocument();
  });

  it('outro erro aparece no aviso, que continua aberto', async () => {
    const user = userEvent.setup();
    const { refreshUser } = mockAuth('admin');
    api.remove.mockRejectedValueOnce({ request: {} }); // Sem resposta.
    renderAdmin(POSTS);
    const { dialog, confirm } = await askToDelete(user, 4);
    await user.click(confirm);
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'Não foi possível alcançar o servidor.',
    );
    expect(confirm).toHaveFocus();
    expect(announcement()).toBe('');
    expect(refreshUser).not.toHaveBeenCalled();

    // Tentar de novo funciona.
    await user.click(confirm);
    await waitFor(() => expect(screen.queryByText(title(4))).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('girar a tela não fecha a pergunta', async () => {
    const user = userEvent.setup();
    const viewport = stubViewport(390);
    renderAdmin(POSTS);
    const { confirm } = await askToDelete(user, 4);
    viewport.resize(769);
    expect(screen.getByRole('table')).toBeInTheDocument();
    await user.click(confirm);
    await waitFor(() => expect(api.remove).toHaveBeenCalledOnce());
  });
});

describe('Tabela', () => {
  it('a coluna das ações tem nome, e a linha mantém a capa', async () => {
    articles[0] = makeArticle(1, { cover_image: '/media/capa.webp' });
    renderAdmin(POSTS);
    await screen.findByText(title(1));
    expect(
      screen.getAllByRole('columnheader').map((th) => th.textContent),
    ).toEqual(['Publicação', 'Autor', 'Categoria', 'Status', 'Data', 'Ações']);
    const row = screen.getByText(title(1)).closest('tr')!;
    expect(row.querySelector('img.admin-posts__thumb')).toHaveAttribute(
      'src',
      '/media/capa.webp',
    );
  });
});
