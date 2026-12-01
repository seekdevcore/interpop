/**
 * Carga do globo do hero (Fatia 7, ADR-051): o modo decidido na montagem e
 * o carregador do chunk de movimento, com uma promessa só.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  globeMode,
  loadGlobeMotion,
  makeOnceLoader,
  saveDataOn,
} from '../load';

afterEach(() => {
  delete (navigator as { connection?: unknown }).connection;
});

describe('globeMode', () => {
  it('economia de dados: só o pôster, mesmo sem movimento reduzido', () => {
    expect(globeMode({ saveData: true, reducedMotion: false })).toBe('static');
    expect(globeMode({ saveData: true, reducedMotion: true })).toBe('static');
  });

  it('movimento reduzido: um quadro parado, completo', () => {
    expect(globeMode({ saveData: false, reducedMotion: true })).toBe('still');
  });

  it('sem nenhum dos dois: movimento', () => {
    expect(globeMode({ saveData: false, reducedMotion: false })).toBe('motion');
  });
});

describe('saveDataOn', () => {
  it('sem navigator.connection (Firefox, Safari, jsdom), é falso', () => {
    expect(saveDataOn()).toBe(false);
  });

  it('lê navigator.connection.saveData', () => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    });
    expect(saveDataOn()).toBe(true);
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: false },
    });
    expect(saveDataOn()).toBe(false);
  });
});

describe('makeOnceLoader', () => {
  it('várias chamadas dividem o mesmo pedido', async () => {
    const mod = { ok: true };
    const importer = vi.fn(() => Promise.resolve(mod));
    const loader = makeOnceLoader(importer);

    expect(loader.loaded()).toBeNull();
    const a = loader.load();
    const b = loader.load();
    expect(a).toBe(b);
    expect(await a).toBe(mod);
    expect(importer).toHaveBeenCalledTimes(1);
    expect(loader.loaded()).toBe(mod);
  });

  it('depois de falhar, a próxima chamada tenta de novo', async () => {
    const mod = { ok: true };
    const importer = vi
      .fn<() => Promise<typeof mod>>()
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce(mod);
    const loader = makeOnceLoader(importer);

    await expect(loader.load()).rejects.toThrow('rede');
    expect(loader.loaded()).toBeNull();
    expect(await loader.load()).toBe(mod);
    expect(importer).toHaveBeenCalledTimes(2);
  });
});

describe('loadGlobeMotion', () => {
  it('traz o módulo de movimento com createGlobeMotion', async () => {
    const mod = await loadGlobeMotion();
    expect(typeof mod.createGlobeMotion).toBe('function');
  });
});
