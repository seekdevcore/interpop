/**
 * SplitText (Fatia 6b, ADR-050 regra 3): plugin da subfatia, por import
 * dinâmico, registrado no mesmo GSAP do resto do site, baixado uma vez só.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdIdle, releaseIdle } from '@/test/motion';

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  releaseIdle();
});

describe('loadSplitText', () => {
  it('antes de carregar é null; depois traz o GSAP do site e o SplitText', async () => {
    const { loadSplitText, splitTextIfLoaded } = await import('../splitText');
    const { gsapIfLoaded } = await import('../gsap');
    expect(splitTextIfLoaded()).toBeNull();
    const api = await loadSplitText();
    expect(typeof api.SplitText.create).toBe('function');
    expect(api.gsap).toBe(gsapIfLoaded());
    expect(splitTextIfLoaded()).toBe(api);
  });

  it('várias chamadas dividem o mesmo carregamento', async () => {
    const { loadSplitText } = await import('../splitText');
    const a = loadSplitText();
    const b = loadSplitText();
    expect(a).toBe(b);
    expect(await a).toBe(await b);
  });

  it('divide um texto em linhas, com o nome inteiro no elemento', async () => {
    const { loadSplitText } = await import('../splitText');
    const { SplitText } = await loadSplitText();
    const h1 = document.createElement('h1');
    h1.innerHTML = 'O <em>Interpop</em> é um projeto';
    document.body.append(h1);
    const split = SplitText.create(h1, { type: 'lines', mask: 'lines' });
    expect(split.lines.length).toBeGreaterThan(0);
    expect(h1).toHaveAttribute('aria-label', 'O Interpop é um projeto');
    split.revert();
    expect(h1.innerHTML).toBe('O <em>Interpop</em> é um projeto');
    expect(h1).not.toHaveAttribute('aria-label');
    h1.remove();
  });
});

describe('preloadSplitTextWhenIdle', () => {
  it('espera o ócio do navegador e agenda uma vez só', async () => {
    const idle = holdIdle();
    const { preloadSplitTextWhenIdle, splitTextIfLoaded, loadSplitText } =
      await import('../splitText');
    preloadSplitTextWhenIdle();
    preloadSplitTextWhenIdle();
    expect(idle.ric).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(splitTextIfLoaded()).toBeNull();
    idle.flush();
    await loadSplitText();
    expect(splitTextIfLoaded()).not.toBeNull();
  });
});
