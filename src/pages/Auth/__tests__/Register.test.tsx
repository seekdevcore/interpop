/**
 * Criar conta em 3 etapas (plano da réplica animada, Fatia 4).
 *
 * Porta para vitest o que não depende de layout real de
 * `test_auth_steps.py`, a especificação de 71 verificações feita na réplica.
 * O que depende de pixel (cabe sem rolar, quebra de linha, indicador parado)
 * fica no `medir.py` do report desta fatia, até existir E2E.
 *
 * Decisões adotadas:
 * - D3: e-mail e usuário em uso só são checados no envio final. Os erros do
 *   backend levam o formulário de volta à etapa do campo.
 * - D4: indicador em traços, "Etapa n de 3" em texto e uma barra em 3 partes.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import { useAuth } from '@/contexts/AuthContext';
import { authService } from '@/services/authService';
import { gsapClock, stubMotionMedia, unstubMotionMedia } from '@/test/motion';
import { Register } from '../Register';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/authService', () => ({
  authService: { register: vi.fn() },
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

const refreshUser = vi.fn();
vi.mocked(useAuth).mockReturnValue({
  refreshUser,
} as unknown as ReturnType<typeof useAuth>);
const register = vi.mocked(authService.register);

const BLANK = 'Este campo não pode ser em branco.';
const BAD_EMAIL = 'Insira um endereço de email válido.';
const BAD_USERNAME =
  'Use apenas letras, números, ponto, hífen ou underline (sem espaços).';
const STRONG = 'SenhaForte!2026';

type UE = ReturnType<typeof userEvent.setup>;

function httpError(status: number, data: unknown = {}) {
  return Object.assign(new Error(`HTTP ${status}`), {
    response: { status, data },
  });
}

/** jsdom não tem matchMedia: este dublê deixa o teste ligar e desligar a
 *  tela estreita (até 480px) e avisa os ouvintes como o navegador faria. */
function stubNarrow(initial: boolean) {
  let matches = initial;
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const mql = {
    get matches() {
      return matches;
    },
    media: '(max-width: 480px)',
    onchange: null,
    addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) =>
      listeners.add(l),
    removeEventListener: (_: string, l: (e: MediaQueryListEvent) => void) =>
      listeners.delete(l),
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  };
  // As outras consultas (movimento reduzido, ponteiro fino) ficam fixas:
  // movimento reduzido ligado, para os testes de fluxo não esperarem o ✓.
  const other = (media: string) => ({
    ...mql,
    matches: media.includes('prefers-reduced-motion: reduce'),
    media,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((media: string) =>
      media === '(max-width: 480px)' ? mql : other(media),
    ),
  });
  return {
    set(next: boolean) {
      matches = next;
      act(() => {
        listeners.forEach((l) => l({ matches: next } as MediaQueryListEvent));
      });
    },
  };
}

function renderRegister() {
  const ue = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={['/cadastro']}>
      <Routes>
        <Route path="/cadastro" element={<Register />} />
        <Route path="/" element={<p data-testid="home">home</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { ue, ...utils };
}

const stepTitle = () => screen.getByRole('heading', { level: 2 });
const stepItems = () =>
  within(screen.getByRole('list', { name: 'Etapas do cadastro' })).getAllByRole(
    'listitem',
  );
const submit = () =>
  screen.getByRole('button', {
    name: /^(Continuar|Criar conta|Criando conta…)$/,
  });
const back = () => screen.queryByRole('button', { name: /^Voltar/ });
const field = (label: string) => screen.getByLabelText(label);
const terms = () => screen.getByRole('checkbox', { name: /Aceito os/ });

async function fillStep1(ue: UE, email = 'nova@exemplo.com') {
  await ue.type(field('E-mail'), email);
  await ue.click(submit());
}

async function fillStep2(ue: UE) {
  await ue.type(field('Nome'), 'Ana');
  await ue.type(field('Sobrenome'), 'Lima');
  await ue.type(field('Nome de usuário'), 'analima');
  await ue.click(submit());
}

async function fillStep3(ue: UE) {
  await ue.type(field('Senha'), STRONG);
  await ue.type(field('Confirmar senha'), STRONG);
  await ue.click(terms());
}

async function toStep3(ue: UE) {
  await fillStep1(ue);
  await fillStep2(ue);
}

beforeEach(() => {
  vi.clearAllMocks();
  stubNarrow(false);
});

afterEach(() => {
  // @ts-expect-error: tira o dublê; o jsdom não tem matchMedia de fábrica
  delete window.matchMedia;
});

describe('Criar conta — estado inicial', () => {
  it('começa na etapa 1 de 3, só com o e-mail à mostra', () => {
    renderRegister();
    expect(stepTitle()).toHaveTextContent('Etapa 1 de 3');
    expect(stepTitle()).toHaveTextContent('Sua conta');
    expect(field('E-mail')).toBeVisible();
    expect(field('Nome')).not.toBeVisible();
    expect(field('Senha')).not.toBeVisible();
  });

  it('marca a etapa 1 com aria-current="step"', () => {
    renderRegister();
    expect(stepItems().map((li) => li.getAttribute('aria-current'))).toEqual([
      'step',
      null,
      null,
    ]);
  });

  it('botão principal diz Continuar, sem Voltar, com o link para Entrar', () => {
    renderRegister();
    expect(submit()).toHaveTextContent('Continuar');
    expect(submit()).toBeEnabled();
    expect(back()).toBeNull();
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('não rouba o foco ao abrir a página', () => {
    renderRegister();
    expect(document.body).toHaveFocus();
  });

  it('o usuário não é tratado como login pelo gerenciador de senhas', () => {
    renderRegister();
    expect(field('E-mail')).toHaveAttribute('autocomplete', 'email');
    expect(field('Nome de usuário')).toHaveAttribute(
      'autocomplete',
      'nickname',
    );
    expect(field('Senha')).toHaveAttribute('autocomplete', 'new-password');
    expect(field('Confirmar senha')).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
  });
});

describe('Criar conta — etapa 1 (Conta)', () => {
  it('e-mail vazio segura na etapa 1, com o erro no campo e o foco nele', async () => {
    const { ue } = renderRegister();
    await ue.click(submit());
    expect(stepTitle()).toHaveTextContent('Etapa 1 de 3');
    expect(field('E-mail')).toHaveAttribute('aria-invalid', 'true');
    expect(field('E-mail')).toHaveAccessibleDescription(BLANK);
    expect(field('E-mail')).toHaveFocus();
  });

  it('e-mail mal formado segura na etapa 1', async () => {
    const { ue } = renderRegister();
    await fillStep1(ue, 'ana@exemplo');
    expect(stepTitle()).toHaveTextContent('Etapa 1 de 3');
    expect(field('E-mail')).toHaveAccessibleDescription(BAD_EMAIL);
  });

  it('digitar no campo apaga o erro dele', async () => {
    const { ue } = renderRegister();
    await ue.click(submit());
    await ue.type(field('E-mail'), 'a');
    expect(field('E-mail')).not.toHaveAttribute('aria-invalid');
  });

  it('Enter com e-mail válido vai para a etapa 2 e põe o foco no título', async () => {
    const { ue } = renderRegister();
    await ue.type(field('E-mail'), 'nova@exemplo.com{Enter}');
    expect(stepTitle()).toHaveTextContent('Etapa 2 de 3');
    expect(stepTitle()).toHaveTextContent('Seu perfil');
    expect(stepTitle()).toHaveFocus();
    expect(field('Nome')).toBeVisible();
    expect(field('E-mail')).not.toBeVisible();
  });

  it('não checa o e-mail no backend antes do envio final (D3)', async () => {
    const { ue } = renderRegister();
    await fillStep1(ue);
    expect(register).not.toHaveBeenCalled();
  });
});

describe('Criar conta — etapa 2 (Perfil)', () => {
  it('aria-current passa para a etapa 2 e a etapa 1 fica concluída', async () => {
    const { ue } = renderRegister();
    await fillStep1(ue);
    const items = stepItems();
    expect(items.map((li) => li.getAttribute('aria-current'))).toEqual([
      null,
      'step',
      null,
    ]);
    expect(items[0]).toHaveTextContent('Conta, concluída');
    expect(items[1]).toHaveTextContent('Perfil');
    expect(items[1]).not.toHaveTextContent('concluída');
  });

  it('mostra Voltar com o nome da etapa de destino e esconde o link para Entrar', async () => {
    const { ue } = renderRegister();
    await fillStep1(ue);
    expect(back()).toHaveAccessibleName('Voltar para a etapa 1');
    expect(back()).toHaveTextContent('Voltar');
    expect(screen.queryByRole('link', { name: 'Entrar' })).toBeNull();
  });

  it('campos vazios seguram na etapa 2, com o foco no primeiro', async () => {
    const { ue } = renderRegister();
    await fillStep1(ue);
    await ue.click(submit());
    expect(stepTitle()).toHaveTextContent('Etapa 2 de 3');
    for (const label of ['Nome', 'Sobrenome', 'Nome de usuário']) {
      expect(field(label)).toHaveAccessibleDescription(BLANK);
    }
    expect(field('Nome')).toHaveFocus();
  });

  it('usuário com espaço segura na etapa 2 com a mesma frase do backend', async () => {
    const { ue } = renderRegister();
    await fillStep1(ue);
    await ue.type(field('Nome'), 'Ana');
    await ue.type(field('Sobrenome'), 'Lima');
    await ue.type(field('Nome de usuário'), 'ana lima');
    await ue.click(submit());
    expect(stepTitle()).toHaveTextContent('Etapa 2 de 3');
    expect(field('Nome de usuário')).toHaveAccessibleDescription(BAD_USERNAME);
    expect(field('Nome de usuário')).toHaveFocus();
  });

  it('Voltar leva à etapa 1 com o e-mail guardado, e a etapa 2 guarda o que foi digitado', async () => {
    const { ue } = renderRegister();
    await fillStep1(ue);
    await ue.type(field('Nome'), 'Ana');
    await ue.click(back()!);
    expect(stepTitle()).toHaveTextContent('Etapa 1 de 3');
    expect(stepTitle()).toHaveFocus();
    expect(field('E-mail')).toHaveValue('nova@exemplo.com');
    await ue.click(submit());
    expect(field('Nome')).toHaveValue('Ana');
  });

  it('usuário válido vai para a etapa 3', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    expect(stepTitle()).toHaveTextContent('Etapa 3 de 3');
    expect(stepTitle()).toHaveTextContent('Sua senha');
    expect(back()).toHaveAccessibleName('Voltar para a etapa 2');
  });
});

describe('Criar conta — etapa 3 (Senha)', () => {
  it('botão diz Criar conta e começa desligado', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    expect(submit()).toHaveTextContent('Criar conta');
    expect(submit()).toBeDisabled();
  });

  it('senhas diferentes mostram o erro e mantêm desligado', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    await ue.type(field('Senha'), STRONG);
    await ue.type(field('Confirmar senha'), STRONG + 'x');
    await ue.click(terms());
    expect(field('Confirmar senha')).toHaveAccessibleDescription(
      'As senhas não coincidem.',
    );
    expect(submit()).toBeDisabled();
  });

  it('sem aceitar os termos continua desligado', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    await ue.type(field('Senha'), STRONG);
    await ue.type(field('Confirmar senha'), STRONG);
    expect(submit()).toBeDisabled();
  });

  it('senha fraca continua desligado', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    await ue.type(field('Senha'), 'fraca');
    await ue.type(field('Confirmar senha'), 'fraca');
    await ue.click(terms());
    expect(submit()).toBeDisabled();
  });

  it('senha forte, igual e termos aceitos ligam Criar conta', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    expect(submit()).toBeEnabled();
  });

  it('Mostrar senha mostra os dois campos', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    await ue.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(field('Senha')).toHaveAttribute('type', 'text');
    expect(field('Confirmar senha')).toHaveAttribute('type', 'text');
    await ue.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(field('Senha')).toHaveAttribute('type', 'password');
  });

  it('"e a Política de privacidade" fica num bloco que não quebra', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    const policy = screen.getByRole('button', {
      name: 'Política de privacidade',
    });
    const nowrap = policy.closest('.auth-nowrap');
    expect(nowrap).not.toBeNull();
    expect(nowrap!.textContent).toBe('e a Política de privacidade');
  });

  it('"Li e aceito" nos Termos marca o aceite', async () => {
    const { ue } = renderRegister();
    await toStep3(ue);
    await ue.click(screen.getByRole('button', { name: 'Termos de uso' }));
    await ue.click(screen.getByRole('button', { name: 'Li e aceito' }));
    expect(terms()).toBeChecked();
  });
});

describe('Criar conta — envio', () => {
  it('manda os dados das 3 etapas, carrega o usuário e vai ao início', async () => {
    register.mockResolvedValueOnce({} as never);
    const { ue } = renderRegister();
    await fillStep1(ue, '  nova@exemplo.com  ');
    await ue.type(field('Nome'), ' Ana ');
    await ue.type(field('Sobrenome'), ' Lima ');
    await ue.type(field('Nome de usuário'), ' analima ');
    await ue.click(submit());
    await fillStep3(ue);
    await ue.click(submit());
    expect(await screen.findByTestId('home')).toBeInTheDocument();
    expect(register).toHaveBeenCalledWith({
      email: 'nova@exemplo.com',
      username: 'analima',
      first_name: 'Ana',
      last_name: 'Lima',
      password: STRONG,
      password2: STRONG,
    });
    expect(refreshUser).toHaveBeenCalled();
  });

  it('enquanto envia: "Criando conta…" e os dois botões desligados', async () => {
    register.mockReturnValueOnce(new Promise(() => {}));
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    await ue.click(submit());
    expect(submit()).toHaveTextContent('Criando conta…');
    expect(submit()).toBeDisabled();
    expect(back()).toBeDisabled();
  });

  it('e-mail em uso leva de volta à etapa 1, com o erro e o foco no campo (D3)', async () => {
    register.mockRejectedValueOnce(
      httpError(400, { email: ['Este e-mail já está em uso.'] }),
    );
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    await ue.click(submit());
    expect(
      await screen.findByText('Este e-mail já está em uso.'),
    ).toBeVisible();
    expect(stepTitle()).toHaveTextContent('Etapa 1 de 3');
    expect(field('E-mail')).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(field('E-mail')).toHaveFocus());
  });

  it('o erro do backend segura a etapa até o campo mudar', async () => {
    register.mockRejectedValueOnce(
      httpError(400, { email: ['Este e-mail já está em uso.'] }),
    );
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    await ue.click(submit());
    await screen.findByText('Este e-mail já está em uso.');
    await ue.click(submit());
    expect(stepTitle()).toHaveTextContent('Etapa 1 de 3');
    await ue.clear(field('E-mail'));
    await ue.type(field('E-mail'), 'outra@exemplo.com');
    await ue.click(submit());
    expect(stepTitle()).toHaveTextContent('Etapa 2 de 3');
  });

  it('usuário em uso leva à etapa 2, com o foco no usuário', async () => {
    register.mockRejectedValueOnce(
      httpError(400, { username: ['Este nome de usuário já está em uso.'] }),
    );
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    await ue.click(submit());
    await screen.findByText('Este nome de usuário já está em uso.');
    expect(stepTitle()).toHaveTextContent('Etapa 2 de 3');
    expect(field('Nome de usuário')).toHaveAccessibleDescription(
      'Este nome de usuário já está em uso.',
    );
    await waitFor(() => expect(field('Nome de usuário')).toHaveFocus());
  });

  it('com erros em duas etapas, vai para a primeira delas', async () => {
    register.mockRejectedValueOnce(
      httpError(400, {
        username: ['Este nome de usuário já está em uso.'],
        email: ['Este e-mail já está em uso.'],
      }),
    );
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    await ue.click(submit());
    await screen.findByText('Este e-mail já está em uso.');
    expect(stepTitle()).toHaveTextContent('Etapa 1 de 3');
    await ue.clear(field('E-mail'));
    await ue.type(field('E-mail'), 'outra@exemplo.com');
    await ue.click(submit());
    expect(field('Nome de usuário')).toHaveAccessibleDescription(
      'Este nome de usuário já está em uso.',
    );
  });

  it('senha recusada pelo backend fica na etapa 3, com o erro na senha', async () => {
    register.mockRejectedValueOnce(
      httpError(400, {
        password: ['Esta senha é muito comum.', 'Esta senha é muito curta.'],
      }),
    );
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    await ue.click(submit());
    await screen.findByText(/Esta senha é muito comum\./);
    expect(stepTitle()).toHaveTextContent('Etapa 3 de 3');
    expect(field('Senha')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Senha')).toHaveAccessibleDescription(
      'Esta senha é muito comum. Esta senha é muito curta.',
    );
    await waitFor(() => expect(field('Senha')).toHaveFocus());
  });

  it('erro sem campo (ex.: limite de tentativas) aparece num alerta na etapa 3', async () => {
    register.mockRejectedValueOnce(
      httpError(429, { detail: 'Muitas tentativas. Tente mais tarde.' }),
    );
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    await ue.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Muitas tentativas. Tente mais tarde.',
    );
    expect(stepTitle()).toHaveTextContent('Etapa 3 de 3');
    expect(submit()).toBeEnabled();
  });
});

describe('Criar conta — ordem dos botões', () => {
  const navOrder = () =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>('.auth-steps-nav button'),
    ).map((b) => b.textContent);

  it('tela larga: Voltar antes de Continuar no DOM (ordem da tela)', async () => {
    const { ue } = renderRegister();
    await fillStep1(ue);
    expect(navOrder()).toEqual(['Voltar', 'Continuar']);
  });

  it('celular (até 480px): Continuar antes de Voltar no DOM (ordem da tela)', async () => {
    stubNarrow(true);
    const { ue } = renderRegister();
    await fillStep1(ue);
    expect(navOrder()).toEqual(['Continuar', 'Voltar']);
  });

  it('ao girar a tela a ordem acompanha e o foco fica no mesmo botão', async () => {
    const mq = stubNarrow(false);
    const { ue } = renderRegister();
    await fillStep1(ue);
    back()!.focus();
    mq.set(true);
    expect(navOrder()).toEqual(['Continuar', 'Voltar']);
    expect(back()).toHaveFocus();
    mq.set(false);
    expect(navOrder()).toEqual(['Voltar', 'Continuar']);
    expect(back()).toHaveFocus();
  });
});

describe('Criar conta — acessibilidade (axe)', () => {
  it('etapas 1, 2 e 3 sem violações', async () => {
    const { ue, container } = renderRegister();
    expect(await axe(container)).toHaveNoViolations();
    await fillStep1(ue);
    expect(await axe(container)).toHaveNoViolations();
    await fillStep2(ue);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('etapa com erros sem violações', async () => {
    const { ue, container } = renderRegister();
    await fillStep1(ue);
    await ue.click(submit());
    expect(await axe(container)).toHaveNoViolations();
  });
});

/*
 * Fatia 6a (ADR-050): com movimento, "Criar conta" tem mola e mostra o ✓
 * antes de ir ao início.
 */
describe('Criar conta — com movimento', () => {
  let clock: Awaited<ReturnType<typeof gsapClock>>;
  beforeEach(async () => {
    stubMotionMedia();
    clock = await gsapClock();
  });
  afterEach(() => {
    clock.reset();
    unstubMotionMedia();
  });

  it('o botão principal tem mola', () => {
    renderRegister();
    expect(submit()).toHaveClass('btn--mo');
  });

  it('mostra o ✓ e só depois vai ao início', async () => {
    register.mockResolvedValueOnce({} as never);
    const { ue } = renderRegister();
    await toStep3(ue);
    await fillStep3(ue);
    clock.pause();
    await ue.click(submit());
    await waitFor(() => expect(refreshUser).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('home')).not.toBeInTheDocument();
    expect(submit()).toHaveAttribute('data-feedback');

    clock.fast();
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });
});
