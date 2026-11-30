/**
 * Tela de sucesso de Recuperar senha e Redefinir senha (Fatia 2, réplica v10,
 * `patch_success_center.py`).
 *
 * O ✓ tinha 6 px transparentes em cima e embaixo (viewBox 0 0 24 24 com o
 * círculo de raio 9) e o botão tinha `margin-top` inline. Os dois somavam no
 * espaço e deixavam o ✓ mais longe do título que do texto. Agora o SVG é
 * cortado no círculo e o espaço vem só do `gap` do CSS.
 *
 * Os espaços em pixels são medidos no Chromium e ficam no report.
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { authService } from '@/services/authService';
import { ForgotPassword } from '../ForgotPassword';
import { ResetPassword } from '../ResetPassword';

vi.mock('@/services/authService', () => ({
  authService: {
    requestPasswordReset: vi.fn().mockResolvedValue(undefined),
    confirmPasswordReset: vi.fn().mockResolvedValue(undefined),
  },
}));
vi.mock('@/components/layout/AuthLayout', () => ({
  AuthLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

function expectSuccessBox(linkName: string) {
  const link = screen.getByRole('link', { name: linkName });
  expect(link).toHaveAttribute('href', '/login');
  expect(link).not.toHaveAttribute('style');

  const box = link.closest('.auth-success');
  expect(box).not.toBeNull();
  const svg = box!.querySelector('svg');
  expect(svg).toHaveAttribute('width', '40');
  expect(svg).toHaveAttribute('height', '40');
  expect(svg).toHaveAttribute('viewBox', '2.25 2.25 19.5 19.5');
  expect(svg).toHaveAttribute('aria-hidden', 'true');
}

describe('Recuperar senha — tela de sucesso', () => {
  it('✓ cortado no círculo e botão sem margem inline', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ForgotPassword />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(/e-mail/i), 'ana@exemplo.com');
    await user.click(
      screen.getByRole('button', { name: 'Enviar link de recuperação' }),
    );

    expect(vi.mocked(authService.requestPasswordReset)).toHaveBeenCalledWith(
      'ana@exemplo.com',
    );
    expect(
      await screen.findByText(/confira sua caixa de entrada/i),
    ).toBeInTheDocument();
    expectSuccessBox('Voltar para o login');
  });
});

describe('Redefinir senha — tela de sucesso', () => {
  it('✓ cortado no círculo e botão sem margem inline', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/redefinir-senha/abc123']}>
        <Routes>
          <Route path="/redefinir-senha/:token" element={<ResetPassword />} />
        </Routes>
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText('Nova senha'), 'Interpop#2026');
    await user.type(
      screen.getByLabelText('Confirmar nova senha'),
      'Interpop#2026',
    );
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));

    expect(vi.mocked(authService.confirmPasswordReset)).toHaveBeenCalledWith(
      'abc123',
      'Interpop#2026',
    );
    expect(
      await screen.findByText('Sua senha foi atualizada com sucesso.'),
    ).toBeInTheDocument();
    expectSuccessBox('Ir para o login');
  });
});
