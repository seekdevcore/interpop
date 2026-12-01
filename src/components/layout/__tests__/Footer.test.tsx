/**
 * Rodapé: newsletter (Fatia 1 da réplica animada).
 *
 * Regressão coberta: o botão era `primary` (#19144c) sobre o rodapé
 * `--clr-primary-dark` (#100d36), com contraste de 1,1:1 no botão e no anel
 * de foco (WCAG 1.4.11 e 2.4.7). Agora usa a variante `inverse` e o rótulo
 * passa a "Inscreva-se", como na réplica (`patch_footer.py`).
 *
 * As cores são medidas no Chromium e ficam no report; o jsdom não calcula
 * contraste.
 */
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import newsletterService from '@/services/newsletterService';
import { gsapClock, stubMotionMedia, unstubMotionMedia } from '@/test/motion';
import { Footer } from '../Footer';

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

function renderFooter() {
  return render(
    <MemoryRouter>
      <Footer />
    </MemoryRouter>,
  );
}

describe('Footer — newsletter', () => {
  beforeEach(() => {
    subscribe.mockReset();
  });

  it('o botão se chama "Inscreva-se" e usa a variante clara', () => {
    renderFooter();
    const btn = screen.getByRole('button', { name: 'Inscreva-se' });
    expect(btn).toHaveClass('btn--inverse');
    expect(btn).not.toHaveClass('btn--primary');
    expect(screen.queryByText(/\bInscrever\b/)).not.toBeInTheDocument();
  });

  it('enquanto envia, o botão diz "Inscrevendo…", fica desabilitado e mantém a variante', async () => {
    const user = userEvent.setup();
    subscribe.mockReturnValue(new Promise(() => {}));
    renderFooter();

    await user.type(
      screen.getByLabelText('Endereço de e-mail para newsletter'),
      'leitora@exemplo.com',
    );
    await user.click(screen.getByRole('button', { name: 'Inscreva-se' }));

    const btn = screen.getByRole('button', { name: 'Inscrevendo…' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveClass('btn--inverse');
    expect(subscribe).toHaveBeenCalledWith('leitora@exemplo.com');
  });

  it('depois de inscrever, troca o formulário pela mensagem do servidor', async () => {
    const user = userEvent.setup();
    subscribe.mockResolvedValue({
      data: { detail: 'Inscrição realizada com sucesso!' },
    } as Awaited<ReturnType<typeof newsletterService.subscribe>>);
    renderFooter();

    await user.type(
      screen.getByLabelText('Endereço de e-mail para newsletter'),
      'leitora@exemplo.com',
    );
    await user.click(screen.getByRole('button', { name: 'Inscreva-se' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Inscrição realizada com sucesso!',
    );
    expect(
      screen.queryByRole('button', { name: 'Inscreva-se' }),
    ).not.toBeInTheDocument();
  });

  it('não tem violações de acessibilidade (axe)', async () => {
    const { container } = renderFooter();
    expect(await axe(container)).toHaveNoViolations();
  });
});

/*
 * Fatia 6a (ADR-050): mola no clique e carregando → ✓. Com movimento, a
 * mensagem de sucesso só troca o formulário depois do ✓.
 */
describe('Footer — newsletter com movimento', () => {
  let clock: Awaited<ReturnType<typeof gsapClock>>;
  beforeEach(async () => {
    subscribe.mockReset();
    stubMotionMedia();
    clock = await gsapClock();
  });
  afterEach(() => {
    clock.reset();
    unstubMotionMedia();
  });

  it('o botão tem mola e o giro escondido do leitor de tela', () => {
    renderFooter();
    const btn = screen.getByRole('button', { name: 'Inscreva-se' });
    expect(btn).toHaveClass('btn--mo', 'btn--inverse');
    expect(btn.querySelector('.btn__spin')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('mostra o ✓ e só depois a mensagem', async () => {
    const user = userEvent.setup();
    subscribe.mockResolvedValue({
      data: { detail: 'Inscrição realizada com sucesso!' },
    } as Awaited<ReturnType<typeof newsletterService.subscribe>>);
    renderFooter();

    await user.type(
      screen.getByLabelText('Endereço de e-mail para newsletter'),
      'leitora@exemplo.com',
    );
    clock.pause();
    await user.click(screen.getByRole('button', { name: 'Inscreva-se' }));
    await waitFor(() => expect(subscribe).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));

    const btn = screen.getByRole('button', { name: 'Inscrevendo…' });
    expect(btn).toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    clock.fast();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Inscrição realizada com sucesso!',
    );
  });

  it('erro desfaz o carregando e mostra a mensagem', async () => {
    const user = userEvent.setup();
    subscribe.mockRejectedValue({
      response: { data: { email: ['E-mail inválido.'] } },
    });
    clock.fast();
    renderFooter();

    await user.type(
      screen.getByLabelText('Endereço de e-mail para newsletter'),
      'x@y.z',
    );
    await user.click(screen.getByRole('button', { name: 'Inscreva-se' }));

    const btn = await screen.findByRole('button', { name: 'Inscreva-se' });
    await waitFor(() => expect(btn).not.toHaveAttribute('data-feedback'));
    expect(btn).not.toBeDisabled();
    expect(btn.style.width).toBe('');
  });
});
