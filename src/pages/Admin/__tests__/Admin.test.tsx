/**
 * Ícones e rodapé da sidebar do painel administrativo.
 *
 * Regressões cobertas:
 *   - "← Voltar ao site": a seta fazia parte do nome acessível.
 *   - Rodapé escrevia "Administrador" para qualquer pessoa, mas dev e editor
 *     também entram no painel. O cargo agora vem de currentUser.role.
 *   - Selos de cargo, cards de KPI e aviso do modal de banir usavam emoji.
 *     Agora são SVG do lucide-react com aria-hidden.
 *   - U22: o modal de banir perdia o foco a cada tecla do motivo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { ApiUser } from '@/services/authService';
import { useAuth } from '@/contexts/AuthContext';
import moderationService from '@/services/moderationService';
import { Admin } from '../index';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/moderationService', () => ({
  default: {
    listUsers: vi.fn(),
    listBans: vi.fn(),
    listBanRequests: vi.fn(),
    ban: vi.fn(),
    createBanRequest: vi.fn(),
  },
}));
vi.mock('@/services/metricsService', () => ({ default: { get: vi.fn() } }));

const GLYPH = /\p{Extended_Pictographic}|[←↪✕]/u;

type Role = ApiUser['role'];

function makeUser(id: string, role: Role, fullName: string): ApiUser {
  const [first, last] = fullName.split(' ');
  return {
    id,
    username: first.toLowerCase(),
    full_name: fullName,
    first_name: first,
    last_name: last,
    email: `${first.toLowerCase()}@example.com`,
    role,
    bio: '',
    avatar: null,
    avatar_initial: first[0],
    date_joined: '2026-01-01T00:00:00Z',
    is_banned: false,
  };
}

const USERS = [
  makeUser('10', 'dev', 'Diego Lima'),
  makeUser('11', 'admin', 'Bruna Reis'),
  makeUser('12', 'editor', 'Caio Melo'),
  makeUser('13', 'user', 'Lia Prado'),
];

function mockAuth(role: Role) {
  const isDev = role === 'dev';
  const isAdmin = isDev || role === 'admin';
  vi.mocked(useAuth).mockReturnValue({
    currentUser: makeUser('1', role, 'Ana Souza'),
    isDev,
    isAdmin,
    canPublish: isAdmin || role === 'editor',
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    refreshUser: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>);
}

function renderAdmin() {
  return render(
    <MemoryRouter>
      <Admin />
    </MemoryRouter>,
  );
}

function expectDecorativeSvg(el: Element | null, what: string) {
  const svg = el?.querySelector('svg');
  expect(svg, `${what} sem ícone SVG`).not.toBeNull();
  expect(svg).toHaveAttribute('aria-hidden', 'true');
}

beforeEach(() => {
  vi.clearAllMocks();
  const page = <T,>(results: T[]) =>
    Promise.resolve({ data: { results } }) as never;
  vi.mocked(moderationService.listUsers).mockReturnValue(page(USERS));
  vi.mocked(moderationService.listBans).mockReturnValue(page([]));
  vi.mocked(moderationService.listBanRequests).mockReturnValue(page([]));
  vi.mocked(moderationService.ban).mockResolvedValue({} as never);
  vi.mocked(moderationService.createBanRequest).mockResolvedValue({} as never);
});

describe('Admin — rodapé da sidebar', () => {
  it('"Voltar ao site" e "Sair" têm nome limpo e ícone SVG', async () => {
    mockAuth('admin');
    renderAdmin();
    await screen.findByRole('table');

    const aside = screen.getByRole('complementary');
    const back = within(aside).getByRole('link', { name: 'Voltar ao site' });
    expect(back.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(back, 'Voltar ao site');

    const logout = within(aside).getByRole('button', { name: 'Sair' });
    expectDecorativeSvg(logout, 'Sair');
  });

  // Fatia 5: era um <button> que só chamava navigate('/'). Como link, abre
  // em nova aba e o leitor de tela anuncia "link". Sair continua botão,
  // porque é uma ação.
  it('"Voltar ao site" é o link de seta para o fundo escuro, apontando para /', async () => {
    mockAuth('admin');
    renderAdmin();
    await screen.findByRole('table');

    const aside = screen.getByRole('complementary');
    const back = within(aside).getByRole('link', { name: 'Voltar ao site' });
    expect(back).toHaveAttribute('href', '/');
    expect(back).toHaveClass(
      'arrow-link',
      'arrow-link--back',
      'arrow-link--on-dark',
    );
  });

  it.each([
    ['dev', 'Dev'],
    ['admin', 'Admin'],
    ['editor', 'Editor'],
  ] as const)('pessoa com cargo %s vê "%s" no rodapé', async (role, label) => {
    mockAuth(role);
    renderAdmin();
    await screen.findByRole('table');

    const aside = screen.getByRole('complementary');
    const userBlock = within(aside).getByText('Ana Souza').parentElement!;
    expect(within(userBlock).getByText(label)).toBeInTheDocument();
    expect(within(aside).queryByText('Administrador')).not.toBeInTheDocument();
  });
});

describe('Admin — aba Usuários', () => {
  it('selos de cargo da tabela mostram só o texto, com ícone SVG', async () => {
    mockAuth('admin');
    renderAdmin();
    const table = await screen.findByRole('table');

    for (const label of ['Dev', 'Admin', 'Editor', 'Leitor']) {
      const badge = within(table).getByText(label);
      expect(badge.textContent?.trim()).toBe(label);
      expectDecorativeSvg(badge, `selo ${label}`);
    }
  });

  it('os quatro cards de KPI usam ícone SVG, sem emoji', async () => {
    mockAuth('admin');
    const { container } = renderAdmin();
    await screen.findByRole('table');

    const cards = container.querySelectorAll('.admin__stat-card');
    expect(cards).toHaveLength(4);
    cards.forEach((card) => {
      expect(card.textContent).not.toMatch(GLYPH);
      expectDecorativeSvg(card, 'card de KPI');
    });
  });

  it('aviso do modal de banir usa ícone SVG, sem o emoji ⚠️', async () => {
    mockAuth('admin');
    renderAdmin();
    await screen.findByRole('table');

    fireEvent.click(screen.getAllByRole('button', { name: 'Banir' })[0]);
    const warning = screen.getByText(/perderá acesso imediato/);
    expect(warning.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(warning, 'aviso de banimento');
  });
});

// U11: a API não manda e-mail para o editor, que reconhece a pessoa pelo @.
describe('Admin — aba Usuários vista pelo editor', () => {
  beforeEach(() => {
    mockAuth('editor');
    const results = USERS.map((user) => ({ ...user, email: undefined }));
    vi.mocked(moderationService.listUsers).mockReturnValue(
      Promise.resolve({ data: { results } }) as never,
    );
  });

  it('mostra o @ no lugar do e-mail, na tabela e no modal', async () => {
    renderAdmin();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('@lia')).toBeInTheDocument();

    const row = within(table).getByText('Lia Prado').closest('tr')!;
    fireEvent.click(
      within(row).getByRole('button', { name: 'Solicitar banimento' }),
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('@lia')).toBeInTheDocument();
  });

  it('busca por nome ou @, sem prometer e-mail', async () => {
    renderAdmin();
    const table = await screen.findByRole('table');
    const input = screen.getByRole('searchbox', { name: 'Buscar usuário' });
    expect(input).toHaveAttribute('placeholder', 'Buscar por nome ou @...');

    fireEvent.change(input, { target: { value: '@lia' } });
    expect(within(table).getByText('Lia Prado')).toBeInTheDocument();
    expect(within(table).queryByText('Caio Melo')).not.toBeInTheDocument();
  });
});

describe('Admin — aba Usuários vista pelo admin', () => {
  it('continua mostrando e buscando por e-mail', async () => {
    mockAuth('admin');
    renderAdmin();
    const table = await screen.findByRole('table');
    const input = screen.getByRole('searchbox', { name: 'Buscar usuário' });
    expect(input).toHaveAttribute(
      'placeholder',
      'Buscar por nome ou e-mail...',
    );

    fireEvent.change(input, { target: { value: 'lia@example.com' } });
    expect(within(table).getByText('lia@example.com')).toBeInTheDocument();
    expect(within(table).queryByText('Caio Melo')).not.toBeInTheDocument();
  });
});

// U22: digitar "abc" deixava só "a", e o espaço fechava o modal.
describe('Admin — motivo do banimento digitado por inteiro', () => {
  const REASON = 'Ofensas repetidas a outros leitores';
  const TRIGGER = 'Comentário de 25/12';

  async function fillBanModal(role: Role, openLabel: string) {
    const user = userEvent.setup();
    mockAuth(role);
    renderAdmin();
    const table = await screen.findByRole('table');
    const row = within(table).getByText('Lia Prado').closest('tr')!;
    await user.click(within(row).getByRole('button', { name: openLabel }));

    const dialog = screen.getByRole('dialog');
    const reason = within(dialog).getByLabelText(/Motivo do banimento/);
    await user.click(reason);
    await user.keyboard(REASON);
    expect(reason).toHaveValue(REASON);
    expect(reason).toHaveFocus();

    const trigger = within(dialog).getByLabelText(/Mensagem que originou/);
    await user.click(trigger);
    await user.keyboard(TRIGGER);
    expect(trigger).toHaveValue(TRIGGER);
    return { user, dialog };
  }

  it('admin: o banimento sai com o motivo e a mensagem completos', async () => {
    const { user, dialog } = await fillBanModal('admin', 'Banir');
    await user.click(
      within(dialog).getByRole('button', { name: 'Confirmar banimento' }),
    );

    expect(moderationService.ban).toHaveBeenCalledExactlyOnceWith({
      user_id: '13',
      reason: REASON,
      trigger_message: TRIGGER,
    });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('editor: a solicitação sai com o motivo e a mensagem completos', async () => {
    const { user, dialog } = await fillBanModal(
      'editor',
      'Solicitar banimento',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Enviar solicitação' }),
    );

    expect(moderationService.createBanRequest).toHaveBeenCalledExactlyOnceWith({
      target_id: '13',
      reason: REASON,
      trigger_message: TRIGGER,
    });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });
});
