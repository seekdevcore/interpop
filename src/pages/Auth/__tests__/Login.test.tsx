/**
 * Aviso no login vindo de outra tela (ex.: /perfil depois de trocar a senha).
 *
 * Quem navega para /login pode mandar `state.notice`; o login mostra o texto
 * numa região de status, para o leitor de tela anunciar.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { gsapClock, stubMotionMedia, unstubMotionMedia } from '@/test/motion';
import { Login } from '../Login';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/components/layout/AuthLayout', () => ({
  AuthLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const login = vi.fn();
vi.mocked(useAuth).mockReturnValue({
  login,
} as unknown as ReturnType<typeof useAuth>);

function renderAt(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <Login />
    </MemoryRouter>,
  );
}

describe('Login — aviso vindo de outra tela', () => {
  it('mostra o aviso do state como status', () => {
    renderAt({ notice: 'Senha alterada. Entre de novo com a nova senha.' });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Senha alterada. Entre de novo com a nova senha.',
    );
  });

  it('sem state, não mostra aviso', () => {
    renderAt();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

/*
 * Fatia 6a (ADR-050): com movimento, o "Entrar" mostra o ✓ antes de ir ao
 * início. Se o login pede o código de 2 etapas, não há ✓: a tela do código
 * aparece na hora.
 */
describe('Login — com movimento', () => {
  let clock: Awaited<ReturnType<typeof gsapClock>>;
  beforeEach(async () => {
    login.mockReset();
    stubMotionMedia();
    clock = await gsapClock();
  });
  afterEach(() => {
    clock.reset();
    unstubMotionMedia();
  });

  function renderFlow() {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<p data-testid="home">home</p>} />
        </Routes>
      </MemoryRouter>,
    );
    return user;
  }

  async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'Interpop#2026');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
  }

  it('mostra o ✓ e só depois vai ao início', async () => {
    login.mockResolvedValueOnce(undefined);
    const user = renderFlow();
    clock.pause();
    await fillAndSubmit(user);
    await waitFor(() => expect(login).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('home')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrando…' })).toHaveAttribute(
      'data-feedback',
    );

    clock.fast();
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('com 2 etapas, vai ao código sem esperar o ✓', async () => {
    login.mockResolvedValueOnce({ mfa_required: true, mfa_token: 't' });
    const user = renderFlow();
    clock.pause();
    await fillAndSubmit(user);
    expect(
      await screen.findByLabelText('Código de 6 dígitos'),
    ).toBeInTheDocument();
  });
});

/*
 * Fatia 3 (réplica animada): ordem do formulário e "Lembrar de mim".
 *
 * E-mail, senha, uma linha com "Lembrar de mim" à esquerda e "Esqueceu a
 * senha?" à direita, e o Entrar. A caixa é um checkbox de verdade, com
 * rótulo, desmarcada por padrão, e o valor vai no corpo do login. O botão
 * do Google e o divisor "ou entre com seu e-mail" (Fatia 3b) só existem
 * com VITE_GOOGLE_CLIENT_ID; sem a variável, nada aparece no lugar deles.
 * Os testes com o Google ficam em LoginGoogle.test.tsx.
 */
describe('Login — ordem e "Lembrar de mim"', () => {
  beforeEach(() => {
    login.mockReset();
    login.mockResolvedValue(null);
  });

  function renderForm() {
    const user = userEvent.setup();
    const utils = render(
      <MemoryRouter initialEntries={['/login']}>
        <Login />
      </MemoryRouter>,
    );
    return { user, ...utils };
  }

  const remember = () =>
    screen.getByRole('checkbox', { name: 'Lembrar de mim' });

  it('"Lembrar de mim" é um checkbox com rótulo, desmarcado por padrão', () => {
    renderForm();
    const box = remember();
    expect(box).toBeInstanceOf(HTMLInputElement);
    expect(box).toHaveAttribute('type', 'checkbox');
    expect(box).toHaveAttribute('name', 'remember');
    expect(box).not.toBeChecked();
    // O rótulo inteiro marca a caixa (alvo maior que o quadradinho).
    expect(box.closest('label')).toHaveTextContent('Lembrar de mim');
  });

  it('a linha tem "Lembrar de mim" e depois "Esqueceu a senha?"', () => {
    renderForm();
    const box = remember();
    const forgot = screen.getByRole('link', { name: 'Esqueceu a senha?' });
    const row = box.closest('.auth-form__row');
    expect(row).not.toBeNull();
    expect(row).toContainElement(forgot);
    expect(
      box.compareDocumentPosition(forgot) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('Tab: e-mail → senha → mostrar → lembrar → esqueceu → Entrar', async () => {
    const { user } = renderForm();
    const expected = [
      screen.getByLabelText('E-mail'),
      screen.getByLabelText('Senha'),
      screen.getByRole('button', { name: 'Mostrar senha' }),
      remember(),
      screen.getByRole('link', { name: 'Esqueceu a senha?' }),
      screen.getByRole('button', { name: 'Entrar' }),
    ];
    for (const el of expected) {
      await user.tab();
      expect(el).toHaveFocus();
    }
  });

  it('e-mail e senha mantêm o autocomplete', () => {
    renderForm();
    expect(screen.getByLabelText('E-mail')).toHaveAttribute(
      'autocomplete',
      'email',
    );
    expect(screen.getByLabelText('Senha')).toHaveAttribute(
      'autocomplete',
      'current-password',
    );
  });

  it('desmarcado, manda remember=false', async () => {
    const { user } = renderForm();
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'Interpop#2026');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith(
        'ana@exemplo.com',
        'Interpop#2026',
        false,
      ),
    );
  });

  it('marcado (clicando no texto), manda remember=true', async () => {
    const { user } = renderForm();
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'Interpop#2026');
    await user.click(screen.getByText('Lembrar de mim'));
    expect(remember()).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith(
        'ana@exemplo.com',
        'Interpop#2026',
        true,
      ),
    );
  });

  it('a barra de espaço marca a caixa (teclado)', async () => {
    const { user } = renderForm();
    remember().focus();
    await user.keyboard(' ');
    expect(remember()).toBeChecked();
  });

  it('sem VITE_GOOGLE_CLIENT_ID: sem Google, sem divisor e sem espaço vazio', () => {
    // O .env.local de quem roda os testes pode ter a variável.
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    const { container } = renderForm();
    expect(
      screen.queryByRole('button', { name: /google/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/ou entre com seu e-mail/i),
    ).not.toBeInTheDocument();
    expect(container.querySelector('.auth-divider')).toBeNull();
    // O formulário é o primeiro elemento dentro da moldura.
    expect(container.firstElementChild?.firstElementChild?.tagName).toBe(
      'FORM',
    );
    expect(
      document.querySelector(
        'script[src="https://accounts.google.com/gsi/client"]',
      ),
    ).toBeNull();
    vi.unstubAllEnvs();
  });
});
