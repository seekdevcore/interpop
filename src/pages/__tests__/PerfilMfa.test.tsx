/**
 * Linha "Verificação em duas etapas" do /perfil (ADR-049, Fatia B).
 *
 * O gate é a resposta do /me: sem o campo `mfa` (backend ainda sem 2FA) a
 * linha fica como hoje, "Desativada" e "Em breve", com o botão sem ação.
 * Com `mfa`, a ativação tem o próprio fluxo, fora do "Salvar alterações":
 * senha atual → QR e primeiro código → códigos de recuperação.
 *
 * O QR vai num <img> com data URI. Injetar o SVG do servidor no DOM abriria
 * espaço para XSS se a resposta viesse adulterada.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import type { ApiUser, MfaStatus } from '@/services/authService';
import { authService } from '@/services/authService';
import { mfaService } from '@/services/mfaService';
import { useAuth } from '@/contexts/AuthContext';
import { formatDateShort } from '@/utils/formatDate';
import { Perfil } from '../Perfil';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/authService', () => ({
  authService: { updateProfile: vi.fn(), changePassword: vi.fn() },
}));
vi.mock('@/services/mfaService', () => ({
  mfaService: {
    setup: vi.fn(),
    confirm: vi.fn(),
    regenerateRecoveryCodes: vi.fn(),
    disable: vi.fn(),
    verifyLogin: vi.fn(),
  },
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

const CONFIRMED_AT = '2026-11-30T12:00:00Z';
const OFF: MfaStatus = { enabled: false, confirmed_at: null, required: false };
const ON: MfaStatus = {
  enabled: true,
  confirmed_at: CONFIRMED_AT,
  required: false,
};
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" data-qr="1"><rect width="1" height="1"/></svg>';
const SECRET = 'JBSWY3DPEHPK3PXP';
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

function makeUser(mfa?: MfaStatus): ApiUser {
  return {
    id: '1',
    username: 'ana',
    full_name: 'Ana Souza',
    first_name: 'Ana',
    last_name: 'Souza',
    email: 'ana@example.com',
    role: 'user',
    bio: '',
    avatar: null,
    avatar_initial: 'A',
    date_joined: '2026-01-15T12:00:00Z',
    is_banned: false,
    ...(mfa ? { mfa } : {}),
  };
}

const refreshUser = vi.fn().mockResolvedValue(undefined);

function setup(user: ApiUser) {
  vi.mocked(useAuth).mockReturnValue({
    currentUser: user,
    isLoading: false,
    isDev: false,
    isAdmin: false,
    canPublish: false,
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser,
    endSession: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  const ue = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={['/perfil']}>
      <Routes>
        <Route path="/perfil" element={<Perfil />} />
      </Routes>
    </MemoryRouter>,
  );
  const region = screen.getByRole('region', { name: 'Conta e segurança' });
  return { ue, region, ...utils };
}

function httpError(status: number, data: unknown = {}) {
  return Object.assign(new Error(`HTTP ${status}`), {
    response: { status, data },
  });
}

function mockSetupOk() {
  vi.mocked(mfaService.setup).mockResolvedValue({
    data: {
      otpauth_uri: `otpauth://totp/Interpop:ana%40example.com?secret=${SECRET}&issuer=Interpop`,
      qr_svg: SVG,
      secret: SECRET,
    },
  } as Awaited<ReturnType<typeof mfaService.setup>>);
}

function mockConfirmOk() {
  vi.mocked(mfaService.confirm).mockResolvedValue({
    data: { recovery_codes: CODES },
  } as Awaited<ReturnType<typeof mfaService.confirm>>);
}

type UE = ReturnType<typeof userEvent.setup>;

/** Passo 1: abre o painel e passa da senha. */
async function startActivation(ue: UE, region: HTMLElement) {
  await ue.click(within(region).getByRole('button', { name: 'Ativar' }));
  await ue.type(screen.getByLabelText('Senha atual'), 'SenhaForte!2026');
  await ue.click(screen.getByRole('button', { name: 'Continuar' }));
}

/** Passos 1 e 2: chega à lista de códigos. */
async function activateUntilCodes(ue: UE, region: HTMLElement) {
  mockSetupOk();
  mockConfirmOk();
  await startActivation(ue, region);
  await ue.type(await screen.findByLabelText('Código de 6 dígitos'), '123456');
  await ue.click(screen.getByRole('button', { name: 'Ativar' }));
  await screen.findByRole('heading', {
    name: 'Guarde os códigos de recuperação',
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:codes');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Perfil 2FA — gate pelo /me', () => {
  it('sem o campo mfa, a linha fica "Em breve" e nada chama a API', async () => {
    const { ue, region } = setup(makeUser());
    const ativar = within(region).getByRole('button', { name: 'Ativar' });
    expect(ativar).toHaveAttribute('aria-disabled', 'true');
    expect(ativar).toHaveAccessibleDescription(/^Em breve/);
    await ue.click(ativar);
    expect(screen.queryByLabelText('Senha atual')).not.toBeInTheDocument();
    expect(mfaService.setup).not.toHaveBeenCalled();
  });

  it('com mfa desativado, o botão "Ativar" funciona e não diz "Em breve"', () => {
    const { region } = setup(makeUser(OFF));
    expect(within(region).getByText('Desativada')).toBeInTheDocument();
    expect(within(region).queryByText(/Em breve/)).not.toBeInTheDocument();
    expect(
      within(region).getByRole('button', { name: 'Ativar' }),
    ).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('cargo com 2FA obrigatória avisa na linha desativada', () => {
    const { region } = setup(makeUser({ ...OFF, required: true }));
    expect(
      within(region).getByText(/Obrigatória para o seu cargo/),
    ).toBeInTheDocument();
  });
});

describe('Perfil 2FA — ativação', () => {
  it('passo 1: pede a senha atual com o foco no campo', async () => {
    const { ue, region } = setup(makeUser(OFF));
    await ue.click(within(region).getByRole('button', { name: 'Ativar' }));
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
    expect(screen.getByLabelText('Senha atual')).toHaveFocus();
    expect(
      within(region).queryByRole('button', { name: 'Ativar' }),
    ).not.toBeInTheDocument();
  });

  it('senha vazia não chama a API', async () => {
    const { ue, region } = setup(makeUser(OFF));
    await ue.click(within(region).getByRole('button', { name: 'Ativar' }));
    await ue.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Digite a sua senha atual.',
    );
    expect(screen.getByLabelText('Senha atual')).toHaveFocus();
    expect(mfaService.setup).not.toHaveBeenCalled();
  });

  it('senha errada: erro do servidor e foco de volta no campo', async () => {
    vi.mocked(mfaService.setup).mockRejectedValue(
      httpError(400, { current_password: ['Senha incorreta.'] }),
    );
    const { ue, region } = setup(makeUser(OFF));
    await startActivation(ue, region);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Senha incorreta.',
    );
    expect(screen.getByLabelText('Senha atual')).toHaveFocus();
  });

  it('passo 2: QR em <img>, chave em grupos de 4 e "Copiar chave"', async () => {
    mockSetupOk();
    const { ue, region, container } = setup(makeUser(OFF));
    await startActivation(ue, region);

    expect(mfaService.setup).toHaveBeenCalledWith({
      current_password: 'SenhaForte!2026',
    });
    const titulo = await screen.findByRole('heading', {
      name: 'Escaneie o QR com o app autenticador',
    });
    expect(titulo).toHaveFocus();
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();

    const qr = screen.getByRole('img', { name: /QR/ });
    expect(qr.tagName).toBe('IMG');
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(container.querySelector('[data-qr]')).toBeNull();
    // Os ícones (lucide) da região também usam <rect>; o que não pode
    // existir é SVG que não seja ícone, como o QR vindo do servidor.
    expect(container.querySelector('svg:not(.lucide) rect')).toBeNull();

    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument();
    await ue.click(screen.getByRole('button', { name: 'Copiar chave' }));
    expect(await navigator.clipboard.readText()).toBe(SECRET);
    expect(screen.getByText('Chave copiada.')).toBeInTheDocument();

    expect(
      screen.getByRole('link', { name: 'Abrir no app autenticador' }),
    ).toHaveAttribute('href', expect.stringMatching(/^otpauth:\/\//));
  });

  it('otpauth_uri fora do esquema otpauth:// não vira link', async () => {
    vi.mocked(mfaService.setup).mockResolvedValue({
      data: { otpauth_uri: 'javascript:alert(1)', qr_svg: SVG, secret: SECRET },
    } as Awaited<ReturnType<typeof mfaService.setup>>);
    const { ue, region } = setup(makeUser(OFF));
    await startActivation(ue, region);
    await screen.findByRole('img', { name: /QR/ });
    expect(
      screen.queryByRole('link', { name: 'Abrir no app autenticador' }),
    ).not.toBeInTheDocument();
  });

  it('código errado: erro em alert e foco no campo', async () => {
    mockSetupOk();
    vi.mocked(mfaService.confirm).mockRejectedValue(
      httpError(400, { code: ['Código inválido.'] }),
    );
    const { ue, region } = setup(makeUser(OFF));
    await startActivation(ue, region);
    await ue.type(
      await screen.findByLabelText('Código de 6 dígitos'),
      '000000',
    );
    await ue.click(screen.getByRole('button', { name: 'Ativar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Código inválido.',
    );
    expect(screen.getByLabelText('Código de 6 dígitos')).toHaveFocus();
  });

  it('passo 3: confirma com o código normalizado e mostra os 10 códigos', async () => {
    const { ue, region } = setup(makeUser(OFF));
    mockSetupOk();
    mockConfirmOk();
    await startActivation(ue, region);
    await ue.type(
      await screen.findByLabelText('Código de 6 dígitos'),
      '123-456',
    );
    await ue.click(screen.getByRole('button', { name: 'Ativar' }));

    expect(mfaService.confirm).toHaveBeenCalledWith('123456');
    expect(refreshUser).toHaveBeenCalled();
    const titulo = await screen.findByRole('heading', {
      name: 'Guarde os códigos de recuperação',
    });
    expect(titulo).toHaveFocus();
    expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();
    const lista = screen.getByRole('list', { name: 'Códigos de recuperação' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(10);
  });

  it('"Copiar" põe os 10 códigos na área de transferência', async () => {
    const { ue, region } = setup(makeUser(OFF));
    await activateUntilCodes(ue, region);
    await ue.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(await navigator.clipboard.readText()).toBe(CODES.join('\n'));
    expect(screen.getByText('Códigos copiados.')).toBeInTheDocument();
  });

  it('"Baixar .txt" baixa um arquivo de texto com os códigos', async () => {
    // Sem navegação no jsdom; o link clicado vem de mock.contexts.
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    const { ue, region } = setup(makeUser(OFF));
    await activateUntilCodes(ue, region);
    await ue.click(screen.getByRole('button', { name: 'Baixar .txt' }));

    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toMatch(/^text\/plain/);
    expect(click).toHaveBeenCalledTimes(1);
    const clicked = click.mock.contexts[0] as HTMLAnchorElement;
    expect(clicked.download).toBe('interpop-codigos-de-recuperacao.txt');
    expect(clicked.href).toBe('blob:codes');
  });

  it('"Concluir" só vale depois de "Guardei os códigos"; fecha e avisa', async () => {
    const { ue, region } = setup(makeUser(OFF));
    await activateUntilCodes(ue, region);

    const concluir = screen.getByRole('button', { name: 'Concluir' });
    expect(concluir).toHaveAttribute('aria-disabled', 'true');
    await ue.click(concluir);
    expect(screen.getByRole('alert')).toHaveTextContent('Guardei os códigos');
    expect(screen.getByLabelText('Guardei os códigos')).toHaveFocus();
    expect(
      screen.getByRole('list', { name: 'Códigos de recuperação' }),
    ).toBeInTheDocument();

    await ue.click(screen.getByLabelText('Guardei os códigos'));
    await ue.click(concluir);
    expect(
      screen.queryByRole('list', { name: 'Códigos de recuperação' }),
    ).not.toBeInTheDocument();
    expect(within(region).getByText(/^Ativada/)).toBeInTheDocument();
    expect(
      within(region).getByText('Verificação em duas etapas ativada.'),
    ).toBeInTheDocument();
    expect(
      within(region).getByRole('button', { name: 'Gerar novos códigos' }),
    ).toHaveFocus();
  });

  it('"Cancelar" fecha o painel e devolve o foco ao "Ativar"', async () => {
    mockSetupOk();
    const { ue, region } = setup(makeUser(OFF));
    await startActivation(ue, region);
    await screen.findByRole('img', { name: /QR/ });
    await ue.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('img', { name: /QR/ })).not.toBeInTheDocument();
    expect(
      within(region).getByRole('button', { name: 'Ativar' }),
    ).toHaveFocus();
  });

  it('a ativação não mexe no "Salvar alterações"', async () => {
    const { ue, region } = setup(makeUser(OFF));
    await activateUntilCodes(ue, region);
    expect(
      screen.getByRole('button', { name: 'Salvar alterações' }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(authService.updateProfile).not.toHaveBeenCalled();
  });
});

describe('Perfil 2FA — ativada', () => {
  it('mostra "Ativada desde" com a data curta e as duas ações', () => {
    const { region } = setup(makeUser(ON));
    expect(
      within(region).getByText(
        `Ativada desde ${formatDateShort(CONFIRMED_AT)}`,
      ),
    ).toBeInTheDocument();
    expect(
      within(region).getByRole('button', { name: 'Gerar novos códigos' }),
    ).toBeInTheDocument();
    expect(
      within(region).getByRole('button', { name: 'Desativar' }),
    ).toBeInTheDocument();
  });

  it('obrigatória para o cargo: sem "Desativar", com o aviso', () => {
    const { region } = setup(makeUser({ ...ON, required: true }));
    expect(
      within(region).queryByRole('button', { name: 'Desativar' }),
    ).not.toBeInTheDocument();
    expect(
      within(region).getByText(/Obrigatória para o seu cargo/),
    ).toBeInTheDocument();
  });

  it('"Desativar" pede senha e código, e volta a "Desativada"', async () => {
    vi.mocked(mfaService.disable).mockResolvedValue(
      {} as Awaited<ReturnType<typeof mfaService.disable>>,
    );
    const { ue, region } = setup(makeUser(ON));
    await ue.click(within(region).getByRole('button', { name: 'Desativar' }));
    const form = screen.getByRole('form', {
      name: 'Desativar a verificação em duas etapas',
    });
    expect(within(form).getByLabelText('Senha atual')).toHaveFocus();
    await ue.type(
      within(form).getByLabelText('Senha atual'),
      'SenhaForte!2026',
    );
    await ue.type(
      within(form).getByLabelText('Código de 6 dígitos'),
      '123 456',
    );
    await ue.click(within(form).getByRole('button', { name: 'Desativar' }));

    expect(mfaService.disable).toHaveBeenCalledWith(
      'SenhaForte!2026',
      '123456',
    );
    expect(refreshUser).toHaveBeenCalled();
    expect(await within(region).findByText('Desativada')).toBeInTheDocument();
    expect(
      within(region).getByText('Verificação em duas etapas desativada.'),
    ).toBeInTheDocument();
    expect(
      within(region).getByRole('button', { name: 'Ativar' }),
    ).toHaveFocus();
  });

  it('"Desativar" com código curto não chama a API', async () => {
    const { ue, region } = setup(makeUser(ON));
    await ue.click(within(region).getByRole('button', { name: 'Desativar' }));
    const form = screen.getByRole('form', {
      name: 'Desativar a verificação em duas etapas',
    });
    await ue.type(within(form).getByLabelText('Senha atual'), 'x');
    await ue.type(within(form).getByLabelText('Código de 6 dígitos'), '12');
    await ue.click(within(form).getByRole('button', { name: 'Desativar' }));
    expect(within(form).getByRole('alert')).toHaveTextContent(
      'Digite os 6 números do código.',
    );
    expect(within(form).getByLabelText('Código de 6 dígitos')).toHaveFocus();
    expect(mfaService.disable).not.toHaveBeenCalled();
  });

  it('aceita código de recuperação para desativar', async () => {
    vi.mocked(mfaService.disable).mockResolvedValue(
      {} as Awaited<ReturnType<typeof mfaService.disable>>,
    );
    const { ue, region } = setup(makeUser(ON));
    await ue.click(within(region).getByRole('button', { name: 'Desativar' }));
    const form = screen.getByRole('form', {
      name: 'Desativar a verificação em duas etapas',
    });
    await ue.type(within(form).getByLabelText('Senha atual'), 'x');
    await ue.click(
      within(form).getByRole('button', {
        name: 'Usar um código de recuperação',
      }),
    );
    await ue.type(
      within(form).getByLabelText('Código de recuperação'),
      'AAAA-1111',
    );
    await ue.click(within(form).getByRole('button', { name: 'Desativar' }));
    expect(mfaService.disable).toHaveBeenCalledWith('x', 'aaaa1111');
  });

  it('"Cancelar" no desativar devolve o foco ao "Desativar"', async () => {
    const { ue, region } = setup(makeUser(ON));
    await ue.click(within(region).getByRole('button', { name: 'Desativar' }));
    await ue.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(
      within(region).getByRole('button', { name: 'Desativar' }),
    ).toHaveFocus();
  });

  it('"Gerar novos códigos" pede senha e código e mostra a nova lista', async () => {
    vi.mocked(mfaService.regenerateRecoveryCodes).mockResolvedValue({
      data: { recovery_codes: CODES },
    } as Awaited<ReturnType<typeof mfaService.regenerateRecoveryCodes>>);
    const { ue, region } = setup(makeUser({ ...ON, required: true }));
    await ue.click(
      within(region).getByRole('button', { name: 'Gerar novos códigos' }),
    );
    const form = screen.getByRole('form', { name: 'Gerar novos códigos' });
    expect(
      within(form).getByText('Os códigos antigos deixam de valer.'),
    ).toBeInTheDocument();
    await ue.type(
      within(form).getByLabelText('Senha atual'),
      'SenhaForte!2026',
    );
    await ue.type(within(form).getByLabelText('Código de 6 dígitos'), '654321');
    await ue.click(within(form).getByRole('button', { name: 'Gerar códigos' }));

    expect(mfaService.regenerateRecoveryCodes).toHaveBeenCalledWith(
      'SenhaForte!2026',
      '654321',
    );
    const titulo = await screen.findByRole('heading', {
      name: 'Guarde os códigos de recuperação',
    });
    expect(titulo).toHaveFocus();
    await ue.click(screen.getByLabelText('Guardei os códigos'));
    await ue.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(
      within(region).getByRole('button', { name: 'Gerar novos códigos' }),
    ).toHaveFocus();
    expect(
      within(region).getByText(
        'Novos códigos gerados. Os antigos deixaram de valer.',
      ),
    ).toBeInTheDocument();
  });

  it('erro de senha no "Gerar novos códigos" põe o foco na senha', async () => {
    vi.mocked(mfaService.regenerateRecoveryCodes).mockRejectedValue(
      httpError(400, { current_password: ['Senha incorreta.'] }),
    );
    const { ue, region } = setup(makeUser(ON));
    await ue.click(
      within(region).getByRole('button', { name: 'Gerar novos códigos' }),
    );
    const form = screen.getByRole('form', { name: 'Gerar novos códigos' });
    await ue.type(within(form).getByLabelText('Senha atual'), 'errada');
    await ue.type(within(form).getByLabelText('Código de 6 dígitos'), '654321');
    await ue.click(within(form).getByRole('button', { name: 'Gerar códigos' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Senha incorreta.',
    );
    expect(within(form).getByLabelText('Senha atual')).toHaveFocus();
  });
});

describe('Perfil 2FA — acessibilidade (axe)', () => {
  it('linha desativada e passo 1', async () => {
    const { ue, region, container } = setup(makeUser(OFF));
    expect(await axe(container)).toHaveNoViolations();
    await ue.click(within(region).getByRole('button', { name: 'Ativar' }));
    expect(await axe(container)).toHaveNoViolations();
  });

  it('passo 2 (QR) e passo 3 (códigos)', async () => {
    mockSetupOk();
    mockConfirmOk();
    const { ue, region, container } = setup(makeUser(OFF));
    await startActivation(ue, region);
    await screen.findByRole('img', { name: /QR/ });
    expect(await axe(container)).toHaveNoViolations();
    await ue.type(screen.getByLabelText('Código de 6 dígitos'), '123456');
    await ue.click(screen.getByRole('button', { name: 'Ativar' }));
    await screen.findByRole('heading', {
      name: 'Guarde os códigos de recuperação',
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('linha ativada, e com o desativar aberto', async () => {
    const { ue, region, container } = setup(makeUser(ON));
    expect(await axe(container)).toHaveNoViolations();
    await ue.click(within(region).getByRole('button', { name: 'Desativar' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
