/**
 * Carregador do Google Identity Services (Fatia 3b, ADR-048).
 *
 * O script https://accounts.google.com/gsi/client entra uma vez só, sob
 * demanda, e só nas telas Entrar e Criar conta. Sem VITE_GOOGLE_CLIENT_ID,
 * ninguém pede o script. O `initialize` do GIS também roda uma vez: a função
 * de retorno dele repassa a credencial para quem estiver na tela agora.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SRC = 'https://accounts.google.com/gsi/client';

type Module = typeof import('../googleIdentity');
let gis: Module;

function scripts() {
  return document.querySelectorAll(`script[src="${SRC}"]`);
}

function fakeApi() {
  return { initialize: vi.fn(), renderButton: vi.fn() };
}

beforeEach(async () => {
  vi.resetModules();
  delete window.google;
  document.head.innerHTML = '';
  gis = await import('../googleIdentity');
});

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.google;
});

describe('googleClientId', () => {
  it('vazio sem a variável', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    expect(gis.googleClientId()).toBe('');
  });

  it('lê VITE_GOOGLE_CLIENT_ID (sem espaços nas pontas)', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '  abc.apps.googleusercontent.com ');
    expect(gis.googleClientId()).toBe('abc.apps.googleusercontent.com');
  });
});

describe('loadGoogleIdentity', () => {
  it('injeta o script uma vez só, async, mesmo chamado várias vezes', async () => {
    const first = gis.loadGoogleIdentity();
    const second = gis.loadGoogleIdentity();
    expect(scripts()).toHaveLength(1);
    const script = scripts()[0] as HTMLScriptElement;
    expect(script.async).toBe(true);

    const api = fakeApi();
    window.google = { accounts: { id: api } };
    script.dispatchEvent(new Event('load'));

    await expect(first).resolves.toBe(api);
    await expect(second).resolves.toBe(api);
    await expect(gis.loadGoogleIdentity()).resolves.toBe(api);
    expect(scripts()).toHaveLength(1);
  });

  it('com o GIS já na página, não injeta nada', async () => {
    const api = fakeApi();
    window.google = { accounts: { id: api } };
    await expect(gis.loadGoogleIdentity()).resolves.toBe(api);
    expect(scripts()).toHaveLength(0);
  });

  it('reaproveita um script que já esteja no documento', async () => {
    const existing = document.createElement('script');
    existing.src = SRC;
    document.head.appendChild(existing);

    const pending = gis.loadGoogleIdentity();
    expect(scripts()).toHaveLength(1);
    const api = fakeApi();
    window.google = { accounts: { id: api } };
    existing.dispatchEvent(new Event('load'));
    await expect(pending).resolves.toBe(api);
  });

  it('falha de rede: rejeita, tira o script e deixa tentar de novo', async () => {
    const pending = gis.loadGoogleIdentity();
    scripts()[0].dispatchEvent(new Event('error'));
    await expect(pending).rejects.toThrow();
    expect(scripts()).toHaveLength(0);

    void gis.loadGoogleIdentity().catch(() => {});
    expect(scripts()).toHaveLength(1);
  });

  it('script carregou mas não criou google.accounts.id: rejeita', async () => {
    const pending = gis.loadGoogleIdentity();
    scripts()[0].dispatchEvent(new Event('load'));
    await expect(pending).rejects.toThrow();
  });
});

describe('initialize uma vez, credencial para quem está na tela', () => {
  it('chama initialize uma vez por API e client ID', () => {
    const api = fakeApi();
    gis.ensureInitialized(api, 'cliente-1');
    gis.ensureInitialized(api, 'cliente-1');
    expect(api.initialize).toHaveBeenCalledTimes(1);
    expect(api.initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: 'cliente-1',
        auto_select: false,
        ux_mode: 'popup',
        callback: expect.any(Function),
      }),
    );
  });

  it('repassa a credencial ao handler atual e ignora resposta sem credencial', () => {
    const api = fakeApi();
    gis.ensureInitialized(api, 'cliente-1');
    const callback = api.initialize.mock.calls[0][0].callback;

    const first = vi.fn();
    const release = gis.setCredentialHandler(first);
    callback({ credential: 'jwt-1' });
    expect(first).toHaveBeenCalledWith('jwt-1');

    callback({});
    callback({ credential: 42 });
    expect(first).toHaveBeenCalledTimes(1);

    release();
    callback({ credential: 'jwt-2' });
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('um handler velho não apaga o novo ao sair', () => {
    const api = fakeApi();
    gis.ensureInitialized(api, 'cliente-1');
    const callback = api.initialize.mock.calls[0][0].callback;
    const old = vi.fn();
    const current = vi.fn();
    const releaseOld = gis.setCredentialHandler(old);
    gis.setCredentialHandler(current);
    releaseOld();
    callback({ credential: 'jwt' });
    expect(current).toHaveBeenCalledWith('jwt');
    expect(old).not.toHaveBeenCalled();
  });
});

describe('buttonWidth', () => {
  it.each([
    [0, 0],
    [150, 200],
    [288, 288],
    [358.6, 358],
    [520, 400],
  ])('slot de %s px → botão de %s px', (slot, width) => {
    expect(gis.buttonWidth(slot)).toBe(width);
  });
});
