/**
 * endSession(): limpa o usuário no front sem chamar o backend.
 *
 * Usado quando o servidor já encerrou a sessão (troca de senha apaga os
 * cookies e invalida os tokens). Chamar logout() ali daria 401 no
 * /auth/logout/ e dispararia uma tentativa de refresh à toa.
 */
import { useEffect } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { authService, type ApiUser } from '@/services/authService';
import { AuthProvider, useAuth } from '../AuthContext';

vi.mock('@/services/authService', async (importActual) => ({
  ...(await importActual<typeof import('@/services/authService')>()),
  authService: {
    me: vi.fn(),
    logout: vi.fn(),
    login: vi.fn(),
  },
}));

function Probe() {
  const { currentUser, endSession } = useAuth();
  return (
    <>
      <p>{currentUser ? currentUser.first_name : 'anônimo'}</p>
      <button onClick={endSession}>encerrar</button>
    </>
  );
}

describe('AuthContext — endSession', () => {
  it('zera o usuário sem chamar /auth/logout/', async () => {
    vi.mocked(authService.me).mockResolvedValue({
      data: { first_name: 'Ana' },
    } as Awaited<ReturnType<typeof authService.me>>);

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('Ana')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'encerrar' }));
    expect(screen.getByText('anônimo')).toBeInTheDocument();
    expect(authService.logout).not.toHaveBeenCalled();
  });
});

/**
 * Login com 2FA (ADR-049): a senha certa pode devolver um desafio em vez do
 * usuário. Nesse caso não há sessão, e o contexto não pode marcar ninguém
 * como logado. `completeLogin` entra depois do segundo fator.
 */
describe('AuthContext — login com 2FA', () => {
  type Ctx = ReturnType<typeof useAuth>;
  let ctx: Ctx;
  function Capture() {
    const auth = useAuth();
    // Guarda o contexto num efeito: reatribuir durante o render é efeito
    // colateral (react-hooks/globals). O act() do teste roda o efeito.
    useEffect(() => {
      ctx = auth;
    });
    return <p>{auth.currentUser ? auth.currentUser.first_name : 'anônimo'}</p>;
  }

  async function mount() {
    vi.mocked(authService.me).mockRejectedValue(new Error('401'));
    render(
      <AuthProvider>
        <Capture />
      </AuthProvider>,
    );
    expect(await screen.findByText('anônimo')).toBeInTheDocument();
  }

  const ana = { first_name: 'Ana' } as ApiUser;

  it('sem 2FA: entra e devolve null', async () => {
    await mount();
    vi.mocked(authService.login).mockResolvedValue({
      data: ana,
    } as Awaited<ReturnType<typeof authService.login>>);
    let result: unknown;
    await act(async () => {
      result = await ctx.login('ana@example.com', 'x');
    });
    expect(result).toBeNull();
    expect(screen.getByText('Ana')).toBeInTheDocument();
  });

  it.each([
    [{ mfa_required: true, mfa_token: 'tok' }],
    [{ mfa_setup_required: true, mfa_token: 'tok' }],
  ])(
    'desafio %o: devolve o desafio e ninguém fica logado',
    async (challenge) => {
      await mount();
      vi.mocked(authService.login).mockResolvedValue({
        data: challenge,
      } as unknown as Awaited<ReturnType<typeof authService.login>>);
      let result: unknown;
      await act(async () => {
        result = await ctx.login('ana@example.com', 'x');
      });
      expect(result).toEqual(challenge);
      expect(screen.getByText('anônimo')).toBeInTheDocument();
    },
  );

  /* Fatia 3: "Lembrar de mim" vai no corpo do login; sem ele, false. */
  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('login(…, %s) manda remember=%s ao serviço', async (arg, expected) => {
    await mount();
    vi.mocked(authService.login).mockResolvedValue({
      data: ana,
    } as Awaited<ReturnType<typeof authService.login>>);
    await act(async () => {
      await ctx.login('ana@example.com', 'x', arg);
    });
    expect(authService.login).toHaveBeenLastCalledWith({
      email: 'ana@example.com',
      password: 'x',
      remember: expected,
    });
  });

  it('completeLogin marca o usuário depois do segundo fator', async () => {
    await mount();
    act(() => ctx.completeLogin(ana));
    expect(screen.getByText('Ana')).toBeInTheDocument();
  });
});
