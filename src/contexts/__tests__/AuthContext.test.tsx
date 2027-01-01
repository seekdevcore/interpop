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
import { readDraftCopy, writeDraftCopy } from '@/utils/draftCopy';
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

/**
 * `can(código)`: a única resposta do front para "esta pessoa pode?" (fatia
 * 10d-2). A lista vem do servidor; o cargo não decide nada aqui.
 */
describe('AuthContext — can', () => {
  function Can() {
    const { can, currentUser } = useAuth();
    return (
      <>
        <p>{currentUser ? 'com sessão' : 'sem sessão'}</p>
        <p>{can('articles.edit_others') ? 'edita' : 'não edita'}</p>
      </>
    );
  }

  const mountAs = async (user: Partial<ApiUser> | null) => {
    if (user)
      vi.mocked(authService.me).mockResolvedValue({
        data: user,
      } as Awaited<ReturnType<typeof authService.me>>);
    else vi.mocked(authService.me).mockRejectedValue(new Error('401'));
    render(
      <AuthProvider>
        <Can />
      </AuthProvider>,
    );
    await screen.findByText(user ? 'com sessão' : 'sem sessão');
  };

  it('responde pela lista da sessão, não pelo cargo', async () => {
    await mountAs({ role: 'editor', permissions: ['articles.edit_others'] });
    expect(screen.getByText('edita')).toBeInTheDocument();
  });

  it('o cargo sozinho não libera: admin com a permissão desligada', async () => {
    await mountAs({ role: 'admin', permissions: ['panel.access'] });
    expect(screen.getByText('não edita')).toBeInTheDocument();
  });

  it.each([
    ['sem sessão', null],
    ['sessão sem a lista', { role: 'dev' } as Partial<ApiUser>],
    ['conta suspensa', { role: 'dev', permissions: [] } as Partial<ApiUser>],
  ])('%s: não pode', async (_, user) => {
    await mountAs(user);
    expect(screen.getByText('não edita')).toBeInTheDocument();
  });
});

describe('AuthContext — cópia local do editor', () => {
  const copy = {
    form: { title: 'Não salvo' },
    savedAt: '2027-01-01T17:32:00.000Z',
    hadCover: false,
    hadPhotos: false,
  };

  function Session() {
    const { currentUser, endSession, logout } = useAuth();
    return (
      <>
        <p>{currentUser ? currentUser.first_name : 'anônimo'}</p>
        <button onClick={logout}>sair da conta</button>
        <button onClick={endSession}>encerrar</button>
      </>
    );
  }

  async function openSession() {
    localStorage.clear();
    writeDraftCopy('ana', '7', copy);
    writeDraftCopy('bia', '7', copy);
    vi.mocked(authService.me).mockResolvedValue({
      data: { id: 'ana', first_name: 'Ana' },
    } as Awaited<ReturnType<typeof authService.me>>);
    render(
      <AuthProvider>
        <Session />
      </AuthProvider>,
    );
    await screen.findByText('Ana');
  }

  it('sair da conta apaga só as cópias de quem saiu', async () => {
    vi.mocked(authService.logout).mockResolvedValue(
      {} as Awaited<ReturnType<typeof authService.logout>>,
    );
    await openSession();
    await userEvent.click(
      screen.getByRole('button', { name: 'sair da conta' }),
    );

    expect(await screen.findByText('anônimo')).toBeInTheDocument();
    expect(readDraftCopy('ana', '7')).toBeNull();
    expect(readDraftCopy('bia', '7')).toEqual(copy);
  });

  it('sair da conta sem rede também apaga', async () => {
    vi.mocked(authService.logout).mockRejectedValue(new Error('sem rede'));
    await openSession();
    await userEvent.click(
      screen.getByRole('button', { name: 'sair da conta' }),
    );

    expect(await screen.findByText('anônimo')).toBeInTheDocument();
    expect(readDraftCopy('ana', '7')).toBeNull();
  });

  it('sessão expirada não é sair da conta: a cópia fica', async () => {
    await openSession();
    act(() => void window.dispatchEvent(new CustomEvent('auth:logout')));

    expect(screen.getByText('anônimo')).toBeInTheDocument();
    expect(readDraftCopy('ana', '7')).toEqual(copy);
  });

  it('sessão encerrada pelo servidor também mantém a cópia', async () => {
    await openSession();
    await userEvent.click(screen.getByRole('button', { name: 'encerrar' }));

    expect(screen.getByText('anônimo')).toBeInTheDocument();
    expect(readDraftCopy('ana', '7')).toEqual(copy);
  });
});
