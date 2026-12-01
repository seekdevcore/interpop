/**
 * Dublês de movimento para os testes (ADR-050).
 *
 * O jsdom não tem `matchMedia`, e sem ele o site trata a visita como
 * movimento reduzido: nenhum teste antigo vê animação. Quem quer testar o
 * movimento liga um `matchMedia` falso e controla o relógio do GSAP.
 */
import { vi } from 'vitest';

interface MediaOptions {
  reducedMotion?: boolean;
  finePointer?: boolean;
}

export function stubMotionMedia({
  reducedMotion = false,
  finePointer = true,
}: MediaOptions = {}) {
  const query = (media: string) => ({
    matches: media.includes('prefers-reduced-motion: reduce')
      ? reducedMotion
      : media.includes('pointer: fine')
        ? finePointer
        : false,
    media,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn(query),
  });
}

export function unstubMotionMedia() {
  delete (window as { matchMedia?: unknown }).matchMedia;
}

/** Relógio do GSAP: `fast` acelera tudo, `pause` congela, `reset` limpa. */
export async function gsapClock() {
  const { gsap } = await import('gsap');
  return {
    gsap,
    fast(scale = 40) {
      gsap.globalTimeline.timeScale(scale);
      gsap.globalTimeline.resume();
    },
    pause() {
      gsap.globalTimeline.pause();
    },
    reset() {
      gsap.globalTimeline.clear();
      gsap.globalTimeline.timeScale(1);
      gsap.globalTimeline.resume();
    },
  };
}

/** Tamanho de layout que o jsdom não calcula. */
export function setBox(
  el: HTMLElement,
  box: { width: number; height: number; left?: number; top?: number },
) {
  const { width, height, left = 0, top = 0 } = box;
  Object.defineProperty(el, 'offsetWidth', {
    configurable: true,
    value: width,
  });
  Object.defineProperty(el, 'offsetHeight', {
    configurable: true,
    value: height,
  });
  el.getBoundingClientRect = () =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
}
