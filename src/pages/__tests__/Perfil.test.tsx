/**
 * Página /perfil depois da reorganização (Figma "Interpop — Perfil
 * (redesign)", frames 3:47, 3:145 e 3:270).
 *
 * Estrutura: cartão de identidade (foto, nome, @, cargo, data de entrada),
 * "Perfil público" (o que os outros veem) e "Conta e segurança" (e-mail e
 * senha, só o dono vê).
 *
 * "Salvar alterações" fica numa barra depois dos três cartões e salva, num
 * envio só, o perfil público e a foto. A senha tem o próprio fluxo.
 *
 * Regressões cobertas:
 *   - O e-mail aparecia vazio (o backend não mandava; ver test_me_email.py).
 *   - Depois de trocar a senha a página dizia "Sessão atual continua
 *     válida", mas o backend encerra todas as sessões. Agora a página
 *     encerra a sessão no front e leva ao login com um aviso.
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import type { ApiUser } from '@/services/authService';
import { authService } from '@/services/authService';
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
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

const NOTICE = 'Senha alterada. Entre de novo com a nova senha.';

function makeUser(overrides: Partial<ApiUser> = {}): ApiUser {
  return {
    id: '1',
    username: 'ana',
    full_name: 'Ana Souza',
    first_name: 'Ana',
    last_name: 'Souza',
    email: 'ana@example.com',
    role: 'admin',
    bio: '',
    avatar: null,
    avatar_initial: 'A',
    date_joined: '2026-01-15T12:00:00Z',
    is_banned: false,
    ...overrides,
  };
}

// Estado mutável: endSession() zera o usuário, como o AuthContext real.
let state: { currentUser: ApiUser | null };
const endSession = vi.fn(() => {
  state.currentUser = null;
});
const refreshUser = vi.fn().mockResolvedValue(undefined);

function LoginProbe() {
  const location = useLocation();
  const notice = (location.state as { notice?: string } | null)?.notice;
  return <p data-testid="login-page">{notice ?? 'sem aviso'}</p>;
}

function setup(user: ApiUser = makeUser()) {
  state = { currentUser: user };
  vi.mocked(useAuth).mockImplementation(
    () =>
      ({
        currentUser: state.currentUser,
        isLoading: false,
        isDev: state.currentUser?.role === 'dev',
        isAdmin: ['dev', 'admin'].includes(state.currentUser?.role ?? ''),
        canPublish: state.currentUser?.role !== 'user',
        login: vi.fn(),
        logout: vi.fn(),
        refreshUser,
        endSession,
      }) as unknown as ReturnType<typeof useAuth>,
  );
  const ue = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={['/perfil']}>
      <Routes>
        <Route path="/perfil" element={<Perfil />} />
        <Route path="/login" element={<LoginProbe />} />
      </Routes>
    </MemoryRouter>,
  );
  return { ue, ...utils };
}

function saveButton() {
  return screen.getByRole('button', { name: 'Salvar alterações' });
}

function foto(bytes = 1) {
  return new File([new Uint8Array(bytes)], 'foto.png', { type: 'image/png' });
}

function ok(user: ApiUser) {
  return { data: user } as Awaited<
    ReturnType<typeof authService.updateProfile>
  >;
}

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});

describe('Perfil — cartão de identidade', () => {
  it('mostra nome, @usuário, selo do cargo e data de entrada', () => {
    setup();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Meu perfil' }),
    ).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    expect(within(card).getByText('@ana')).toBeInTheDocument();
    expect(within(card).getByText('Admin')).toBeInTheDocument();
    expect(
      within(card).getByText(
        `Membro desde ${formatDateShort('2026-01-15T12:00:00Z')}`,
      ),
    ).toBeInTheDocument();
  });

  it('leitor comum fica sem selo, como no menu do usuário', () => {
    setup(makeUser({ role: 'user' }));
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    expect(within(card).queryByText('Leitor')).not.toBeInTheDocument();
  });

  it('a dica da foto informa formatos e o limite de 15 MB', () => {
    setup();
    expect(
      screen.getByRole('button', { name: 'Trocar foto' }),
    ).toHaveAccessibleDescription('JPG, PNG ou WebP · até 15 MB');
  });

  it('ao escolher uma foto, mostra a prévia e aponta para o salvar no fim', async () => {
    const { ue } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    await ue.upload(within(card).getByLabelText('Escolher nova foto'), foto());

    expect(within(card).getByRole('status')).toHaveTextContent(
      'Prévia da nova foto. Salve as alterações no fim da página.',
    );
    expect(
      within(card).getByRole('button', { name: 'Desfazer' }),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole('button', { name: 'Trocar foto' }),
    ).toHaveFocus();
    expect(saveButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('"Desfazer" volta à foto atual e não deixa nada para salvar', async () => {
    const { ue } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    await ue.upload(within(card).getByLabelText('Escolher nova foto'), foto());
    await ue.click(within(card).getByRole('button', { name: 'Desfazer' }));

    expect(
      within(card).queryByRole('button', { name: 'Desfazer' }),
    ).not.toBeInTheDocument();
    expect(
      within(card).getByRole('button', { name: 'Trocar foto' }),
    ).toHaveFocus();
    expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('recusa foto acima de 15 MB com mensagem de erro', async () => {
    const { ue } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    await ue.upload(
      within(card).getByLabelText('Escolher nova foto'),
      foto(15 * 1024 * 1024 + 1),
    );
    expect(within(card).getByRole('alert')).toHaveTextContent(/15 MB/);
    expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('aceita foto de 3 MB (o limite antigo era 2 MB)', async () => {
    const { ue } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    await ue.upload(
      within(card).getByLabelText('Escolher nova foto'),
      foto(3 * 1024 * 1024),
    );
    expect(within(card).queryByRole('alert')).not.toBeInTheDocument();
    expect(
      within(card).getByRole('button', { name: 'Desfazer' }),
    ).toBeInTheDocument();
  });
});

describe('Perfil — perfil público', () => {
  it('liga a dica do @usuário e o contador da bio aos campos', async () => {
    const { ue } = setup();
    const username = screen.getByLabelText('Nome de usuário');
    expect(username).toHaveValue('ana');
    expect(username).toHaveAccessibleDescription(/Único no Interpop/);

    const bio = screen.getByLabelText(/Bio/);
    expect(bio).toHaveAccessibleDescription('0 / 500');
    await ue.type(bio, 'Oi');
    expect(bio).toHaveAccessibleDescription('2 / 500');
  });
});

describe('Perfil — salvar alterações (fim da página)', () => {
  it('fica no fim da página, depois de todos os cartões', () => {
    setup();
    const save = saveButton();
    const conta = screen.getByRole('region', { name: 'Conta e segurança' });
    const form = screen.getByRole('form', { name: 'Perfil público' });

    expect(conta).not.toContainElement(save);
    expect(form).not.toContainElement(save);
    expect(
      conta.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('só habilita com mudança, e o status descreve o botão', async () => {
    const { ue } = setup();
    const save = saveButton();
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveAccessibleDescription('Nenhuma alteração para salvar');

    await ue.type(screen.getByLabelText(/Bio/), 'Oi');
    expect(save).toHaveAttribute('aria-disabled', 'false');
    expect(save).toHaveAccessibleDescription('Alterações não salvas');
  });

  it('sem mudança, clicar não chama a API', async () => {
    const { ue } = setup();
    await ue.click(saveButton());
    expect(authService.updateProfile).not.toHaveBeenCalled();
  });

  it('salva os dados aparados, mantém o foco no botão e volta ao estado salvo', async () => {
    vi.mocked(authService.updateProfile).mockResolvedValue(
      ok(makeUser({ bio: 'Leio sobre K-pop.' })),
    );
    const { ue } = setup();

    await ue.type(screen.getByLabelText(/Bio/), '  Leio sobre K-pop.  ');
    await ue.click(saveButton());

    expect(authService.updateProfile).toHaveBeenCalledTimes(1);
    expect(authService.updateProfile).toHaveBeenCalledWith({
      username: 'ana',
      first_name: 'Ana',
      last_name: 'Souza',
      bio: 'Leio sobre K-pop.',
    });
    expect(refreshUser).toHaveBeenCalled();
    const save = saveButton();
    expect(save).toHaveAccessibleDescription('Alterações salvas.');
    expect(save).toHaveAttribute('aria-disabled', 'true');
    // Botão desabilitado de verdade tiraria o foco (WCAG 2.4.3).
    expect(save).toHaveFocus();
  });

  it('só a foto mudou: envia só a foto', async () => {
    vi.mocked(authService.updateProfile).mockResolvedValue(ok(makeUser()));
    const { ue } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    const file = foto();
    await ue.upload(within(card).getByLabelText('Escolher nova foto'), file);
    await ue.click(saveButton());

    expect(authService.updateProfile).toHaveBeenCalledWith({ avatar: file });
    expect(refreshUser).toHaveBeenCalled();
    expect(
      within(card).queryByRole('button', { name: 'Desfazer' }),
    ).not.toBeInTheDocument();
    expect(saveButton()).toHaveAccessibleDescription('Alterações salvas.');
  });

  it('foto e dados mudaram: um envio só, com tudo junto', async () => {
    vi.mocked(authService.updateProfile).mockResolvedValue(
      ok(makeUser({ bio: 'Oi' })),
    );
    const { ue } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    const file = foto();
    await ue.upload(within(card).getByLabelText('Escolher nova foto'), file);
    await ue.type(screen.getByLabelText(/Bio/), 'Oi');
    await ue.click(saveButton());

    expect(authService.updateProfile).toHaveBeenCalledTimes(1);
    expect(authService.updateProfile).toHaveBeenCalledWith({
      username: 'ana',
      first_name: 'Ana',
      last_name: 'Souza',
      bio: 'Oi',
      avatar: file,
    });
  });

  it('erro do servidor aparece junto do botão e mantém as alterações', async () => {
    vi.mocked(authService.updateProfile).mockRejectedValue({
      response: {
        status: 400,
        data: { avatar: ['Envie uma imagem JPG, PNG ou WebP.'] },
      },
    });
    const { ue } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    await ue.upload(within(card).getByLabelText('Escolher nova foto'), foto());
    await ue.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Envie uma imagem JPG, PNG ou WebP.',
    );
    expect(saveButton()).toHaveAccessibleDescription('Alterações não salvas');
    expect(
      within(card).getByRole('button', { name: 'Desfazer' }),
    ).toBeInTheDocument();
  });

  it('413 do servidor vira mensagem clara, sem o HTML do proxy', async () => {
    vi.mocked(authService.updateProfile).mockRejectedValue({
      response: {
        status: 413,
        data: '<html><head><title>413 Request Entity Too Large</title></head></html>',
      },
    });
    const { ue } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    await ue.upload(within(card).getByLabelText('Escolher nova foto'), foto());
    await ue.click(saveButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/15 MB/);
    expect(alert).not.toHaveTextContent(/html/i);
  });

  it('depois de salvar, a barra fica presa até o próximo clique ou tecla', async () => {
    // Soltar a barra assim que a API responde mexe no layout sem ação do
    // usuário (conta no CLS) e tira "Alterações salvas." da vista.
    vi.mocked(authService.updateProfile).mockResolvedValue(
      ok(makeUser({ bio: 'Oi' })),
    );
    const { ue } = setup();
    const bar = saveButton().closest('.perfil-salvar');
    expect(bar).not.toHaveClass('perfil-salvar--fixa');

    await ue.type(screen.getByLabelText(/Bio/), 'Oi');
    expect(bar).toHaveClass('perfil-salvar--fixa');

    await ue.click(saveButton());
    expect(saveButton()).toHaveAccessibleDescription('Alterações salvas.');
    expect(bar).toHaveClass('perfil-salvar--fixa');

    await ue.keyboard('{Shift}');
    expect(bar).not.toHaveClass('perfil-salvar--fixa');
  });
});

describe('Perfil — conta e segurança', () => {
  it('mostra o e-mail da conta', () => {
    setup();
    const region = screen.getByRole('region', { name: 'Conta e segurança' });
    expect(within(region).getByText('ana@example.com')).toBeInTheDocument();
  });

  it('"Alterar senha" abre os campos e leva o foco à senha atual', async () => {
    const { ue } = setup();
    expect(screen.queryByLabelText('Senha atual')).not.toBeInTheDocument();

    await ue.click(screen.getByRole('button', { name: 'Alterar senha' }));
    expect(screen.getByLabelText('Senha atual')).toHaveFocus();
    expect(screen.getByLabelText('Nova senha')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirmar nova senha')).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: 'Requisitos da senha' }),
    ).toBeInTheDocument();
  });

  it('"Cancelar" fecha os campos e devolve o foco ao botão', async () => {
    const { ue } = setup();
    await ue.click(screen.getByRole('button', { name: 'Alterar senha' }));
    const panel = screen.getByRole('form', { name: 'Alterar senha' });
    await ue.click(within(panel).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Senha atual')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alterar senha' })).toHaveFocus();
  });

  async function fillPassword(
    ue: ReturnType<typeof userEvent.setup>,
    next: string,
    confirm: string,
  ) {
    await ue.click(screen.getByRole('button', { name: 'Alterar senha' }));
    await ue.type(screen.getByLabelText('Senha atual'), 'SenhaForte!2026');
    await ue.type(screen.getByLabelText('Nova senha'), next);
    await ue.type(screen.getByLabelText('Confirmar nova senha'), confirm);
    await ue.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
  }

  it('avisa quando a confirmação não bate e não chama a API', async () => {
    const { ue } = setup();
    await fillPassword(ue, 'NovaSenha!2027', 'NovaSenha!2028');
    expect(screen.getByRole('alert')).toHaveTextContent(/não coincidem/);
    expect(authService.changePassword).not.toHaveBeenCalled();
  });

  it('avisa quando a nova senha é fraca e não chama a API', async () => {
    const { ue } = setup();
    await fillPassword(ue, 'fraca', 'fraca');
    expect(screen.getByRole('alert')).toHaveTextContent(/requisitos/);
    expect(authService.changePassword).not.toHaveBeenCalled();
  });

  it('depois de trocar a senha, encerra a sessão e leva ao login com aviso', async () => {
    vi.mocked(authService.changePassword).mockResolvedValue(
      {} as Awaited<ReturnType<typeof authService.changePassword>>,
    );
    const { ue } = setup();
    await fillPassword(ue, 'NovaSenha!2027', 'NovaSenha!2027');

    expect(authService.changePassword).toHaveBeenCalledWith(
      'SenhaForte!2026',
      'NovaSenha!2027',
    );
    expect(endSession).toHaveBeenCalled();
    expect(await screen.findByTestId('login-page')).toHaveTextContent(NOTICE);
  });

  // 2FA ainda não existe (ADR-049 proposto). A linha mostra o lugar dela sem
  // fingir que funciona: diz "Desativada", avisa "Em breve" e o botão não faz
  // nada. Um botão que "ativasse" sem 2FA de verdade daria falsa segurança.
  it('2FA aparece como "Em breve", desativada, e o botão não faz nada', async () => {
    const { ue } = setup();
    const region = screen.getByRole('region', { name: 'Conta e segurança' });
    expect(
      within(region).getByRole('heading', {
        name: 'Verificação em duas etapas',
      }),
    ).toBeInTheDocument();
    expect(within(region).getByText('Desativada')).toBeInTheDocument();

    const ativar = within(region).getByRole('button', { name: 'Ativar' });
    expect(ativar).toHaveAttribute('aria-disabled', 'true');
    expect(ativar).toHaveAccessibleDescription(/^Em breve/);

    await ue.click(ativar);
    expect(ativar).toHaveFocus();
    expect(within(region).getByText('Desativada')).toBeInTheDocument();
    expect(authService.updateProfile).not.toHaveBeenCalled();
    expect(authService.changePassword).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a linha do 2FA fica depois da senha, mesmo com a senha aberta', async () => {
    const { ue } = setup();
    await ue.click(screen.getByRole('button', { name: 'Alterar senha' }));
    const form = screen.getByRole('form', { name: 'Alterar senha' });
    const dfa = screen.getByRole('heading', {
      name: 'Verificação em duas etapas',
    });
    expect(
      form.compareDocumentPosition(dfa) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe('Perfil — acessibilidade (axe)', () => {
  it('sem violações com a senha fechada', async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sem violações com alteração pendente', async () => {
    const { ue, container } = setup();
    const card = screen.getByRole('region', { name: 'Ana Souza' });
    await ue.upload(within(card).getByLabelText('Escolher nova foto'), foto());
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sem violações com a senha aberta', async () => {
    const { ue, container } = setup();
    await ue.click(screen.getByRole('button', { name: 'Alterar senha' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
