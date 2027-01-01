/**
 * Convite da newsletter: a faixa acima do rodapé (Fatia 5 do site, F3).
 *
 * O formulário morava no rodapé, e os testes dele vieram junto. Mudou: o
 * botão é o `primary`, porque a faixa é clara; campo vazio ou e-mail inválido
 * avisa e devolve o foco ao campo; o erro mostrado é o do servidor; e, depois
 * do sucesso, o foco vai para a mensagem, que ocupa o lugar do formulário.
 *
 * As cores da faixa estão em src/styles/__tests__/themeContrast.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import newsletterService from '@/services/newsletterService';
import { gsapClock, stubMotionMedia, unstubMotionMedia } from '@/test/motion';
import { NewsletterInvite } from '../NewsletterInvite';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

vi.mock('@/services/newsletterService', () => ({
  default: { subscribe: vi.fn(), unsubscribe: vi.fn() },
}));

const subscribe = vi.mocked(newsletterService.subscribe);
const INVALID = 'Digite um e-mail válido.';
const DONE = 'Inscrição realizada com sucesso!';

function answer(detail = DONE) {
  subscribe.mockResolvedValue({ data: { detail } } as Awaited<
    ReturnType<typeof newsletterService.subscribe>
  >);
}

function setup() {
  const user = userEvent.setup();
  const utils = render(
    <MemoryRouter>
      <NewsletterInvite />
    </MemoryRouter>,
  );
  return { user, ...utils };
}

const field = () =>
  screen.getByLabelText<HTMLInputElement>('Endereço de e-mail para newsletter');
const button = () => screen.getByRole('button', { name: 'Inscreva-se' });

beforeEach(() => {
  subscribe.mockReset();
});

describe('Convite da newsletter — o que mostra', () => {
  it('é uma região com o título aprovado', () => {
    setup();
    const title = screen.getByRole('heading', { level: 2 });
    expect(title).toHaveTextContent(/O mundo não para\.\s*Nós explicamos\./);
    expect(
      screen.getByRole('region', { name: /O mundo não para/ }),
    ).toContainElement(title);
  });

  it('promete o resumo semanal, que é o que o e-mail entrega (ADR-059)', () => {
    const { container } = setup();
    expect(screen.getByText('Newsletter semanal')).toBeInTheDocument();
    expect(container).toHaveTextContent(
      'Uma vez por semana, as análises que publicamos sobre cultura, poder e política internacional.',
    );
  });

  it('leva à página que explica a newsletter', () => {
    setup();
    expect(
      screen.getByRole('link', { name: 'Ver o que você recebe' }),
    ).toHaveAttribute('href', '/newsletter');
  });

  it('o campo deixa o navegador preencher o e-mail', () => {
    setup();
    expect(field()).toHaveAttribute('type', 'email');
    expect(field()).toHaveAttribute('autocomplete', 'email');
    expect(field()).toBeRequired();
    expect(field()).not.toHaveAttribute('aria-invalid');
  });

  it('o botão se chama "Inscreva-se" e é o padrão do site', () => {
    setup();
    expect(button()).toHaveClass('btn--primary');
    expect(button()).not.toHaveClass('btn--inverse');
  });

  it('não tem violações de acessibilidade (axe)', async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('Convite da newsletter — envio', () => {
  it('enquanto envia, diz "Inscrevendo…" e trava o campo e o botão', async () => {
    subscribe.mockReturnValue(new Promise(() => {}));
    const { user } = setup();
    await user.type(field(), 'leitora@exemplo.com');
    await user.click(button());

    const sending = screen.getByRole('button', { name: 'Inscrevendo…' });
    expect(sending).toBeDisabled();
    expect(sending).toHaveClass('btn--primary');
    expect(field()).toBeDisabled();
    expect(subscribe).toHaveBeenCalledWith('leitora@exemplo.com');
  });

  it('a mensagem do servidor ocupa o lugar do formulário e recebe o foco', async () => {
    answer();
    const { user, container } = setup();
    await user.type(field(), 'leitora@exemplo.com');
    await user.click(button());

    const message = await screen.findByText(DONE);
    await waitFor(() => expect(message).toHaveFocus());
    expect(container.querySelector('form')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Ver o que você recebe' }),
    ).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each([
    ['vazio', ''],
    ['só com espaços', '   '],
    ['sem @', 'leitora'],
    ['sem domínio', 'leitora@'],
  ])(
    'campo %s: avisa, devolve o foco e não chama o servidor',
    async (_, text) => {
      const { user, container } = setup();
      if (text) await user.type(field(), text);
      await user.click(button());

      expect(screen.getByRole('alert')).toHaveTextContent(INVALID);
      expect(field()).toHaveFocus();
      expect(field()).toHaveAttribute('aria-invalid', 'true');
      expect(field()).toHaveAccessibleDescription(INVALID);
      expect(subscribe).not.toHaveBeenCalled();
      expect(await axe(container)).toHaveNoViolations();
    },
  );

  it('mostra o erro que veio do servidor e devolve o foco ao campo', async () => {
    subscribe.mockRejectedValue({
      response: { status: 400, data: { email: ['Este e-mail não existe.'] } },
    });
    const { user } = setup();
    await user.type(field(), 'leitora@exemplo.com');
    await user.click(button());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este e-mail não existe.',
    );
    await waitFor(() => expect(field()).toHaveFocus());
    expect(field()).toHaveAccessibleDescription('Este e-mail não existe.');
    expect(field()).toHaveValue('leitora@exemplo.com');
  });

  it('o aviso some quando a pessoa corrige e envia de novo', async () => {
    answer();
    const { user } = setup();
    await user.click(button());
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.type(field(), 'leitora@exemplo.com{Enter}');
    expect(await screen.findByText(DONE)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

/*
 * Fatia 6a da réplica animada (ADR-050): mola no clique e carregando → ✓. Com
 * movimento, a mensagem de sucesso só troca o formulário depois do ✓.
 */
describe('Convite da newsletter — com movimento', () => {
  let clock: Awaited<ReturnType<typeof gsapClock>>;
  beforeEach(async () => {
    stubMotionMedia();
    clock = await gsapClock();
  });
  afterEach(() => {
    clock.reset();
    unstubMotionMedia();
  });

  it('o botão tem mola e o giro escondido do leitor de tela', () => {
    setup();
    expect(button()).toHaveClass('btn--mo');
    expect(button().querySelector('.btn__spin')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('mostra o ✓ e só depois a mensagem', async () => {
    answer();
    const { user } = setup();
    await user.type(field(), 'leitora@exemplo.com');
    clock.pause();
    await user.click(button());
    await waitFor(() => expect(subscribe).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));

    expect(screen.getByRole('button', { name: 'Inscrevendo…' })).toBeDisabled();
    expect(screen.queryByText(DONE)).not.toBeInTheDocument();

    clock.fast();
    expect(await screen.findByText(DONE)).toBeInTheDocument();
  });

  it('erro desfaz o carregando', async () => {
    subscribe.mockRejectedValue({
      response: { data: { email: ['E-mail inválido.'] } },
    });
    clock.fast();
    const { user } = setup();
    await user.type(field(), 'x@y.z');
    await user.click(button());

    const btn = await screen.findByRole('button', { name: 'Inscreva-se' });
    await waitFor(() => expect(btn).not.toHaveAttribute('data-feedback'));
    expect(btn).toBeEnabled();
    expect(btn.style.width).toBe('');
  });
});
