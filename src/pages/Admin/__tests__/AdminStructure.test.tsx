/**
 * Estrutura do Painel (fatia 10a): um endereço por seção, barra lateral,
 * abas de Usuários, Papéis e permissões e gaveta do celular.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import moderationService from '@/services/moderationService';
import metricsService from '@/services/metricsService';
import articleService from '@/services/articleService';
import { RolesPermissions } from '../RolesPermissions';
import {
  USERS,
  makeUser,
  mockAuth,
  page,
  renderAdmin,
  summary,
} from './helpers';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/moderationService', () => ({
  default: {
    listUsers: vi.fn(),
    getUserSummary: vi.fn(),
    listBans: vi.fn(),
    listBanRequests: vi.fn(),
    decideBanRequest: vi.fn(),
    createBanRequest: vi.fn(),
  },
}));
vi.mock('@/services/metricsService', () => ({ default: { get: vi.fn() } }));
vi.mock('@/services/articleService', () => ({
  default: { list: vi.fn(), getCachedCategories: vi.fn() },
}));
vi.mock('@/pages/NotFound', () => ({
  NotFound: () => <h1>Página não encontrada</h1>,
}));

const REQUEST = {
  id: 'r1',
  target: makeUser('13', 'user', 'Lia Prado'),
  requested_by: makeUser('12', 'editor', 'Caio Melo'),
  reason: 'Ofensas repetidas',
  trigger_message: '',
  status: 'pending',
  created_at: '2026-12-20T12:00:00Z',
};

const PEOPLE = '/admin/usuarios';
const ROLES = '/admin/usuarios/permissoes';
const BANS = '/admin/usuarios/banimentos';
const POSTS = '/admin/publicacoes';
const METRICS = '/admin/metricas';

const address = () => screen.getByTestId('endereco').textContent;
const heading = (level: number, name: string) =>
  screen.getByRole('heading', { level, name });
const sidebar = () =>
  within(screen.getByRole('navigation', { name: 'Seções do Painel' }));
const crumbs = () =>
  within(screen.getByRole('navigation', { name: 'Trilha de navegação' }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(moderationService.listUsers).mockReturnValue(page(USERS));
  vi.mocked(moderationService.getUserSummary).mockReturnValue(
    summary({ total: 4, active: 4, staff: 2, banned: 0 }),
  );
  vi.mocked(moderationService.listBans).mockReturnValue(page([]));
  vi.mocked(moderationService.listBanRequests).mockReturnValue(page([]));
  vi.mocked(moderationService.decideBanRequest).mockResolvedValue({} as never);
  vi.mocked(metricsService.get).mockRejectedValue(new Error('sem métricas'));
  vi.mocked(articleService.list).mockReturnValue(page([]));
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([]);
});

describe('Painel — endereço por seção', () => {
  it.each([
    [PEOPLE, 'Usuários', 'Pessoas'],
    [ROLES, 'Usuários', 'Papéis e permissões'],
    [BANS, 'Usuários', 'Banimentos'],
    [POSTS, 'Publicações', null],
    [METRICS, 'Métricas', null],
  ])('admin abre %s direto', async (path, title, tab) => {
    mockAuth('admin');
    renderAdmin(path);

    expect(heading(1, title)).toBeInTheDocument();
    expect(address()).toBe(path);
    expect(sidebar().getByRole('link', { name: title })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const selected = screen.queryAllByRole('tab', { selected: true });
    if (tab) expect(selected[0]).toHaveAccessibleName(tab);
    else expect(selected).toHaveLength(0);
    // Só a seção aberta carrega a sua lista.
    await waitFor(() =>
      expect(moderationService.listBanRequests).toHaveBeenCalled(),
    );
    const calls = (called: boolean) => (called ? 1 : 0);
    expect(moderationService.listUsers).toHaveBeenCalledTimes(
      calls(path === PEOPLE),
    );
    expect(moderationService.listBans).toHaveBeenCalledTimes(
      calls(path === BANS),
    );
  });

  it('/admin leva para Usuários, sem prender o Voltar', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin('/', '/admin');

    await waitFor(() => expect(address()).toBe(PEOPLE));
    expect(heading(1, 'Usuários')).toBeInTheDocument();
    expect(moderationService.listUsers).toHaveBeenCalledOnce();

    await user.click(screen.getByText('Voltar do navegador'));
    expect(screen.getByText('Fora do Painel')).toBeInTheDocument();
  });

  it('Voltar percorre as seções visitadas', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin(PEOPLE);
    await screen.findByRole('table');

    await user.click(sidebar().getByRole('link', { name: 'Publicações' }));
    expect(address()).toBe(POSTS);
    await user.click(sidebar().getByRole('link', { name: 'Métricas' }));
    expect(address()).toBe(METRICS);

    await user.click(screen.getByText('Voltar do navegador'));
    expect(heading(1, 'Publicações')).toBeInTheDocument();
    await user.click(screen.getByText('Voltar do navegador'));
    expect(heading(1, 'Usuários')).toBeInTheDocument();
    expect(address()).toBe(PEOPLE);
  });

  it('barra no fim do endereço abre a mesma seção', async () => {
    mockAuth('admin');
    renderAdmin(`${BANS}/`);
    expect(
      await screen.findByRole('tab', { name: 'Banimentos', selected: true }),
    ).toBeInTheDocument();
  });

  it('endereço que não existe mostra a página 404', () => {
    mockAuth('admin');
    renderAdmin('/admin/configuracoes');
    expect(heading(1, 'Página não encontrada')).toBeInTheDocument();
  });

  it('Métricas carrega ao abrir o endereço e ao trocar o período', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin(METRICS);
    expect(metricsService.get).toHaveBeenCalledExactlyOnceWith('week');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Erro ao carregar métricas.',
    );

    await user.click(screen.getByRole('button', { name: 'Mês' }));
    expect(metricsService.get).toHaveBeenLastCalledWith('month');
    await screen.findByRole('alert');
  });

  it('Métricas guarda o período escolhido ao ir e voltar', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin(METRICS);
    await user.click(screen.getByRole('button', { name: 'Mês' }));
    await user.click(sidebar().getByRole('link', { name: 'Publicações' }));
    await user.click(sidebar().getByRole('link', { name: 'Métricas' }));
    expect(screen.getByRole('button', { name: 'Mês' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(metricsService.get).toHaveBeenLastCalledWith('month');
  });

  it('"Nova publicação" fica no cabeçalho de Publicações', async () => {
    const user = userEvent.setup();
    mockAuth('editor');
    renderAdmin(PEOPLE);
    await screen.findByRole('table');
    expect(screen.queryByText('Nova publicação')).not.toBeInTheDocument();

    await user.click(sidebar().getByRole('link', { name: 'Publicações' }));
    expect(
      screen.getByRole('link', { name: 'Nova publicação' }),
    ).toHaveAttribute('href', '/criar-publicacao');
  });
});

describe('Painel — o que o editor vê', () => {
  it('Usuários e Publicações na barra lateral, sem número', async () => {
    mockAuth('editor');
    vi.mocked(moderationService.listBanRequests).mockReturnValue(
      page([REQUEST], 7),
    );
    renderAdmin(PEOPLE);
    await screen.findByRole('table');

    const links = sidebar().getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Usuários',
      'Publicações',
    ]);
    expect(moderationService.listBans).not.toHaveBeenCalled();
    expect(moderationService.listBanRequests).not.toHaveBeenCalled();
  });

  it('só Pessoas em Usuários, sem barra de abas', async () => {
    mockAuth('editor');
    renderAdmin(PEOPLE);
    await screen.findByRole('table');
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
  });

  it.each([ROLES, BANS, METRICS])(
    'endereço direto %s volta para Usuários',
    async (path) => {
      mockAuth('editor');
      renderAdmin(path);
      await waitFor(() => expect(address()).toBe(PEOPLE));
      expect(await screen.findByRole('table')).toBeInTheDocument();
      expect(metricsService.get).not.toHaveBeenCalled();
    },
  );
});

describe('Painel — barra lateral e migalha', () => {
  it('admin vê três links, com "Painel" no selo', async () => {
    mockAuth('admin');
    renderAdmin(PEOPLE);
    await screen.findByRole('table');

    const links = sidebar().getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      PEOPLE,
      POSTS,
      METRICS,
    ]);
    expect(links[1]).not.toHaveAttribute('aria-current');
    const aside = screen.getByRole('complementary');
    expect(within(aside).getByText('Painel')).toBeInTheDocument();
  });

  it('o número é o total de pedidos da API, não o tamanho da página', async () => {
    mockAuth('admin');
    vi.mocked(moderationService.listBanRequests).mockReturnValue(
      page([REQUEST], 27),
    );
    renderAdmin(PEOPLE);

    expect(
      await sidebar().findByRole('link', {
        name: 'Usuários 27 pedidos de banimento pendentes',
      }),
    ).toBeInTheDocument();
    expect(moderationService.listBanRequests).toHaveBeenCalledWith({
      status: 'pending',
    });
  });

  it('sem pedido pendente não há número', async () => {
    mockAuth('dev');
    renderAdmin(PEOPLE);
    await screen.findByRole('table');
    expect(sidebar().getByRole('link', { name: 'Usuários' })).toHaveTextContent(
      /^Usuários$/,
    );
  });

  it('decidir um pedido atualiza o número', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    let pending = [REQUEST];
    vi.mocked(moderationService.listBanRequests).mockImplementation(() =>
      page(pending),
    );
    vi.mocked(moderationService.decideBanRequest).mockImplementation(() => {
      pending = [];
      return Promise.resolve({}) as never;
    });
    renderAdmin(BANS);
    await sidebar().findByRole('link', {
      name: 'Usuários 1 pedido de banimento pendente',
    });

    await user.click(
      screen.getByRole('tab', { name: /Solicitações de banimento/ }),
    );
    await user.click(await screen.findByRole('button', { name: 'Rejeitar' }));
    expect(
      await sidebar().findByRole('link', { name: 'Usuários' }),
    ).toBeInTheDocument();
  });

  it('migalha usa endereços reais e marca a página atual', async () => {
    mockAuth('admin');
    renderAdmin(BANS);
    await screen.findByText('Nenhum banimento registrado.');

    expect(crumbs().getByRole('link', { name: 'Painel' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(crumbs().getByRole('link', { name: 'Usuários' })).toHaveAttribute(
      'href',
      PEOPLE,
    );
    expect(crumbs().getByText('Banimentos')).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

describe('Painel — abas de Usuários', () => {
  const tab = (name: string) => screen.getByRole('tab', { name });

  it('cada aba controla o seu painel', async () => {
    mockAuth('admin');
    renderAdmin(PEOPLE);
    await screen.findByRole('table');

    const list = screen.getByRole('tablist', { name: 'Seções de usuários' });
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('href'))).toEqual([
      PEOPLE,
      ROLES,
      BANS,
    ]);
    tabs.forEach((t) => {
      const panel = document.getElementById(t.getAttribute('aria-controls')!);
      expect(panel).toHaveAttribute('role', 'tabpanel');
      expect(panel).toHaveAttribute('aria-labelledby', t.id);
    });
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(
      screen.getByRole('tabpanel', { name: 'Pessoas' }),
    ).toBeInTheDocument();
  });

  it('setas, Home e End trocam de aba e de endereço', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin(PEOPLE);
    await screen.findByRole('table');

    tab('Pessoas').focus();
    await user.keyboard('{ArrowRight}');
    expect(address()).toBe(ROLES);
    expect(tab('Papéis e permissões')).toHaveFocus();
    expect(tab('Papéis e permissões')).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{End}');
    expect(address()).toBe(BANS);
    await user.keyboard('{ArrowRight}');
    expect(address()).toBe(PEOPLE);
    await user.keyboard('{ArrowLeft}');
    expect(address()).toBe(BANS);
    await user.keyboard('{Home}');
    expect(address()).toBe(PEOPLE);
    expect(tab('Pessoas')).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('tabpanel', { name: 'Pessoas' })).toHaveFocus();
  });

  it('Voltar desfaz a troca de aba', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin(PEOPLE);
    await screen.findByRole('table');
    await user.click(tab('Banimentos'));
    expect(address()).toBe(BANS);
    await user.click(screen.getByText('Voltar do navegador'));
    expect(address()).toBe(PEOPLE);
    expect(tab('Pessoas')).toHaveAttribute('aria-selected', 'true');
  });

  it('as abas de dentro de Banimentos seguem o mesmo padrão', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    vi.mocked(moderationService.listBanRequests).mockReturnValue(
      page([REQUEST], 27),
    );
    renderAdmin(BANS);
    await screen.findByText('Nenhum banimento registrado.');

    const list = screen.getByRole('tablist', { name: 'Visão de banimentos' });
    const [banned, requests] = within(list).getAllByRole('tab');
    expect(requests).toHaveTextContent('Solicitações de banimento27');
    banned.focus();
    await user.keyboard('{ArrowRight}');
    expect(requests).toHaveFocus();
    expect(requests).toHaveAttribute('aria-selected', 'true');
    expect(address()).toBe(BANS);
    const panel = document.getElementById(
      requests.getAttribute('aria-controls')!,
    )!;
    expect(
      await within(panel).findByText('Ofensas repetidas'),
    ).toBeInTheDocument();
  });
});

describe('Painel — Papéis e permissões', () => {
  it('é só leitura', async () => {
    mockAuth('admin');
    renderAdmin(ROLES);
    const panel = screen.getByRole('tabpanel', { name: 'Papéis e permissões' });
    expect(within(panel).getByRole('table')).toBeInTheDocument();
    for (const role of ['button', 'checkbox', 'switch', 'textbox', 'link'])
      expect(within(panel).queryByRole(role)).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(moderationService.listBanRequests).toHaveBeenCalled(),
    );
  });

  // [Dev, Admin, Editor, Leitor], conferido nas permissões do backend.
  it.each([
    ['Comentar e curtir', [1, 1, 1, 1]],
    ['Excluir o próprio comentário', [1, 1, 1, 1]],
    ['Excluir comentário de outra pessoa', [1, 1, 0, 0]],
    ['Ver a lista de usuários', [1, 1, 1, 0]],
    ['Ver o e-mail dos usuários', [1, 1, 0, 0]],
    ['Solicitar banimento de leitor ou editor', [1, 1, 1, 0]],
    ['Aprovar ou rejeitar pedidos de banimento', [1, 1, 0, 0]],
    ['Banir e desbanir leitor ou editor', [1, 1, 0, 0]],
    ['Banir e desbanir admin', [1, 0, 0, 0]],
    ['Criar publicações e ver rascunhos', [1, 1, 1, 0]],
    ['Editar e excluir as próprias publicações', [1, 1, 1, 0]],
    ['Editar e excluir publicações de outras pessoas', [1, 1, 0, 0]],
    ['Entrar no Painel', [1, 1, 1, 0]],
    ['Ver métricas', [1, 1, 0, 0]],
  ])('%s', (rule, allowed) => {
    render(<RolesPermissions />);
    const row = screen.getByRole('rowheader', { name: rule }).closest('tr')!;
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(allowed.map((ok) => (ok ? 'Permitido' : 'Não permitido')));
  });

  it('não lista regra além das conferidas acima', () => {
    render(<RolesPermissions />);
    expect(screen.getAllByRole('columnheader')).toHaveLength(5);
    expect(document.querySelectorAll('tbody th[scope="row"]')).toHaveLength(14);
  });
});

describe('Painel — gaveta do celular', () => {
  async function openMenu(path = PEOPLE) {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin(path);
    await waitFor(() =>
      expect(moderationService.listBanRequests).toHaveBeenCalled(),
    );
    const button = screen.getByRole('button', { name: 'Abrir menu' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    const drawer = screen.getByRole('complementary');
    expect(button).toHaveAttribute('aria-controls', drawer.id);

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    return { user, button, drawer };
  }

  it('abrir leva o foco para dentro e tira o resto da página do caminho', async () => {
    const { drawer } = await openMenu();
    expect(
      within(drawer).getByRole('button', { name: 'Fechar menu' }),
    ).toHaveFocus();
    expect(document.querySelector('main')).toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('hidden');
    expect(
      within(drawer).getByRole('button', { name: 'Sair' }),
    ).toBeInTheDocument();
  });

  it('Esc fecha e devolve o foco ao botão', async () => {
    const { user, button } = await openMenu();
    await user.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
    expect(document.querySelector('main')).not.toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('');
  });

  it('"Fechar menu" e o clique fora também fecham', async () => {
    const { user, button, drawer } = await openMenu();
    await user.click(
      within(drawer).getByRole('button', { name: 'Fechar menu' }),
    );
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();

    await user.click(button);
    await user.click(document.querySelector('.admin__scrim')!);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelector('.admin__scrim')).not.toBeInTheDocument();
  });

  it('seguir um link fecha, inclusive o da seção atual', async () => {
    const { user, button } = await openMenu();
    await user.click(sidebar().getByRole('link', { name: 'Usuários' }));
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await user.click(button);
    await user.click(sidebar().getByRole('link', { name: 'Publicações' }));
    expect(address()).toBe(POSTS);
    const current = screen.getByRole('button', { name: 'Abrir menu' });
    expect(current).toHaveAttribute('aria-expanded', 'false');
    expect(current).toHaveFocus();
  });

  it('Voltar do navegador com a gaveta aberta fecha a gaveta', async () => {
    const { user, button } = await openMenu();
    await user.click(sidebar().getByRole('link', { name: 'Publicações' }));
    await user.click(button);
    await user.click(screen.getByText('Voltar do navegador'));
    expect(address()).toBe(PEOPLE);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});
