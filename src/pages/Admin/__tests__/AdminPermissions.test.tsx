/** Cada permissão do Painel, ligada e desligada, e o efeito dela na tela. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import moderationService from '@/services/moderationService';
import metricsService from '@/services/metricsService';
import articleService from '@/services/articleService';
import {
  permissionService,
  type PermissionCode,
} from '@/services/permissionService';
import { permissionTable } from '@/mocks/demo/permissions';
import {
  USERS,
  makeUser,
  mockAuth,
  mockAuthLosing,
  page,
  permissionsOf,
  refusal,
  renderAdmin,
  summary,
  type Role,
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
    ban: vi.fn(),
    unban: vi.fn(),
  },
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
vi.mock('@/services/permissionService', async (original) => ({
  ...(await original<typeof import('@/services/permissionService')>()),
  permissionService: { table: vi.fn(), change: vi.fn() },
}));

const PEOPLE = '/admin/usuarios';
const ROLES = '/admin/usuarios/permissoes';
const BANS = '/admin/usuarios/banimentos';
const POSTS = '/admin/publicacoes';
const METRICS = '/admin/metricas';

const LIA = makeUser('13', 'user', 'Lia Prado');
const BAN = {
  id: 'b1',
  user: LIA,
  banned_by: USERS[1],
  reason: 'Spam',
  trigger_message: '',
  created_at: '2026-12-20T12:00:00Z',
};
const request = (requestedBy = USERS[2]) => ({
  id: 'r1',
  target: LIA,
  requested_by: requestedBy,
  reason: 'Ofensas repetidas',
  trigger_message: '',
  status: 'pending',
  created_at: '2026-12-20T12:00:00Z',
});
const article = (id: string, authorId: string) => ({
  id,
  slug: `materia-${id}`,
  title: `Matéria ${id}`,
  excerpt: '',
  status: 'published',
  author: makeUser(authorId, 'editor', 'Caio Melo'),
  category: null,
  cover_image: null,
  published_at: '2026-12-20T12:00:00Z',
  created_at: '2026-12-20T12:00:00Z',
});

const address = () => screen.getByTestId('endereco').textContent;
const sidebar = () =>
  screen
    .getByRole('navigation', { name: 'Seções do Painel' })
    .querySelectorAll('a');
const button = (name: string | RegExp) =>
  screen.queryByRole('button', { name });

/** Entra com as permissões iniciais do cargo, mais ou menos algumas. */
const enter = (
  role: Role,
  change: { plus?: PermissionCode[]; minus?: PermissionCode[] },
) => mockAuth(role, permissionsOf(role, change));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(moderationService.listUsers).mockReturnValue(page(USERS));
  vi.mocked(moderationService.getUserSummary).mockReturnValue(
    summary({ total: 4, active: 4, staff: 2, banned: 1 }),
  );
  vi.mocked(moderationService.listBans).mockReturnValue(page([BAN]));
  vi.mocked(moderationService.listBanRequests).mockReturnValue(
    page([request()]),
  );
  vi.mocked(metricsService.get).mockRejectedValue(new Error('sem métricas'));
  vi.mocked(articleService.list).mockReturnValue(
    page([article('minha', '1'), article('alheia', '12')]),
  );
  vi.mocked(articleService.summary).mockResolvedValue({
    data: { total: 2, draft: 1, published: 1 },
  } as never);
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([]);
});

describe('Ver a lista de usuários (users.view)', () => {
  it('desligada: Usuários some e o Painel abre em Publicações', async () => {
    enter('editor', { minus: ['users.view'] });
    renderAdmin('/admin');
    await waitFor(() => expect(address()).toBe(POSTS));
    expect([...sidebar()].map((a) => a.textContent)).toEqual(['Publicações']);
    expect(moderationService.listUsers).not.toHaveBeenCalled();
    expect(moderationService.getUserSummary).not.toHaveBeenCalled();
  });

  it('desligada: Banimentos continua, sem os cartões, que são da mesma API', async () => {
    enter('admin', { minus: ['users.view'] });
    renderAdmin(BANS);
    expect(await screen.findByText('Spam')).toBeInTheDocument();
    expect(screen.queryByText('Total de usuários')).toBeNull();
    expect(moderationService.getUserSummary).not.toHaveBeenCalled();
    expect(
      screen.getAllByRole('tab').map((tab) => tab.textContent),
    ).not.toContain('Pessoas');
  });

  it('sem nenhuma seção, avisa em vez de redirecionar sem fim', async () => {
    mockAuth('editor', ['panel.access']);
    renderAdmin('/admin');
    expect(
      await screen.findByText('Nenhuma seção liberada para o seu cargo'),
    ).toBeInTheDocument();
    expect(address()).toBe('/admin');
    expect(sidebar()).toHaveLength(0);
  });
});

describe('Ver o e-mail (users.view_email)', () => {
  it.each<[Role, boolean]>([
    ['editor', true],
    ['admin', false],
  ])('%s com a permissão em %s', async (role, on) => {
    enter(
      role,
      on ? { plus: ['users.view_email'] } : { minus: ['users.view_email'] },
    );
    renderAdmin(PEOPLE);
    await screen.findByRole('table');
    const search = screen.getByRole('searchbox');
    const text = `${search.getAttribute('placeholder')} ${search.getAttribute('aria-label')}`;
    if (on) expect(text).toMatch(/e-mail/i);
    else expect(text).not.toMatch(/e-mail/i);
  });
});

describe('Banir e solicitar banimento', () => {
  it('bans.apply para o editor: "Banir" bane direto', async () => {
    const user = userEvent.setup();
    enter('editor', { plus: ['bans.apply'] });
    vi.mocked(moderationService.ban).mockResolvedValue({} as never);
    renderAdmin(PEOPLE);
    await user.click(
      (await screen.findAllByRole('button', { name: 'Banir' }))[0],
    );
    await user.type(screen.getByLabelText(/Motivo do banimento/), 'Spam');
    await user.click(button('Confirmar banimento')!);
    expect(moderationService.ban).toHaveBeenCalledOnce();
    expect(moderationService.createBanRequest).not.toHaveBeenCalled();
  });

  it('bans.apply desligada para o admin: sobra "Solicitar banimento"', async () => {
    enter('admin', { minus: ['bans.apply'] });
    renderAdmin(PEOPLE);
    expect(
      await screen.findAllByRole('button', { name: 'Solicitar banimento' }),
    ).toHaveLength(2);
    expect(button('Banir')).toBeNull();
    expect(screen.queryByText('Contas suspensas')).toBeNull();
  });

  it('sem as duas, a lista não tem ação', async () => {
    enter('editor', { minus: ['bans.request'] });
    renderAdmin(PEOPLE);
    const table = await screen.findByRole('table');
    expect(within(table).queryByRole('button')).toBeNull();
    expect(within(table).queryByText('Ações')).toBeNull();
  });

  it('dev e admin nunca aparecem como baníveis, nem para quem bane', async () => {
    mockAuth('dev');
    renderAdmin(PEOPLE);
    expect(
      await screen.findAllByRole('button', { name: 'Banir' }),
    ).toHaveLength(2);
  });
});

describe('Banimentos: quem tem só uma permissão vê só a parte dela', () => {
  it('só bans.apply: banidos, sem abas nem número de pedidos', async () => {
    enter('admin', { minus: ['bans.review'] });
    renderAdmin(`${BANS}?lista=pedidos`);
    expect(await screen.findByText('Spam')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Solicitações/ })).toBeNull();
    expect(moderationService.listBanRequests).not.toHaveBeenCalled();
    expect(sidebar()[0]).toHaveTextContent(/^Usuários$/);
  });

  it('só bans.review: pedidos, sem a lista de banidos', async () => {
    enter('editor', { plus: ['bans.review'] });
    renderAdmin(BANS);
    expect(await screen.findByText('Ofensas repetidas')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /banidos/ })).toBeNull();
    expect(screen.queryByText('Contas suspensas')).toBeNull();
    expect(moderationService.listBans).not.toHaveBeenCalled();
    expect(sidebar()[0]).toHaveTextContent('1');
  });

  it('quem só decide não aprova o próprio pedido, mas pode rejeitar', async () => {
    enter('editor', { plus: ['bans.review'] });
    vi.mocked(moderationService.listBanRequests).mockReturnValue(
      page([request(makeUser('1', 'editor', 'Ana Souza'))]),
    );
    renderAdmin(BANS);
    expect(
      await screen.findByRole('button', { name: 'Rejeitar' }),
    ).toBeInTheDocument();
    expect(button('Aprovar')).toBeNull();
  });
});

describe('Publicações', () => {
  it('sem articles.create, não há "Nova publicação"', async () => {
    enter('editor', { minus: ['articles.create'] });
    renderAdmin(POSTS);
    await screen.findByText('Matéria minha');
    expect(screen.queryByRole('link', { name: 'Nova publicação' })).toBeNull();
  });

  it('articles.manage_own desligada tira as ações da própria matéria', async () => {
    enter('editor', { minus: ['articles.manage_own'] });
    renderAdmin(POSTS);
    const row = (await screen.findByText('Matéria minha')).closest('tr')!;
    expect(within(row).queryByRole('button')).toBeNull();
  });
});

describe('Métricas e Papéis e permissões', () => {
  it('metrics.view para o editor abre Métricas', async () => {
    enter('editor', { plus: ['metrics.view'] });
    renderAdmin(METRICS);
    expect(address()).toBe(METRICS);
    expect(metricsService.get).toHaveBeenCalled();
    await screen.findByRole('alert');
  });

  it('metrics.view desligada para o admin fecha Métricas', async () => {
    enter('admin', { minus: ['metrics.view'] });
    renderAdmin(METRICS);
    await waitFor(() => expect(address()).toBe(PEOPLE));
    expect(metricsService.get).not.toHaveBeenCalled();
    expect([...sidebar()].map((a) => a.textContent)).not.toContain('Métricas');
  });

  it('permissions.manage desligada tira a aba do admin', async () => {
    enter('admin', { minus: ['permissions.manage'] });
    renderAdmin(PEOPLE);
    await screen.findByRole('table');
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Pessoas',
      'Banimentos',
    ]);
  });
});

describe('permissão perdida com o site aberto (403)', () => {
  const LOST = refusal('Você não tem permissão para executar essa ação.');

  /** Menu "…" da primeira matéria, Excluir e a confirmação. */
  async function deleteFirst(user: ReturnType<typeof userEvent.setup>) {
    await user.click(
      (await screen.findAllByRole('button', { name: /^Ações de/ }))[0],
    );
    await user.click(screen.getByRole('menuitem', { name: 'Excluir' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Excluir',
      }),
    );
  }

  it('banir recusado: fecha o aviso, mostra o motivo e busca a sessão', async () => {
    const user = userEvent.setup();
    const { refreshUser } = mockAuth('admin');
    vi.mocked(moderationService.ban).mockRejectedValue(LOST);
    renderAdmin(PEOPLE);
    await user.click(
      (await screen.findAllByRole('button', { name: 'Banir' }))[0],
    );
    await user.type(screen.getByLabelText(/Motivo do banimento/), 'Spam');
    await user.click(button('Confirmar banimento')!);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Você não tem permissão para executar essa ação.',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    expect(refreshUser).toHaveBeenCalledOnce();
  });

  it('desbanir recusado', async () => {
    const user = userEvent.setup();
    const { refreshUser } = mockAuth('admin');
    vi.mocked(moderationService.unban).mockRejectedValue(LOST);
    renderAdmin(BANS);
    await user.click(await screen.findByRole('button', { name: 'Desbanir' }));
    await user.click(button('Desbanir usuário')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    expect(refreshUser).toHaveBeenCalledOnce();
  });

  it('decidir um pedido recusado diz o motivo do servidor', async () => {
    const user = userEvent.setup();
    const { refreshUser } = mockAuth('admin');
    vi.mocked(moderationService.decideBanRequest).mockRejectedValue(LOST);
    renderAdmin(`${BANS}?lista=pedidos`);
    await user.click(await screen.findByRole('button', { name: 'Aprovar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    expect(refreshUser).toHaveBeenCalledOnce();
  });

  it('excluir matéria recusado', async () => {
    const user = userEvent.setup();
    const { refreshUser } = mockAuth('admin');
    vi.mocked(articleService.remove).mockRejectedValue(LOST);
    renderAdmin(POSTS);
    await deleteFirst(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    expect(refreshUser).toHaveBeenCalledOnce();
  });

  it.each([
    [
      PEOPLE,
      () => vi.mocked(moderationService.listUsers).mockRejectedValue(LOST),
    ],
    [METRICS, () => vi.mocked(metricsService.get).mockRejectedValue(LOST)],
    [POSTS, () => vi.mocked(articleService.list).mockRejectedValue(LOST)],
  ])('lista recusada em %s busca a sessão uma vez', async (path, refuse) => {
    const { refreshUser } = mockAuth('admin');
    refuse();
    renderAdmin(path);
    await waitFor(() => expect(refreshUser).toHaveBeenCalledOnce());
  });

  it('a matéria perde o menu, e o aviso continua com o foco', async () => {
    const user = userEvent.setup();
    mockAuthLosing(
      'admin',
      permissionsOf('admin', {
        minus: [
          'articles.delete_others',
          'articles.edit_others',
          'articles.manage_own',
        ],
      }),
    );
    vi.mocked(articleService.remove).mockRejectedValue(LOST);
    renderAdmin(POSTS);
    await deleteFirst(user);
    const notice = await screen.findByRole('alert');
    expect(button(/^Ações de/)).toBeNull();
    await waitFor(() => expect(notice).toHaveFocus());
  });

  it('a seção inteira fecha: o foco vai para o título da página', async () => {
    const user = userEvent.setup();
    mockAuthLosing(
      'admin',
      permissionsOf('admin', { minus: ['permissions.manage'] }),
    );
    vi.mocked(permissionService.table).mockResolvedValue({
      data: permissionTable({}, { role: 'admin', is_banned: false }),
    } as never);
    vi.mocked(permissionService.change).mockRejectedValue(LOST);
    renderAdmin(ROLES);
    await user.click(
      await screen.findByRole('button', { name: 'Comentar e curtir: Editor' }),
    );
    await waitFor(() => expect(address()).toBe(PEOPLE));
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('trocar de seção pelo menu não tira o foco do link', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin(PEOPLE);
    const link = within(
      screen.getByRole('navigation', { name: 'Seções do Painel' }),
    ).getByRole('link', { name: 'Publicações' });
    await user.click(link);
    await screen.findByText('Matéria minha');
    expect(link).toHaveFocus();
  });

  it('outro erro não busca a sessão', async () => {
    const { refreshUser } = mockAuth('admin');
    vi.mocked(moderationService.listUsers).mockRejectedValue(new Error('500'));
    renderAdmin(PEOPLE);
    await screen.findByText('Erro ao carregar usuários.');
    expect(refreshUser).not.toHaveBeenCalled();
  });
});

describe('foco depois de uma ação que deu certo', () => {
  const title = (name: RegExp) => screen.getByRole('heading', { name });

  it.each<[string, Role, string, string]>([
    ['banir', 'admin', 'Banir', 'Confirmar banimento'],
    ['solicitar', 'editor', 'Solicitar banimento', 'Enviar solicitação'],
  ])('%s: vai para o título da lista', async (_, role, action, confirm) => {
    const user = userEvent.setup();
    mockAuth(role);
    vi.mocked(moderationService.ban).mockResolvedValue({} as never);
    vi.mocked(moderationService.createBanRequest).mockResolvedValue(
      {} as never,
    );
    renderAdmin(PEOPLE);
    await user.click(
      (await screen.findAllByRole('button', { name: action }))[0],
    );
    await user.type(screen.getByLabelText(/Motivo do banimento/), 'Spam');
    await user.click(button(confirm)!);
    await waitFor(() => expect(title(/^Usuários ativos/)).toHaveFocus());
  });

  it('desbanir: vai para o título da lista', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    vi.mocked(moderationService.unban).mockResolvedValue({} as never);
    renderAdmin(BANS);
    await user.click(await screen.findByRole('button', { name: 'Desbanir' }));
    await user.click(button('Desbanir usuário')!);
    await waitFor(() => expect(title(/^Banimentos$/)).toHaveFocus());
  });

  it.each(['Aprovar', 'Rejeitar'])('%s um pedido', async (action) => {
    const user = userEvent.setup();
    mockAuth('admin');
    vi.mocked(moderationService.decideBanRequest).mockResolvedValue(
      {} as never,
    );
    renderAdmin(`${BANS}?lista=pedidos`);
    await user.click(await screen.findByRole('button', { name: action }));
    await waitFor(() => expect(title(/^Banimentos$/)).toHaveFocus());
  });

  it('cancelar o banimento devolve o foco a quem abriu', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin(PEOPLE);
    const [ban] = await screen.findAllByRole('button', { name: 'Banir' });
    await user.click(ban);
    await user.click(button('Cancelar')!);
    expect(ban).toHaveFocus();
  });
});
