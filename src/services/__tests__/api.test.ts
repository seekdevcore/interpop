/**
 * Interceptor de 401 do api.ts e as rotas do 2FA sem sessão.
 *
 * Num 401 comum, o interceptor renova a sessão (POST /auth/refresh/) e
 * repete o pedido. As chamadas que usam `mfa_token` (segunda etapa do login
 * e cadastro forçado) não têm sessão: lá o 401 é o token vencido ou 5
 * códigos errados. Renovar seria um POST à toa seguido de `auth:logout`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import api from '../api';
import { mfaService } from '../mfaService';

const REFRESH = '/api/v1/auth/refresh/';
const originalAdapter = api.defaults.adapter;
let calls: string[];
let unauthorized: Set<string>;
/** Respondem 401 só até a sessão ser renovada. */
let expired: Set<string>;
const expireUntilRefresh = (...urls: string[]) =>
  urls.forEach((url) => expired.add(url));

const fakeAdapter: AxiosAdapter = async (config) => {
  const url = config.url ?? '';
  calls.push(url);
  const status = unauthorized.has(url) || expired.has(url) ? 401 : 200;
  if (url === REFRESH && status === 200) expired.clear();
  const response: AxiosResponse = {
    data: { method: config.method, body: config.data, params: config.params },
    status,
    statusText: '',
    headers: {},
    config,
  };
  if (status >= 400) {
    throw new AxiosError('fail', 'ERR', config, {}, response);
  }
  return response;
};

const onLogout = vi.fn();

beforeEach(() => {
  calls = [];
  unauthorized = new Set();
  expired = new Set();
  api.defaults.adapter = fakeAdapter;
  window.addEventListener('auth:logout', onLogout);
  onLogout.mockClear();
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  window.removeEventListener('auth:logout', onLogout);
});

describe('api — 401', () => {
  it('regressão: 401 com sessão renova uma vez e repete o pedido', async () => {
    unauthorized.add('/api/v1/auth/me/');
    unauthorized.add(REFRESH);
    await expect(api.get('/api/v1/auth/me/')).rejects.toBeTruthy();
    expect(calls).toEqual(['/api/v1/auth/me/', REFRESH]);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('renovação que dá certo: repete o pedido igual e entrega a resposta', async () => {
    expireUntilRefresh('/api/v1/articles/');
    const { data } = await api.post(
      '/api/v1/articles/',
      { title: 'Olá' },
      { params: { rascunho: '1' } },
    );
    expect(calls).toEqual(['/api/v1/articles/', REFRESH, '/api/v1/articles/']);
    expect(data).toEqual({
      method: 'post',
      body: '{"title":"Olá"}',
      params: { rascunho: '1' },
    });
    expect(onLogout).not.toHaveBeenCalled();
  });

  it('vários 401 juntos esperam uma única renovação', async () => {
    expireUntilRefresh('/a/', '/b/', '/c/');
    const answers = await Promise.all(
      ['/a/', '/b/', '/c/'].map((url) => api.get(url)),
    );
    expect(answers.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(calls.filter((url) => url === REFRESH)).toHaveLength(1);
    expect(calls).toHaveLength(7);
  });

  it('depois de renovar, uma sessão que vence de novo renova outra vez', async () => {
    expireUntilRefresh('/a/');
    await api.get('/a/');
    expireUntilRefresh('/a/');
    await api.get('/a/');
    expect(calls.filter((url) => url === REFRESH)).toHaveLength(2);
  });

  it('401 que continua depois da renovação é rejeitado, sem laço', async () => {
    unauthorized.add('/x/');
    await expect(api.get('/x/')).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(calls).toEqual(['/x/', REFRESH, '/x/']);
  });

  it('skipAuthRefresh: 401 é rejeitado sem tentar renovar', async () => {
    unauthorized.add('/x/');
    await expect(
      api.post('/x/', {}, { skipAuthRefresh: true }),
    ).rejects.toMatchObject({ response: { status: 401 } });
    expect(calls).toEqual(['/x/']);
    expect(onLogout).not.toHaveBeenCalled();
  });
});

describe('mfaService — chamadas com mfa_token não renovam a sessão', () => {
  it('segunda etapa do login', async () => {
    unauthorized.add('/api/v1/auth/login/2fa/');
    await expect(mfaService.verifyLogin('tok', '123456')).rejects.toMatchObject(
      { response: { status: 401 } },
    );
    expect(calls).toEqual(['/api/v1/auth/login/2fa/']);
  });

  it('cadastro forçado (setup e confirm com token)', async () => {
    unauthorized.add('/api/v1/auth/2fa/setup/');
    unauthorized.add('/api/v1/auth/2fa/confirm/');
    await expect(mfaService.setup({ mfa_token: 'tok' })).rejects.toBeTruthy();
    await expect(mfaService.confirm('123456', 'tok')).rejects.toBeTruthy();
    expect(calls).not.toContain(REFRESH);
  });

  it('ativação pelo /perfil (sessão) ainda renova', async () => {
    unauthorized.add('/api/v1/auth/2fa/setup/');
    unauthorized.add(REFRESH);
    await expect(
      mfaService.setup({ current_password: 'x' }),
    ).rejects.toBeTruthy();
    expect(calls).toContain(REFRESH);
  });
});
