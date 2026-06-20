/**
 * Fix 401 anônimo: o bootstrap do AuthContext só sonda /auth/me/ quando existe
 * a dica `has_session` (cookie não-httpOnly setado no login). Sem ela, visitante
 * anônimo NÃO faz request — elimina os 2× 401 natimortos (/me → /refresh) em
 * toda carga pública. Com ela, sonda normalmente (restaura sessão expirada).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

import { AuthProvider, useAuth } from '../AuthContext';
import { authService } from '../../services/authService';

function Probe() {
  const { currentUser, isLoading } = useAuth();
  return (
    <div data-testid="probe">
      loading:{String(isLoading)}|user:{currentUser?.username ?? 'null'}
    </div>
  );
}

function clearHint() {
  document.cookie =
    'has_session=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
}

describe('AuthContext — bootstrap gated por has_session', () => {
  let meSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    clearHint();
    meSpy = vi
      .spyOn(authService, 'me')
      .mockResolvedValue({ data: { username: 'ana', role: 'user' } } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearHint();
  });

  it('SEM has_session → NÃO chama me() (anônimo: zero request, zero 401)', async () => {
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('probe').textContent).toContain(
        'loading:false',
      ),
    );
    expect(meSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('probe').textContent).toContain('user:null');
  });

  it('COM has_session → chama me() (restaura sessão de access expirado)', async () => {
    document.cookie = 'has_session=1; path=/';
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(meSpy).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId('probe').textContent).toContain('user:ana'),
    );
  });
});
