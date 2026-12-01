/**
 * Corpo do POST de login (Fatia 3): `remember` vai junto do e-mail e da
 * senha, sempre booleano. O backend lê o campo no LoginSerializer.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api';
import { authService } from '../authService';

vi.mock('../api', () => ({ default: { post: vi.fn(), get: vi.fn() } }));

describe('authService.login', () => {
  beforeEach(() => vi.mocked(api.post).mockReset());

  it.each([true, false])('manda remember=%s no corpo', async (remember) => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    await authService.login({ email: 'a@b.co', password: 'x', remember });
    expect(api.post).toHaveBeenCalledWith('/api/v1/auth/login/', {
      email: 'a@b.co',
      password: 'x',
      remember,
    });
  });
});
