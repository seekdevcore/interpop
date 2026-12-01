/**
 * GSAP fora do pacote de entrada (ADR-050).
 *
 * Só este arquivo importa o `gsap`, e por `import()`: o Vite gera um chunk
 * separado, que não pesa na primeira pintura (o LCP da home é o texto do
 * hero). O chunk é pré-carregado quando o navegador fica ocioso; um clique
 * antes disso só espera o chunk chegar.
 */
import type { gsap as Gsap } from 'gsap';

export type GsapApi = typeof Gsap;

let loaded: GsapApi | null = null;
let pending: Promise<GsapApi> | null = null;

export function loadGsap(): Promise<GsapApi> {
  if (!pending) {
    pending = import('gsap').then(
      (m) => {
        loaded = m.gsap;
        return m.gsap;
      },
      (err: unknown) => {
        pending = null;
        throw err;
      },
    );
  }
  return pending;
}

export function gsapIfLoaded(): GsapApi | null {
  return loaded;
}

/** Roda `fn` com o GSAP: na hora se já carregou, senão quando chegar. */
export function withGsap(fn: (gsap: GsapApi) => void): void {
  if (loaded) {
    fn(loaded);
    return;
  }
  loadGsap().then(fn, () => {});
}

let preloadScheduled = false;

/** Agenda o download do GSAP para quando o navegador ficar ocioso. */
export function preloadGsapWhenIdle(): void {
  if (preloadScheduled || loaded || typeof window === 'undefined') return;
  preloadScheduled = true;
  const start = () => {
    loadGsap().catch(() => {
      preloadScheduled = false;
    });
  };
  const w = window as Window & {
    requestIdleCallback?: (
      cb: () => void,
      opts?: { timeout: number },
    ) => number;
  };
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(start, { timeout: 4000 });
  } else {
    window.setTimeout(start, 1500);
  }
}
