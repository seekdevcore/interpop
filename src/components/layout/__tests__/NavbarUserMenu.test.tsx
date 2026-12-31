/**
 * Ícones do menu do usuário (Navbar).
 *
 * Regressão: os itens e o selo de cargo usavam emoji (👤 🛡️ ↪ 🛠️ ✍️). No
 * selo, o emoji ficava dentro do texto e o leitor de tela anunciava
 * "martelo e chave inglesa, Dev". Agora os ícones vêm do lucide-react, como
 * SVG com aria-hidden, e o texto acessível fica limpo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { ApiUser } from '@/services/authService';
import type { PermissionCode } from '@/services/permissionService';
import { useAuth } from '@/contexts/AuthContext';
import { fakeAuth } from '@/test/auth';
import { NavbarUserMenu } from '../NavbarUserMenu';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));

// Emoji e as setas/glifos que serviam de ícone.
const GLYPH = /\p{Extended_Pictographic}|[←↪✕]/u;

type Role = ApiUser['role'];

function mockAuth(role: Role, permissions?: PermissionCode[]) {
  const currentUser: ApiUser = {
    id: '1',
    username: 'ana',
    full_name: 'Ana Souza',
    first_name: 'Ana',
    last_name: 'Souza',
    email: 'ana@example.com',
    role,
    bio: '',
    avatar: null,
    avatar_initial: 'A',
    date_joined: '2026-01-01T00:00:00Z',
    is_banned: false,
  };
  vi.mocked(useAuth).mockReturnValue(
    fakeAuth({ user: currentUser, permissions }),
  );
}

function renderMenu() {
  return render(
    <MemoryRouter>
      <NavbarUserMenu />
    </MemoryRouter>,
  );
}

describe('NavbarUserMenu — ícones', () => {
  beforeEach(() => vi.clearAllMocks());

  it('itens têm nome acessível sem emoji e um SVG decorativo cada', () => {
    mockAuth('admin');
    renderMenu();

    for (const name of ['Meu perfil', 'Painel', 'Sair']) {
      const item = screen.getByRole('menuitem', { name });
      expect(item.textContent).not.toMatch(GLYPH);
      const svg = item.querySelector('svg');
      expect(svg, `${name} sem ícone SVG`).not.toBeNull();
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it.each([
    ['dev', 'Dev'],
    ['admin', 'Admin'],
    ['editor', 'Editor'],
  ] as const)('selo de %s mostra "%s" sem emoji, com ícone', (role, label) => {
    mockAuth(role);
    renderMenu();

    const menu = screen.getByRole('menu');
    const badge = within(menu).getByText(label);
    expect(badge.textContent?.trim()).toBe(label);
    expect(badge.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('editor vê o Painel; leitor não vê painel nem selo', () => {
    mockAuth('editor');
    const { unmount } = renderMenu();
    expect(
      screen.getByRole('menuitem', { name: 'Painel' }),
    ).toBeInTheDocument();
    unmount();

    mockAuth('user');
    renderMenu();
    expect(
      screen.queryByRole('menuitem', { name: 'Painel' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Leitor')).not.toBeInTheDocument();
  });
});

describe('NavbarUserMenu — entrada no Painel', () => {
  const link = () => screen.queryByRole('menuitem', { name: 'Painel' });

  it.each([
    ['dev', true],
    ['admin', true],
    ['editor', true],
    ['user', false],
  ] as const)('valores iniciais: %s vê o Painel? %s', (role, shown) => {
    mockAuth(role);
    renderMenu();
    expect(link() !== null).toBe(shown);
  });

  it('some para o editor quando "Entrar no Painel" é desligada', () => {
    mockAuth('editor', ['articles.create', 'articles.manage_own']);
    renderMenu();
    expect(link()).toBeNull();
  });
});

describe('NavbarUserMenu — sair com o teclado', () => {
  it('Tab entre os itens mantém aberto; Tab para fora fecha', async () => {
    mockAuth('editor');
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <NavbarUserMenu />
        <a href="#materia">Matéria</a>
      </MemoryRouter>,
    );
    const trigger = screen.getByRole('button', { name: /Menu do usuário/ });
    await user.click(trigger);
    for (const name of ['Meu perfil', 'Painel', 'Sair']) {
      await user.tab();
      expect(screen.getByRole('menuitem', { name })).toHaveFocus();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    }

    await user.tab();
    expect(screen.getByText('Matéria')).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('NavbarUserMenu — nome completo', () => {
  it('no botão, o primeiro e o segundo nome; no cabeçalho, o nome inteiro', () => {
    const names = {
      first_name: 'Maria Aparecida do Nascimento',
      last_name: 'Lima',
      full_name: 'Maria Aparecida do Nascimento Lima',
    };
    vi.mocked(useAuth).mockReturnValue(
      fakeAuth({ user: { role: 'user', avatar_initial: 'M', ...names } }),
    );
    renderMenu();
    // O nome acessível contém o texto visível (WCAG 2.5.3).
    const trigger = screen.getByRole('button', {
      name: 'Menu do usuário Maria Aparecida',
    });
    expect(within(trigger).getByText('Maria Aparecida')).toBeInTheDocument();
    expect(
      within(screen.getByRole('menu')).getByText(names.full_name),
    ).toBeInTheDocument();
  });
});
