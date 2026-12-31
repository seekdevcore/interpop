/**
 * Entrar com Google na tela Entrar (Fatia 3b, ADR-048).
 *
 * O botão do Google é o dublê de `src/test/googleIdentity.ts`. O que a
 * resposta de `POST /auth/google/` decide:
 * - usuário: a sessão abriu, vai ao início;
 * - `link_required` (409): já existe conta com esse e-mail e ela ainda não
 *   está ligada ao Google. A tela pede a senha uma vez ("Digite sua senha
 *   para ligar ao Google");
 * - `mfa_required` / `mfa_setup_required`: a mesma segunda etapa do login
 *   com senha (ADR-049). O Google não pula o app autenticador.
 */
import type { ReactNode } from 'react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import { useAuth } from '@/contexts/AuthContext';
import { authService, type ApiUser } from '@/services/authService';
import {
  FAKE_BUTTON_LABEL,
  installFakeGoogle,
  uninstallFakeGoogle,
} from '@/test/googleIdentity';
import { Login } from '../Login';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/authService', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/services/authService')>();
  return {
    ...real,
    authService: { googleLogin: vi.fn(), googleLink: vi.fn() },
  };
});
vi.mock('@/services/mfaService', () => ({
  mfaService: {
    verifyLogin: vi.fn(),
    setup: vi.fn(() => new Promise(() => {})),
    confirm: vi.fn(),
  },
}));
vi.mock('@/components/layout/AuthLayout', () => ({
  AuthLayout: ({
    children,
    heading,
    subheading,
  }: {
    children: ReactNode;
    heading: string;
    subheading: string;
  }) => (
    <main>
      <h1 tabIndex={-1}>{heading}</h1>
      <p data-testid="subheading">{subheading}</p>
      {children}
    </main>
  ),
}));

const login = vi.fn();
const completeLogin = vi.fn();
vi.mocked(useAuth).mockReturnValue({
  login,
  completeLogin,
  refreshUser: vi.fn(),
} as unknown as ReturnType<typeof useAuth>);

const googleLogin = vi.mocked(authService.googleLogin);
const googleLink = vi.mocked(authService.googleLink);

const USER = { id: '1', first_name: 'Ana', role: 'user' } as ApiUser;
const EMAIL = 'ana@exemplo.com';
const LINK = { code: 'link_required', email: EMAIL, link_token: 'tok-ligar' };
const LINK_HEADING = 'Digite sua senha para ligar ao Google';

function httpError(status: number, data: unknown = {}) {
  return Object.assign(new Error(`HTTP ${status}`), {
    response: { status, data },
  });
}

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList.contains('google-signin__slot')
        ? 358
        : 0;
    },
  });
});

let fake: ReturnType<typeof installFakeGoogle>;
beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'teste.apps.googleusercontent.com');
  fake = installFakeGoogle();
  googleLogin.mockReset();
  googleLink.mockReset();
  completeLogin.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  uninstallFakeGoogle();
});

function renderLogin(state?: unknown) {
  const ue = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<p data-testid="home">home</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { ue, ...utils };
}

async function clickGoogle(ue: ReturnType<typeof userEvent.setup>) {
  await ue.click(
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL }),
  );
}

async function openLinkScreen() {
  googleLogin.mockResolvedValue({ data: LINK } as never);
  const utils = renderLogin();
  await clickGoogle(utils.ue);
  await screen.findByRole('heading', { name: LINK_HEADING });
  return utils;
}

describe('Login com Google: a primeira resposta', () => {
  it('manda a credencial do Google e entra direto', async () => {
    fake.nextCredential = 'jwt-ok';
    googleLogin.mockResolvedValue({ data: USER } as never);
    const { ue } = renderLogin();
    await clickGoogle(ue);
    expect(googleLogin).toHaveBeenCalledWith('jwt-ok');
    await waitFor(() => expect(completeLogin).toHaveBeenCalledWith(USER));
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('mfa_required do Google vai para a etapa do código, como a senha', async () => {
    googleLogin.mockResolvedValue({
      data: { mfa_required: true, mfa_token: 'mfa-1' },
    } as never);
    const { ue } = renderLogin();
    await clickGoogle(ue);
    expect(
      await screen.findByRole('heading', {
        name: 'Digite o código do app autenticador',
      }),
    ).toBeInTheDocument();
    expect(completeLogin).not.toHaveBeenCalled();
  });

  it('mfa_setup_required do Google vai para a ativação do 2FA', async () => {
    googleLogin.mockResolvedValue({
      data: { mfa_setup_required: true, mfa_token: 'mfa-2' },
    } as never);
    const { ue } = renderLogin();
    await clickGoogle(ue);
    expect(
      await screen.findByRole('heading', {
        name: 'Ative a verificação em duas etapas',
      }),
    ).toBeInTheDocument();
  });

  it('erro neutro do servidor aparece num alerta', async () => {
    googleLogin.mockRejectedValue(
      httpError(400, {
        detail: 'Não foi possível entrar com o Google. Tente de novo.',
      }),
    );
    const { ue } = renderLogin();
    await clickGoogle(ue);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível entrar com o Google. Tente de novo.',
    );
  });

  it('servidor sem Google (404): avisa e deixa o e-mail', async () => {
    googleLogin.mockRejectedValue(
      httpError(404, { detail: 'Não encontrado.' }),
    );
    const { ue } = renderLogin();
    await clickGoogle(ue);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Entrar com o Google não está disponível agora. Entre com seu e-mail.',
    );
  });

  it('duas credenciais seguidas enquanto espera: uma chamada só', async () => {
    googleLogin.mockReturnValue(new Promise(() => {}));
    const { ue } = renderLogin();
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL });
    fake.respond({ credential: 'a' });
    fake.respond({ credential: 'b' });
    await ue.click(screen.getByRole('button', { name: FAKE_BUTTON_LABEL }));
    expect(googleLogin).toHaveBeenCalledTimes(1);
  });
});

describe('Login com Google: a ordem da tela', () => {
  it('Tab segue a ordem visual: Google, Termos, Política, e-mail, senha…', async () => {
    const { ue } = renderLogin();
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL });
    const order = [
      screen.getByRole('button', { name: FAKE_BUTTON_LABEL }),
      screen.getByRole('link', { name: 'Termos de uso' }),
      screen.getByRole('link', { name: 'Política de privacidade' }),
      screen.getByLabelText('E-mail'),
      screen.getByLabelText('Senha'),
    ];
    for (const el of order) {
      await ue.tab();
      expect(el).toHaveFocus();
    }
  });
});

describe('Login com Google: ligar a uma conta que já existe', () => {
  it('pede a senha: título, e-mail visível, foco na senha, Esqueceu e Cancelar', async () => {
    await openLinkScreen();
    expect(screen.getByTestId('subheading')).toHaveTextContent(EMAIL);
    expect(screen.getByLabelText('E-mail')).toHaveValue(EMAIL);
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('readonly');
    const password = screen.getByLabelText('Senha');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    await waitFor(() => expect(password).toHaveFocus());
    expect(
      screen.getByRole('link', { name: 'Esqueceu a senha?' }),
    ).toHaveAttribute('href', '/recuperar-senha');
    expect(
      screen.getByRole('button', { name: 'Cancelar' }),
    ).toBeInTheDocument();
    // Nesta etapa não há botão do Google nem o formulário de senha normal.
    expect(
      screen.queryByRole('button', { name: FAKE_BUTTON_LABEL }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Lembrar de mim')).not.toBeInTheDocument();
  });

  it('senha vazia: erro no campo, sem chamar o servidor', async () => {
    const { ue } = await openLinkScreen();
    await ue.click(screen.getByRole('button', { name: 'Ligar e entrar' }));
    const password = screen.getByLabelText('Senha');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription('Digite a sua senha.');
    expect(googleLink).not.toHaveBeenCalled();
  });

  it('senha errada: erro ligado ao campo (aria-describedby) e foco nele', async () => {
    googleLink.mockRejectedValue(
      httpError(400, { detail: 'Senha incorreta.' }),
    );
    const { ue } = await openLinkScreen();
    const password = screen.getByLabelText('Senha');
    await ue.type(password, 'errada');
    await ue.click(screen.getByRole('button', { name: 'Ligar e entrar' }));
    await waitFor(() =>
      expect(password).toHaveAccessibleDescription('Senha incorreta.'),
    );
    expect(password).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(password).toHaveFocus());
  });

  it('senha certa: manda link_token e senha, e entra', async () => {
    googleLink.mockResolvedValue({ data: USER } as never);
    const { ue } = await openLinkScreen();
    await ue.type(screen.getByLabelText('Senha'), 'SenhaForte!2026');
    await ue.click(screen.getByRole('button', { name: 'Ligar e entrar' }));
    expect(googleLink).toHaveBeenCalledWith('tok-ligar', 'SenhaForte!2026');
    await waitFor(() => expect(completeLogin).toHaveBeenCalledWith(USER));
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('a ligação pede o 2FA (ADR-049, Fatia C): vai para o código', async () => {
    googleLink.mockResolvedValue({
      data: { mfa_required: true, mfa_token: 'mfa-3' },
    } as never);
    const { ue } = await openLinkScreen();
    await ue.type(screen.getByLabelText('Senha'), 'SenhaForte!2026');
    await ue.click(screen.getByRole('button', { name: 'Ligar e entrar' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Digite o código do app autenticador',
      }),
    ).toBeInTheDocument();
  });

  it('o tempo acabou (link_expired): volta para Entrar com o aviso', async () => {
    googleLink.mockRejectedValue(
      httpError(400, {
        code: 'link_expired',
        detail:
          'O tempo para ligar a conta acabou. Entre com o Google de novo.',
      }),
    );
    const { ue } = await openLinkScreen();
    await ue.type(screen.getByLabelText('Senha'), 'x');
    await ue.click(screen.getByRole('button', { name: 'Ligar e entrar' }));
    expect(
      await screen.findByRole('heading', { name: 'Bem-vindo de volta' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'O tempo para ligar a conta acabou. Entre com o Google de novo.',
    );
  });

  it('Cancelar volta para Entrar, com o botão do Google', async () => {
    const { ue } = await openLinkScreen();
    await ue.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(
      await screen.findByRole('heading', { name: 'Bem-vindo de volta' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: FAKE_BUTTON_LABEL }),
    ).toBeInTheDocument();
    expect(googleLink).not.toHaveBeenCalled();
  });

  it('Tab na ordem visual: e-mail, senha, Ligar, Esqueceu, Cancelar', async () => {
    const { ue } = await openLinkScreen();
    await waitFor(() => expect(screen.getByLabelText('Senha')).toHaveFocus());
    const order = [
      screen.getByRole('button', { name: 'Ligar e entrar' }),
      screen.getByRole('link', { name: 'Esqueceu a senha?' }),
      screen.getByRole('button', { name: 'Cancelar' }),
    ];
    for (const el of order) {
      await ue.tab();
      expect(el).toHaveFocus();
    }
  });

  it('sem violações de acessibilidade (axe), também com erro', async () => {
    googleLink.mockRejectedValue(
      httpError(400, { detail: 'Senha incorreta.' }),
    );
    const { ue, container } = await openLinkScreen();
    expect(await axe(container)).toHaveNoViolations();
    await ue.type(screen.getByLabelText('Senha'), 'errada');
    await ue.click(screen.getByRole('button', { name: 'Ligar e entrar' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription(
        'Senha incorreta.',
      ),
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('Login com Google: vindo de Criar conta', () => {
  it('state.googleLink abre direto a tela de ligar', async () => {
    renderLogin({ googleLink: { email: EMAIL, link_token: 'tok-cadastro' } });
    expect(
      await screen.findByRole('heading', { name: LINK_HEADING }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toHaveValue(EMAIL);
  });

  it('state.mfaChallenge abre direto a etapa do código', async () => {
    renderLogin({ mfaChallenge: { mfa_required: true, mfa_token: 'mfa-4' } });
    expect(
      await screen.findByRole('heading', {
        name: 'Digite o código do app autenticador',
      }),
    ).toBeInTheDocument();
  });

  it('state malformado é ignorado: tela normal de Entrar', async () => {
    renderLogin({ googleLink: { email: 42 }, mfaChallenge: { mfa_token: 1 } });
    expect(
      await screen.findByRole('heading', { name: 'Bem-vindo de volta' }),
    ).toBeInTheDocument();
  });
});
