/**
 * /newsletter/cancelar/:token — o cancelamento roda sozinho ao abrir, e o
 * resultado troca a tela inteira: o foco vai para o título (WCAG 2.4.3).
 */
import type { ReactNode } from 'react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import newsletterService from '@/services/newsletterService';
import { Unsubscribe } from '../Unsubscribe';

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

const unsubscribe = vi.mocked(newsletterService.unsubscribe);

const renderPage = (url = '/newsletter/cancelar/abc') =>
  render(
    <StrictMode>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/newsletter/cancelar/:token" element={<Unsubscribe />} />
          <Route path="/newsletter/cancelar" element={<Unsubscribe />} />
        </Routes>
      </MemoryRouter>
    </StrictMode>,
  );

/** Foco no título, texto lido uma vez só e um `<main>` só. */
async function expectFocusedResult(name: string, description: RegExp) {
  const title = await screen.findByRole('heading', { level: 1, name });
  await waitFor(() => expect(title).toHaveFocus());
  expect(title).toHaveAttribute('tabindex', '-1');
  expect(title).toHaveClass('rise-title');
  // O motivo vem junto com o título focado, e não por uma região viva, que
  // repetiria a leitura.
  expect(title).toHaveAccessibleDescription(description);
  expect(
    title.closest('[role="status"], [role="alert"], [aria-live]'),
  ).toBeNull();
  expect(screen.getAllByRole('main')).toHaveLength(1);
}

describe('Unsubscribe', () => {
  beforeEach(() => {
    unsubscribe.mockReset();
  });

  it('enquanto cancela, avisa e não mexe no foco', () => {
    unsubscribe.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Processando cancelamento…',
    );
    expect(document.body).toHaveFocus();
    expect(unsubscribe).toHaveBeenCalledExactlyOnceWith('abc');
  });

  it('sucesso: o título recebe o foco', async () => {
    unsubscribe.mockResolvedValue({
      data: { detail: 'Inscrição cancelada com sucesso.' },
    } as Awaited<ReturnType<typeof newsletterService.unsubscribe>>);
    const { container } = renderPage();
    await expectFocusedResult(
      'Inscrição cancelada',
      /Inscrição cancelada com sucesso\. Você não receberá mais/,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('erro: o título recebe o foco e o motivo vem junto', async () => {
    unsubscribe.mockRejectedValue({
      response: {
        status: 400,
        data: { token: ['Token inválido ou já cancelado.'] },
      },
    });
    const { container } = renderPage();
    await expectFocusedResult(
      'Não foi possível cancelar',
      /Token inválido ou já cancelado\./,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('o estilo da página não apaga o recuo lateral do container', () => {
    unsubscribe.mockReturnValue(new Promise(() => {}));
    const { container } = renderPage();
    const box = container.querySelector<HTMLElement>('.container-sm');
    expect(box?.style.paddingLeft).toBe('');
    expect(box?.style.paddingRight).toBe('');
  });

  it('link sem token: mesmo erro, sem chamar a API', async () => {
    renderPage('/newsletter/cancelar');
    await expectFocusedResult(
      'Não foi possível cancelar',
      /Link de cancelamento inválido/,
    );
    expect(unsubscribe).not.toHaveBeenCalled();
  });
});
