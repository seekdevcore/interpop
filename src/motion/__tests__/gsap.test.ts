/**
 * Carregamento do GSAP (ADR-050): import dinâmico, uma vez só, fora do
 * pacote de entrada.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
});

describe('loadGsap', () => {
  it('antes de carregar, gsapIfLoaded é null; depois, é o gsap', async () => {
    const { loadGsap, gsapIfLoaded } = await import('../gsap');
    expect(gsapIfLoaded()).toBeNull();
    const gsap = await loadGsap();
    expect(typeof gsap.to).toBe('function');
    expect(gsapIfLoaded()).toBe(gsap);
  });

  it('várias chamadas dividem o mesmo carregamento', async () => {
    const { loadGsap } = await import('../gsap');
    const a = loadGsap();
    const b = loadGsap();
    expect(a).toBe(b);
    expect(await a).toBe(await b);
  });

  it('withGsap roda na hora quando já carregou e espera quando não', async () => {
    const { withGsap, loadGsap } = await import('../gsap');
    const calls: string[] = [];
    withGsap(() => calls.push('antes'));
    expect(calls).toEqual([]);
    await loadGsap();
    expect(calls).toEqual(['antes']);
    withGsap(() => calls.push('depois'));
    expect(calls).toEqual(['antes', 'depois']);
  });
});
