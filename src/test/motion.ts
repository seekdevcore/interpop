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

/**
 * `requestIdleCallback` preso: o pré-carregamento no ócio só roda quando o
 * teste chama `flush`. Sem isso, o download do GSAP e do SplitText dispara
 * no meio de um teste e muda o que está "na memória ao montar".
 */
export function holdIdle() {
  const queue: Array<() => void> = [];
  const ric = vi.fn((cb: () => void) => {
    queue.push(cb);
    return queue.length;
  });
  Object.defineProperty(window, 'requestIdleCallback', {
    configurable: true,
    writable: true,
    value: ric,
  });
  return {
    ric,
    flush() {
      queue.splice(0).forEach((cb) => cb());
    },
  };
}

export function releaseIdle() {
  delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
}

/**
 * `IntersectionObserver` falso (o jsdom não tem): o teste decide quem
 * chega perto da tela com `enter`.
 */
export function stubIntersectionObserver() {
  const instances: FakeObserver[] = [];

  class FakeObserver {
    readonly targets = new Set<Element>();
    readonly root = null;
    readonly rootMargin: string;
    readonly thresholds: number[] = [0];
    readonly callback: IntersectionObserverCallback;
    constructor(
      callback: IntersectionObserverCallback,
      options: IntersectionObserverInit = {},
    ) {
      this.callback = callback;
      this.rootMargin = options.rootMargin ?? '0px';
      instances.push(this);
    }
    observe(el: Element) {
      this.targets.add(el);
    }
    unobserve(el: Element) {
      this.targets.delete(el);
    }
    disconnect() {
      this.targets.clear();
    }
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value: FakeObserver,
  });

  return {
    instances,
    /** Elementos observados agora, em todas as instâncias. */
    observed(): Element[] {
      return instances.flatMap((io) => [...io.targets]);
    },
    /** Avisa os observadores que estes elementos entraram na área. */
    enter(...els: Element[]) {
      notify(els, true);
    },
    /** Avisa os observadores que estes elementos saíram da área (Fatia 7). */
    leave(...els: Element[]) {
      notify(els, false);
    },
  };

  function notify(els: Element[], isIntersecting: boolean) {
    for (const io of instances) {
      const hits = els.filter((el) => io.targets.has(el));
      if (hits.length === 0) continue;
      io.callback(
        hits.map(
          (target) =>
            ({
              target,
              isIntersecting,
              intersectionRatio: isIntersecting ? 1 : 0,
            }) as IntersectionObserverEntry,
        ),
        io as unknown as IntersectionObserver,
      );
    }
  }
}

export function unstubIntersectionObserver() {
  delete (window as { IntersectionObserver?: unknown }).IntersectionObserver;
}

/**
 * Retângulos de layout que o jsdom não calcula (ele devolve tudo zerado).
 * `layout` diz a caixa de cada elemento; `null` deixa a caixa zerada.
 * Devolve a função que desfaz o dublê.
 */
export function stubRects(
  layout: (el: HTMLElement) => {
    top: number;
    left?: number;
    width?: number;
    height?: number;
  } | null,
) {
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const box = layout(this);
    const top = box?.top ?? 0;
    const left = box?.left ?? 0;
    const width = box ? (box.width ?? 300) : 0;
    const height = box ? (box.height ?? 200) : 0;
    return {
      top,
      left,
      width,
      height,
      bottom: top + height,
      right: left + width,
      x: left,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
  };
  return () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
}
