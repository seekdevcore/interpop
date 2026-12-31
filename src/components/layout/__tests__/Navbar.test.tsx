/**
 * Navbar.
 *
 * Movimento dos botões de quem não entrou (Fatia 6a, ADR-050): "Entrar" ganha
 * o preenchimento circular que nasce do cursor; "Criar conta" ganha a mola no
 * clique. Vale no topo e no menu do celular.
 *
 * Fatia 2 do site (F9): a navegação do topo é igual para todo mundo. O Painel
 * e o perfil ficam no menu do usuário e no menu do celular.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import type { PermissionCode, RoleKey } from '@/services/permissionService';
import { fakeAuth } from '@/test/auth';
import { resetTheme, stubDevice } from '@/test/theme';
import { THEME_KEY, getTheme, initTheme } from '@/theme/theme';
import { Navbar } from '../Navbar';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mocked(useAuth).mockReturnValue(fakeAuth({ user: null }));

function expectMotion(scope: HTMLElement) {
  const entrar = within(scope).getByRole('button', { name: 'Entrar' });
  expect(entrar).toHaveClass('btn--outline', 'btn--mo');
  expect(entrar.querySelector('.btn__fill')).toHaveAttribute(
    'aria-hidden',
    'true',
  );

  const criar = within(scope).getByRole('button', { name: 'Criar conta' });
  expect(criar).toHaveClass('btn--primary', 'btn--mo');
  expect(criar.querySelector('.btn__fill')).toBeNull();
}

describe('Navbar — movimento dos botões de acesso', () => {
  it('no topo: Entrar preenche, Criar conta tem mola', () => {
    const { container } = render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    );
    expectMotion(container.querySelector<HTMLElement>('.navbar__actions')!);
  });

  it('no menu do celular: o mesmo', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expectMotion(screen.getByRole('dialog', { name: 'Menu mobile' }));
  });
});

/* O jsdom não aplica o Navbar.css, então topo e menu do celular aparecem
   juntos. Cada teste olha só o seu contêiner. */
type Session = Parameters<typeof fakeAuth>[0];
const ana = (role: RoleKey, permissions?: PermissionCode[]): Session => ({
  user: { role, first_name: 'Ana', last_name: 'Lima', full_name: 'Ana Lima' },
  permissions,
});

const SITE = ['Início', 'Notícias', 'Newsletter', 'Sobre'];
const SESSIONS: [string, Session, string[]][] = [
  ['visitante', { user: null }, []],
  ['leitor', ana('user'), ['Meu perfil']],
  ['editor', ana('editor'), ['Meu perfil', 'Painel']],
  [
    'editor sem "Entrar no Painel"',
    ana('editor', ['articles.create', 'articles.manage_own']),
    ['Meu perfil'],
  ],
  ['admin', ana('admin'), ['Meu perfil', 'Painel']],
  ['dev', ana('dev'), ['Meu perfil', 'Painel']],
];

function renderNavbar(session: Session) {
  vi.mocked(useAuth).mockReturnValue(fakeAuth(session));
  return render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>,
  );
}

const linkNames = (scope: HTMLElement) =>
  within(scope)
    .queryAllByRole('link')
    .map((link) => link.textContent);

async function openMobileMenu(session: Session) {
  const user = userEvent.setup();
  const view = renderNavbar(session);
  await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
  const menu = screen.getByRole('dialog', { name: 'Menu mobile' });
  const account = menu.querySelector<HTMLElement>('.navbar__mobile-actions')!;
  return { ...view, user, menu, account };
}

describe('Navbar — navegação do topo (F9)', () => {
  it.each(SESSIONS)('%s: só as quatro páginas do site', (_who, session) => {
    const { container } = renderNavbar(session);
    const nav = container.querySelector<HTMLElement>('.navbar__nav')!;
    expect(linkNames(nav)).toEqual(SITE);
  });
});

describe('Navbar — menu do celular (F9)', () => {
  /* O grupo da conta é o que o CSS esconde de 641 a 900 px, onde os botões da
     conta continuam no topo. O que for da conta tem de estar dentro dele. */
  it.each(SESSIONS)(
    '%s: páginas do site e, no grupo da conta, os links do cargo',
    async (_who, session, accountLinks) => {
      const { menu, account } = await openMobileMenu(session);
      expect(linkNames(menu)).toEqual([...SITE, ...accountLinks]);
      expect(linkNames(account)).toEqual(accountLinks);
    },
  );

  it('"Meu perfil" e "Painel" apontam para as páginas certas', async () => {
    const { account } = await openMobileMenu(ana('admin'));
    const link = (name: string) => within(account).getByRole('link', { name });
    expect(link('Meu perfil')).toHaveAttribute('href', '/perfil');
    expect(link('Painel')).toHaveAttribute('href', '/admin');
  });

  it('visitante tem Entrar e Criar conta; quem entrou tem Sair com o nome', async () => {
    const buttons = (scope: HTMLElement) =>
      within(scope)
        .getAllByRole('button')
        .map((button) => button.textContent);

    const visitor = await openMobileMenu({ user: null });
    expect(buttons(visitor.account)).toEqual([
      'Ativar modo escuro',
      'Entrar',
      'Criar conta',
    ]);
    visitor.unmount();

    const reader = await openMobileMenu(ana('user'));
    expect(buttons(reader.account)).toEqual([
      'Ativar modo escuro',
      'Sair (Ana Lima)',
    ]);
  });

  it('nome completo: "Sair" leva só o primeiro e o segundo nome', async () => {
    const { account } = await openMobileMenu({
      user: { role: 'user', full_name: 'Maria Aparecida do Nascimento Lima' },
    });
    expect(
      within(account).getByRole('button', { name: 'Sair (Maria Aparecida)' }),
    ).toBeInTheDocument();
  });

  it.each(['Meu perfil', 'Painel'])('"%s" fecha o menu', async (name) => {
    const { user, account } = await openMobileMenu(ana('admin'));
    await user.click(within(account).getByRole('link', { name }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Navbar — Esc no menu do celular', () => {
  it('fecha e devolve o foco ao botão', async () => {
    const { user } = await openMobileMenu({ user: null });
    await user.tab();
    expect(screen.getByRole('dialog')).toContainElement(
      document.activeElement as HTMLElement,
    );

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    const burger = screen.getByRole('button', { name: 'Abrir menu' });
    expect(burger).toHaveFocus();
    expect(burger).toHaveAttribute('aria-expanded', 'false');
  });

  it('com o menu fechado, não rouba o foco', async () => {
    const user = userEvent.setup();
    renderNavbar({ user: null });
    const logo = screen.getByRole('link', { name: /Página inicial/ });
    logo.focus();
    await user.keyboard('{Escape}');
    expect(logo).toHaveFocus();
  });
});

/* De 641 a 900 px o botão do menu e o menu do usuário ficam lado a lado. */
describe('Navbar — um menu aberto por vez', () => {
  it('abrir o menu do usuário fecha o menu do celular', async () => {
    const { user } = await openMobileMenu(ana('editor'));
    const account = screen.getByRole('button', { name: /Menu do usuário/ });
    await user.click(account);
    expect(account).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Navbar — sair do menu do celular', () => {
  async function openWithPageBelow() {
    vi.mocked(useAuth).mockReturnValue(fakeAuth(ana('user')));
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Navbar />
        <a href="#materia">Matéria</a>
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    const leave = screen.getByRole('button', { name: 'Sair (Ana Lima)' });
    return { user, leave, article: screen.getByText('Matéria') };
  }

  it('com Tab, fecha: aberto, ele cobriria o que recebe o foco', async () => {
    const { user, leave, article } = await openWithPageBelow();
    leave.focus();
    await user.tab({ shift: true });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    leave.focus();
    await user.tab();
    expect(article).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  /* Fechar aqui empurraria a página entre apertar e soltar o botão do mouse,
     e o clique cairia em outro lugar. */
  it('com o mouse, não fecha', async () => {
    const { user, article } = await openWithPageBelow();
    await user.click(article);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Navbar — botão de tema (F1, ADR-057)', () => {
  afterEach(resetTheme);

  const topBar = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('.navbar__actions')!;
  const toggle = (scope: HTMLElement) =>
    within(scope).getByRole('button', { name: /^Ativar modo/ });

  it.each(SESSIONS)(
    '%s: aparece no topo e no menu do celular',
    async (_who, session) => {
      const { container, account } = await openMobileMenu(session);
      for (const scope of [topBar(container), account])
        expect(toggle(scope)).toHaveAccessibleName('Ativar modo escuro');
    },
  );

  it('o clique troca o tema, guarda a escolha e o nome passa a dizer a volta', async () => {
    const user = userEvent.setup();
    const { container } = renderNavbar({ user: null });
    const button = toggle(topBar(container));
    await user.click(button);
    expect(getTheme()).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(button).toHaveAccessibleName('Ativar modo claro');
    await user.click(button);
    expect(getTheme()).toBe('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
    expect(button).toHaveAccessibleName('Ativar modo escuro');
  });

  it('no celular o texto visível é o nome, e o menu continua aberto', async () => {
    const { user, account, menu } = await openMobileMenu({ user: null });
    const button = toggle(account);
    expect(button).toHaveTextContent('Ativar modo escuro');
    button.focus();
    await user.keyboard('{Enter}');
    expect(button).toHaveTextContent('Ativar modo claro');
    expect(button).toHaveFocus();
    expect(menu).toBeInTheDocument();
  });

  it('o botão acompanha o aparelho quando ele muda com a página aberta', () => {
    const device = stubDevice(false);
    const stop = initTheme();
    const { container } = renderNavbar({ user: null });
    act(() => device.change(true));
    expect(toggle(topBar(container))).toHaveAccessibleName('Ativar modo claro');
    stop();
  });
});
