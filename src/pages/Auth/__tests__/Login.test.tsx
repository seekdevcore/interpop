/**
 * Aviso no login vindo de outra tela (ex.: /perfil depois de trocar a senha).
 *
 * Quem navega para /login pode mandar `state.notice`; o login mostra o texto
 * numa região de status, para o leitor de tela anunciar.
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Login } from '../Login';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/components/layout/AuthLayout', () => ({
  AuthLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mocked(useAuth).mockReturnValue({
  login: vi.fn(),
} as unknown as ReturnType<typeof useAuth>);

function renderAt(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <Login />
    </MemoryRouter>,
  );
}

describe('Login — aviso vindo de outra tela', () => {
  it('mostra o aviso do state como status', () => {
    renderAt({ notice: 'Senha alterada. Entre de novo com a nova senha.' });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Senha alterada. Entre de novo com a nova senha.',
    );
  });

  it('sem state, não mostra aviso', () => {
    renderAt();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
