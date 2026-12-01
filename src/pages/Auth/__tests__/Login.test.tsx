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
