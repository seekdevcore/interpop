/**
 * Criar conta com o Google (Fatia 3b, ADR-048).
 *
 * O botão fica no topo da etapa 1, antes do e-mail, com o divisor "ou crie a
 * conta com seu e-mail". A resposta do Google não depende de qual tela o
 * chamou: conta nova ou já ligada entra direto; conta com o e-mail e sem
 * Google (link_required) e 2FA seguem para a tela Entrar, que tem essas
 * etapas.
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
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { authService, type ApiUser } from '@/services/authService';
import {
  FAKE_BUTTON_LABEL,
  installFakeGoogle,
  uninstallFakeGoogle,
} from '@/test/googleIdentity';
import { Register } from '../Register';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/authService', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/services/authService')>();
  return {
    ...real,
    authService: { register: vi.fn(), googleLogin: vi.fn() },
  };
});
vi.mock('@/components/layout/AuthLayout', () => ({
  AuthLayout: ({
    children,
    heading,
  }: {
    children: ReactNode;
    heading: string;
  }) => (
    <main>
      <h1>{heading}</h1>
      {children}
    </main>
  ),
}));

const completeLogin = vi.fn();
vi.mocked(useAuth).mockReturnValue({
  completeLogin,
  refreshUser: vi.fn(),
} as unknown as ReturnType<typeof useAuth>);
const googleLogin = vi.mocked(authService.googleLogin);

const USER = { id: '9', first_name: 'Bia', role: 'user' } as ApiUser;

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

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom não tem matchMedia: tela larga, movimento reduzido.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((media: string) => ({
      matches: media.includes('prefers-reduced-motion: reduce'),
      media,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    })),
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  uninstallFakeGoogle();
  // @ts-expect-error: tira o dublê; o jsdom não tem matchMedia de fábrica
  delete window.matchMedia;
});

/** Mostra o `state` com que a navegação chegou a /login. */
function LoginSpy() {
  const location = useLocation();
  return <pre data-testid="login-state">{JSON.stringify(location.state)}</pre>;
}

function renderRegister() {
  const ue = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={['/cadastro']}>
      <Routes>
        <Route path="/cadastro" element={<Register />} />
        <Route path="/login" element={<LoginSpy />} />
        <Route path="/" element={<p data-testid="home">home</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { ue, ...utils };
}

describe('Criar conta sem VITE_GOOGLE_CLIENT_ID', () => {
  it('não mostra botão, aviso nem divisor', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    const { container } = renderRegister();
    expect(container.querySelector('.google-signin')).toBeNull();
    expect(screen.queryByText(/ou crie a conta/)).not.toBeInTheDocument();
  });
});

describe('Criar conta com o Google', () => {
  let fake: ReturnType<typeof installFakeGoogle>;
  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'teste.apps.googleusercontent.com');
    fake = installFakeGoogle();
  });

  it('o botão fica no topo da etapa 1, antes do e-mail, com o divisor próprio', async () => {
    const { container } = renderRegister();
    const button = await screen.findByRole('button', {
      name: FAKE_BUTTON_LABEL,
    });
    const email = screen.getByLabelText('E-mail');
    expect(
      button.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.querySelector('.auth-divider')).toHaveTextContent(
      'ou crie a conta com seu e-mail',
    );
  });

  it('sai da tela ao passar para a etapa 2', async () => {
    const { ue, container } = renderRegister();
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL });
    await ue.type(screen.getByLabelText('E-mail'), 'nova@exemplo.com');
    await ue.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() =>
      expect(container.querySelector('.google-signin')).toBeNull(),
    );
  });

  it('conta nova ou já ligada: entra e vai ao início', async () => {
    fake.nextCredential = 'jwt-novo';
    googleLogin.mockResolvedValue({ data: USER } as never);
    const { ue } = renderRegister();
    await ue.click(
      await screen.findByRole('button', { name: FAKE_BUTTON_LABEL }),
    );
    expect(googleLogin).toHaveBeenCalledWith('jwt-novo');
    await waitFor(() => expect(completeLogin).toHaveBeenCalledWith(USER));
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('link_required: vai para Entrar com o e-mail e o link_token', async () => {
    googleLogin.mockResolvedValue({
      data: { code: 'link_required', email: 'a@b.co', link_token: 'tok' },
    } as never);
    const { ue } = renderRegister();
    await ue.click(
      await screen.findByRole('button', { name: FAKE_BUTTON_LABEL }),
    );
    const state = await screen.findByTestId('login-state');
    expect(JSON.parse(state.textContent!)).toEqual({
      googleLink: { email: 'a@b.co', link_token: 'tok' },
    });
    expect(completeLogin).not.toHaveBeenCalled();
  });

  it('2FA: vai para Entrar com o desafio', async () => {
    const challenge = { mfa_required: true, mfa_token: 'mfa-9' };
    googleLogin.mockResolvedValue({ data: challenge } as never);
    const { ue } = renderRegister();
    await ue.click(
      await screen.findByRole('button', { name: FAKE_BUTTON_LABEL }),
    );
    const state = await screen.findByTestId('login-state');
    expect(JSON.parse(state.textContent!)).toEqual({ mfaChallenge: challenge });
  });

  it('erro do servidor aparece num alerta, sem sair da etapa 1', async () => {
    googleLogin.mockRejectedValue(
      Object.assign(new Error('HTTP 400'), {
        response: {
          status: 400,
          data: {
            detail: 'Não foi possível entrar com o Google. Tente de novo.',
          },
        },
      }),
    );
    const { ue } = renderRegister();
    await ue.click(
      await screen.findByRole('button', { name: FAKE_BUTTON_LABEL }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível entrar com o Google. Tente de novo.',
    );
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
  });
});
