/**
 * endSession(): limpa o usuário no front sem chamar o backend.
 *
 * Usado quando o servidor já encerrou a sessão (troca de senha apaga os
 * cookies e invalida os tokens). Chamar logout() ali daria 401 no
 * /auth/logout/ e dispararia uma tentativa de refresh à toa.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { authService } from '@/services/authService';
import { AuthProvider, useAuth } from '../AuthContext';

vi.mock('@/services/authService', () => ({
  authService: {
    me: vi.fn(),
    logout: vi.fn(),
  },
}));

function Probe() {
  const { currentUser, endSession } = useAuth();
  return (
    <>
      <p>{currentUser ? currentUser.first_name : 'anônimo'}</p>
      <button onClick={endSession}>encerrar</button>
    </>
  );
}

describe('AuthContext — endSession', () => {
  it('zera o usuário sem chamar /auth/logout/', async () => {
    vi.mocked(authService.me).mockResolvedValue({
      data: { first_name: 'Ana' },
    } as Awaited<ReturnType<typeof authService.me>>);

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('Ana')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'encerrar' }));
    expect(screen.getByText('anônimo')).toBeInTheDocument();
    expect(authService.logout).not.toHaveBeenCalled();
  });
});
