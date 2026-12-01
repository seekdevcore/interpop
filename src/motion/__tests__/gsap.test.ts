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

describe('onGsapLoaded (Fatia 6b)', () => {
  it('não pede o download; avisa quando outro pedido carrega o GSAP', async () => {
    const { onGsapLoaded, loadGsap, gsapIfLoaded } = await import('../gsap');
    const fn = vi.fn();
    onGsapLoaded(fn);
    await new Promise((r) => setTimeout(r, 20));
    expect(gsapIfLoaded()).toBeNull();
    expect(fn).not.toHaveBeenCalled();
    const gsap = await loadGsap();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(gsap);
  });

  it('roda na hora quando o GSAP já está na memória', async () => {
    const { onGsapLoaded, loadGsap } = await import('../gsap');
    const gsap = await loadGsap();
    const fn = vi.fn();
    onGsapLoaded(fn);
    expect(fn).toHaveBeenCalledWith(gsap);
  });

  it('a função devolvida cancela o aviso', async () => {
    const { onGsapLoaded, loadGsap } = await import('../gsap');
    const fn = vi.fn();
    const off = onGsapLoaded(fn);
    off();
    await loadGsap();
    expect(fn).not.toHaveBeenCalled();
  });
});
