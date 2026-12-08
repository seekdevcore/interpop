/**
 * Corpo do POST de login (Fatia 3): `remember` vai junto do e-mail e da
 * senha, sempre booleano. O backend lê o campo no LoginSerializer.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api';
import { authService, isGoogleLinkRequired } from '../authService';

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

/**
 * Entrar com Google (Fatia 3b, ADR-048). O 409 `link_required` é uma
 * resposta esperada, não um erro: a tela pede a senha para ligar a conta.
 * Nenhuma das duas rotas passa pela renovação de sessão do interceptador.
 */
describe('authService.googleLogin e googleLink', () => {
  beforeEach(() => vi.mocked(api.post).mockReset());

  it('googleLogin manda só a credencial, sem renovar sessão, e aceita 409', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    await authService.googleLogin('jwt-do-google');
    const [url, body, config] = vi.mocked(api.post).mock.calls[0];
    expect(url).toBe('/api/v1/auth/google/');
    expect(body).toEqual({ credential: 'jwt-do-google' });
    expect(config).toMatchObject({ skipAuthRefresh: true });
    const accepts = config!.validateStatus!;
    expect(accepts(200)).toBe(true);
    expect(accepts(201)).toBe(true);
    expect(accepts(409)).toBe(true);
    expect(accepts(400)).toBe(false);
    expect(accepts(401)).toBe(false);
    expect(accepts(404)).toBe(false);
  });

  it('googleLink manda link_token e senha, sem renovar sessão', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    await authService.googleLink('tok', 'segredo');
    expect(api.post).toHaveBeenCalledWith(
      '/api/v1/auth/google/link/',
      { link_token: 'tok', password: 'segredo' },
      { skipAuthRefresh: true },
    );
  });
});

describe('isGoogleLinkRequired', () => {
  it.each([
    [{ code: 'link_required', email: 'a@b.co', link_token: 't' }, true],
    [{ code: 'link_required', email: 'a@b.co' }, false],
    [{ code: 'outro', email: 'a@b.co', link_token: 't' }, false],
    [{ id: '1', role: 'user' }, false],
    [null, false],
  ])('%j → %s', (data, expected) => {
    expect(isGoogleLinkRequired(data)).toBe(expected);
  });
});
