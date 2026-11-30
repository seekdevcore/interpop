/**
 * Página /newsletter (Fatia 1 da réplica animada).
 *
 * Regressão coberta: o "Assinar" era `primary` (#19144c) dentro do cartão
 * do formulário, que tem o mesmo #19144c de fundo. O botão sumia (1:1).
 * Agora usa a variante `inverse`, a mesma do "Inscreva-se" do rodapé.
 *
 * As cores são medidas no Chromium e ficam no report; o jsdom não calcula
 * contraste.
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import newsletterService from '@/services/newsletterService';
import { Newsletter } from '../Newsletter';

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
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

const subscribe = vi.mocked(newsletterService.subscribe);

describe('Newsletter — formulário', () => {
  beforeEach(() => {
    subscribe.mockReset();
  });

  it('o "Assinar" usa a variante clara sobre o cartão azul-marinho', () => {
    render(<Newsletter />);
    const btn = screen.getByRole('button', { name: 'Assinar' });
    expect(btn).toHaveClass('btn--inverse');
    expect(btn).not.toHaveClass('btn--primary');
  });

  it('enquanto envia, o botão diz "Inscrevendo…", fica desabilitado e mantém a variante', async () => {
    const user = userEvent.setup();
    subscribe.mockReturnValue(new Promise(() => {}));
    render(<Newsletter />);

    await user.type(screen.getByLabelText('Seu e-mail'), 'leitor@exemplo.com');
    await user.click(screen.getByRole('button', { name: 'Assinar' }));

    const btn = screen.getByRole('button', { name: 'Inscrevendo…' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveClass('btn--inverse');
  });

  it('se a inscrição falha, o erro aparece e fica ligado ao campo', async () => {
    const user = userEvent.setup();
    // Formato do DRF para erro de campo (400).
    subscribe.mockRejectedValue({
      response: {
        status: 400,
        data: { email: ['Insira um endereço de email válido.'] },
      },
    });
    render(<Newsletter />);

    await user.type(screen.getByLabelText('Seu e-mail'), 'leitor@exemplo.com');
    await user.click(screen.getByRole('button', { name: 'Assinar' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Insira um endereço de email válido.');
    expect(screen.getByLabelText('Seu e-mail')).toHaveAttribute(
      'aria-describedby',
      alert.id,
    );
    expect(screen.getByRole('button', { name: 'Assinar' })).toHaveClass(
      'btn--inverse',
    );
  });

  it('não tem violações de acessibilidade (axe)', async () => {
    const { container } = render(<Newsletter />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
