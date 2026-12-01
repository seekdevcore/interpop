/**
 * `afterLoadAndIdle` (Fatia 7, ADR-051): o chunk do globo só é pedido
 * depois do evento `load` e, depois dele, no ócio. O `whenIdle` do GSAP não
 * espera o `load`; este espera, e pode ser cancelado ao desmontar.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdIdle, releaseIdle } from '@/test/motion';
import { afterLoadAndIdle } from '../idle';

function setReadyState(state: DocumentReadyState) {
  Object.defineProperty(document, 'readyState', {
    configurable: true,
    get: () => state,
  });
}

afterEach(() => {
  delete (document as { readyState?: unknown }).readyState;
  releaseIdle();
  vi.useRealTimers();
});

describe('afterLoadAndIdle', () => {
  it('com a página ainda carregando, espera o load e só então o ócio', () => {
    setReadyState('loading');
    const idle = holdIdle();
    const fn = vi.fn();
    afterLoadAndIdle(fn);

    expect(idle.ric).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('load'));
    expect(idle.ric).toHaveBeenCalledTimes(1);
    expect(fn).not.toHaveBeenCalled();

    idle.flush();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('com o load já passado, vai direto para o ócio, com teto de 4 s', () => {
    setReadyState('complete');
    const idle = holdIdle();
    const fn = vi.fn();
    afterLoadAndIdle(fn);

    expect(idle.ric).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 4000,
    });
    expect(fn).not.toHaveBeenCalled();
    idle.flush();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('sem requestIdleCallback, espera 1,5 s depois do load', () => {
    vi.useFakeTimers();
    setReadyState('complete');
    const fn = vi.fn();
    afterLoadAndIdle(fn);

    vi.advanceTimersByTime(1499);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('cancelado antes do load, nada roda e o ouvinte do load sai', () => {
    setReadyState('loading');
    const idle = holdIdle();
    const remove = vi.spyOn(window, 'removeEventListener');
    const fn = vi.fn();
    const cancel = afterLoadAndIdle(fn);

    cancel();
    expect(remove).toHaveBeenCalledWith('load', expect.any(Function));
    window.dispatchEvent(new Event('load'));
    idle.flush();
    expect(idle.ric).not.toHaveBeenCalled();
    expect(fn).not.toHaveBeenCalled();
    remove.mockRestore();
  });

  it('cancelado depois do load e antes do ócio, nada roda', () => {
    setReadyState('complete');
    const idle = holdIdle();
    const fn = vi.fn();
    const cancel = afterLoadAndIdle(fn);

    cancel();
    idle.flush();
    expect(fn).not.toHaveBeenCalled();
  });

  it('cancelado na espera de 1,5 s, o temporizador sai', () => {
    vi.useFakeTimers();
    setReadyState('complete');
    const fn = vi.fn();
    const cancel = afterLoadAndIdle(fn);

    cancel();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(fn).not.toHaveBeenCalled();
  });
});
