/**
 * Login em duas etapas (ADR-049, Fatia B).
 *
 * A segunda etapa só aparece se a resposta do login trouxer `mfa_required`
 * ou `mfa_setup_required`. Sem isso o login segue igual a hoje: é o que
 * deixa o front ir ao ar antes do backend sem fingir proteção.
 *
 * Campo do código: um só, `inputmode="numeric"` e
 * `autocomplete="one-time-code"`, aceitando colar "123 456" ou "123-456"
 * (WCAG 3.3.8). Erros em `role="alert"`, com o foco de volta no campo.
 *
 * Depois de um `findBy*`, confira com `waitFor` o que vem de um `useEffect`
 * (foco, pedido do QR): o elemento pode aparecer antes de o efeito rodar, e
 * a checagem direta falha de vez em quando no CI.
 */
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import { useAuth } from '@/contexts/AuthContext';
import type { ApiUser, MfaChallenge } from '@/services/authService';
import { mfaService } from '@/services/mfaService';
import { Login } from '../Login';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/mfaService', () => ({
  mfaService: { verifyLogin: vi.fn(), setup: vi.fn(), confirm: vi.fn() },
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
      <h1>{heading}</h1>
      <p>{subheading}</p>
      {children}
    </main>
  ),
}));

const login = vi.fn();
const completeLogin = vi.fn();
vi.mocked(useAuth).mockReturnValue({
  login,
  completeLogin,
} as unknown as ReturnType<typeof useAuth>);

const USER = { id: '1', first_name: 'Ana', role: 'editor' } as ApiUser;
const EXPIRED =
  'O tempo para digitar o código acabou ou houve tentativas demais. Entre com a senha de novo.';
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" data-qr="1"><rect width="1" height="1"/></svg>';
const CODES = [
  'aaaa1111',
  'bbbb2222',
  'cccc3333',
  'dddd4444',
  'eeee5555',
  'ffff6666',
  'gggg7777',
  'hhhh8888',
  'iiii9999',
  'jjjj0000',
];

function httpError(status: number, data: unknown = {}) {
  return Object.assign(new Error(`HTTP ${status}`), {
    response: { status, data },
  });
}

function renderLogin() {
  const ue = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<p data-testid="home">home</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { ue, ...utils };
}

async function signIn(
  challenge: MfaChallenge | null,
  ue: ReturnType<typeof userEvent.setup>,
) {
  login.mockResolvedValueOnce(challenge);
  await ue.type(screen.getByLabelText('E-mail'), 'ana@example.com');
  await ue.type(screen.getByLabelText('Senha'), 'SenhaForte!2026');
  await ue.click(screen.getByRole('button', { name: 'Entrar' }));
}

const codeField = () => screen.getByLabelText('Código de 6 dígitos');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Login — sem 2FA (regressão)', () => {
  it('resposta normal entra direto, sem segunda etapa', async () => {
    const { ue } = renderLogin();
    await signIn(null, ue);
    expect(await screen.findByTestId('home')).toBeInTheDocument();
    expect(login).toHaveBeenCalledWith(
      'ana@example.com',
      'SenhaForte!2026',
      false,
    );
    expect(mfaService.verifyLogin).not.toHaveBeenCalled();
    expect(mfaService.setup).not.toHaveBeenCalled();
  });
});

describe('Login — segunda etapa (mfa_required)', () => {
  const CHALLENGE: MfaChallenge = { mfa_required: true, mfa_token: 'tok' };

  it('mostra o título e põe o foco no campo do código', async () => {
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Digite o código do app autenticador',
      }),
    ).toBeInTheDocument();
    const field = codeField();
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveAttribute('inputmode', 'numeric');
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument();
  });

  it.each(['123 456', '123-456'])(
    'aceita colar "%s" e manda só os números',
    async (pasted) => {
      vi.mocked(mfaService.verifyLogin).mockResolvedValue({
        data: USER,
      } as Awaited<ReturnType<typeof mfaService.verifyLogin>>);
      const { ue } = renderLogin();
      await signIn(CHALLENGE, ue);
      await ue.click(await screen.findByLabelText('Código de 6 dígitos'));
      await ue.paste(pasted);
      expect(codeField()).toHaveValue(pasted);
      await ue.click(screen.getByRole('button', { name: 'Confirmar' }));
      expect(mfaService.verifyLogin).toHaveBeenCalledWith('tok', '123456');
    },
  );

  it('código certo completa o login e vai para a home', async () => {
    vi.mocked(mfaService.verifyLogin).mockResolvedValue({
      data: USER,
    } as Awaited<ReturnType<typeof mfaService.verifyLogin>>);
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    await ue.type(
      await screen.findByLabelText('Código de 6 dígitos'),
      '654321',
    );
    await ue.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByTestId('home')).toBeInTheDocument();
    expect(completeLogin).toHaveBeenCalledWith(USER);
  });

  /*
   * "Lembrar de mim" com 2FA (Fatia 3): a escolha vai no corpo do login,
   * junto da senha. O servidor a guarda no `mfa_token` assinado (contrato do
   * ADR-049) e a usa quando grava os cookies, no fim da segunda etapa. Por
   * isso a verificação do código não repete o campo.
   */
  it('"Lembrar de mim" marcado vai no login; o código só leva token e código', async () => {
    vi.mocked(mfaService.verifyLogin).mockResolvedValue({
      data: USER,
    } as Awaited<ReturnType<typeof mfaService.verifyLogin>>);
    const { ue } = renderLogin();
    await ue.click(screen.getByRole('checkbox', { name: 'Lembrar de mim' }));
    await signIn(CHALLENGE, ue);
    expect(login).toHaveBeenCalledWith(
      'ana@example.com',
      'SenhaForte!2026',
      true,
    );
    await ue.type(
      await screen.findByLabelText('Código de 6 dígitos'),
      '654321',
    );
    await ue.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByTestId('home')).toBeInTheDocument();
    expect(mfaService.verifyLogin).toHaveBeenCalledWith('tok', '654321');
  });

  it('voltar do código para a senha mantém a caixa como estava', async () => {
    const { ue } = renderLogin();
    await ue.click(screen.getByRole('checkbox', { name: 'Lembrar de mim' }));
    await signIn(CHALLENGE, ue);
    await screen.findByLabelText('Código de 6 dígitos');
    await ue.click(screen.getByRole('button', { name: /voltar/i }));
    expect(
      await screen.findByRole('checkbox', { name: 'Lembrar de mim' }),
    ).toBeChecked();
  });

  it('menos de 6 números: erro sem chamar a API, foco no campo', async () => {
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    await ue.type(await screen.findByLabelText('Código de 6 dígitos'), '12345');
    await ue.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Digite os 6 números do código.',
    );
    expect(codeField()).toHaveFocus();
    expect(mfaService.verifyLogin).not.toHaveBeenCalled();
  });

  it('código errado (400): erro em alert e foco de volta no campo', async () => {
    vi.mocked(mfaService.verifyLogin).mockRejectedValue(
      httpError(400, { code: ['Código inválido.'] }),
    );
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    await ue.type(
      await screen.findByLabelText('Código de 6 dígitos'),
      '000000',
    );
    await ue.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Código inválido.',
    );
    expect(codeField()).toHaveFocus();
    expect(completeLogin).not.toHaveBeenCalled();
  });

  it('"Usar um código de recuperação" troca o campo, e volta', async () => {
    vi.mocked(mfaService.verifyLogin).mockResolvedValue({
      data: USER,
    } as Awaited<ReturnType<typeof mfaService.verifyLogin>>);
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    await ue.click(
      await screen.findByRole('button', {
        name: 'Usar um código de recuperação',
      }),
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Digite um código de recuperação',
      }),
    ).toBeInTheDocument();
    const field = screen.getByLabelText('Código de recuperação');
    expect(field).toHaveFocus();
    expect(field).not.toHaveAttribute('inputmode', 'numeric');
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull();

    await ue.type(field, 'ABCD-efgh');
    await ue.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(mfaService.verifyLogin).toHaveBeenCalledWith('tok', 'abcdefgh');
  });

  it('volta do código de recuperação para o código do app', async () => {
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    await ue.click(
      await screen.findByRole('button', {
        name: 'Usar um código de recuperação',
      }),
    );
    await ue.click(
      screen.getByRole('button', { name: 'Usar o código do app' }),
    );
    expect(codeField()).toHaveFocus();
  });

  it('401 (token vencido ou 5 erros) volta para a senha com aviso', async () => {
    vi.mocked(mfaService.verifyLogin).mockRejectedValue(httpError(401));
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    await ue.type(
      await screen.findByLabelText('Código de 6 dígitos'),
      '111111',
    );
    await ue.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(EXPIRED);
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@example.com');
    const senha = screen.getByLabelText('Senha');
    expect(senha).toHaveValue('');
    await waitFor(() => expect(senha).toHaveFocus());
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull();
  });

  it('"Voltar para a senha" volta ao formulário com o e-mail', async () => {
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    await ue.click(
      await screen.findByRole('button', { name: 'Voltar para a senha' }),
    );
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@example.com');
    expect(screen.getByLabelText('Senha')).toHaveFocus();
  });
});

describe('Login — cadastro forçado (mfa_setup_required)', () => {
  const CHALLENGE: MfaChallenge = {
    mfa_setup_required: true,
    mfa_token: 'tok',
  };

  function mockSetup() {
    vi.mocked(mfaService.setup).mockResolvedValue({
      data: {
        otpauth_uri:
          'otpauth://totp/Interpop:ana%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Interpop',
        qr_svg: SVG,
        secret: 'JBSWY3DPEHPK3PXP',
      },
    } as Awaited<ReturnType<typeof mfaService.setup>>);
  }

  it('pede o QR com o mfa_token e mostra QR em <img>, sem SVG no DOM', async () => {
    mockSetup();
    const { ue, container } = renderLogin();
    await signIn(CHALLENGE, ue);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Ative a verificação em duas etapas',
      }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(mfaService.setup).toHaveBeenCalledWith({ mfa_token: 'tok' }),
    );

    const qr = await screen.findByRole('img', { name: /QR/ });
    expect(qr.tagName).toBe('IMG');
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(container.querySelector('[data-qr]')).toBeNull();
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument();
  });

  it('confirma o código, mostra os códigos e só entra depois de "Guardei"', async () => {
    mockSetup();
    vi.mocked(mfaService.confirm).mockResolvedValue({
      data: { recovery_codes: CODES, user: USER },
    } as Awaited<ReturnType<typeof mfaService.confirm>>);
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);

    await ue.type(
      await screen.findByLabelText('Código de 6 dígitos'),
      '123 456',
    );
    await ue.click(screen.getByRole('button', { name: 'Ativar' }));
    expect(mfaService.confirm).toHaveBeenCalledWith('123456', 'tok');

    const titulo = await screen.findByRole('heading', {
      name: 'Guarde os códigos de recuperação',
    });
    await waitFor(() => expect(titulo).toHaveFocus());
    const lista = screen.getByRole('list', { name: 'Códigos de recuperação' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(10);

    const concluir = screen.getByRole('button', { name: 'Concluir' });
    expect(concluir).toHaveAttribute('aria-disabled', 'true');
    await ue.click(concluir);
    expect(screen.getByRole('alert')).toHaveTextContent('Guardei os códigos');
    expect(screen.getByLabelText('Guardei os códigos')).toHaveFocus();
    expect(completeLogin).not.toHaveBeenCalled();

    await ue.click(screen.getByLabelText('Guardei os códigos'));
    expect(concluir).toHaveAttribute('aria-disabled', 'false');
    await ue.click(concluir);
    expect(completeLogin).toHaveBeenCalledWith(USER);
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  it('token vencido no setup volta para a senha com aviso', async () => {
    vi.mocked(mfaService.setup).mockRejectedValue(httpError(401));
    const { ue } = renderLogin();
    await signIn(CHALLENGE, ue);
    expect(await screen.findByRole('alert')).toHaveTextContent(EXPIRED);
    await waitFor(() => expect(screen.getByLabelText('Senha')).toHaveFocus());
  });
});

describe('Login 2FA — acessibilidade (axe)', () => {
  it('segunda etapa, código do app e código de recuperação', async () => {
    const { ue, container } = renderLogin();
    await signIn({ mfa_required: true, mfa_token: 'tok' }, ue);
    await screen.findByLabelText('Código de 6 dígitos');
    expect(await axe(container)).toHaveNoViolations();
    await ue.click(
      screen.getByRole('button', { name: 'Usar um código de recuperação' }),
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('cadastro forçado: QR e códigos', async () => {
    vi.mocked(mfaService.setup).mockResolvedValue({
      data: {
        otpauth_uri: 'otpauth://totp/Interpop:ana?secret=JBSWY3DPEHPK3PXP',
        qr_svg: SVG,
        secret: 'JBSWY3DPEHPK3PXP',
      },
    } as Awaited<ReturnType<typeof mfaService.setup>>);
    vi.mocked(mfaService.confirm).mockResolvedValue({
      data: { recovery_codes: CODES, user: USER },
    } as Awaited<ReturnType<typeof mfaService.confirm>>);
    const { ue, container } = renderLogin();
    await signIn({ mfa_setup_required: true, mfa_token: 'tok' }, ue);
    await screen.findByRole('img', { name: /QR/ });
    expect(await axe(container)).toHaveNoViolations();

    await ue.type(screen.getByLabelText('Código de 6 dígitos'), '123456');
    await ue.click(screen.getByRole('button', { name: 'Ativar' }));
    await screen.findByRole('heading', {
      name: 'Guarde os códigos de recuperação',
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});
