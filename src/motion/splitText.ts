/**
 * SplitText fora do pacote de entrada (Fatia 6b, ADR-050 regra 3).
 *
 * O plugin vem por `import()`, num chunk próprio (3,4 kB gzip), e é
 * registrado no mesmo GSAP do resto do site. Só o texto que sobe linha a
 * linha (manifesto da home, título do artigo) o usa.
 */
import type { SplitText as SplitTextClass } from 'gsap/SplitText';
import { loadGsap, whenIdle, type GsapApi } from './gsap';

export interface SplitTextApi {
  gsap: GsapApi;
  SplitText: typeof SplitTextClass;
}

let loaded: SplitTextApi | null = null;
let pending: Promise<SplitTextApi> | null = null;

export function loadSplitText(): Promise<SplitTextApi> {
  if (!pending) {
    pending = Promise.all([loadGsap(), import('gsap/SplitText')]).then(
      ([gsap, m]) => {
        gsap.registerPlugin(m.SplitText);
        loaded = { gsap, SplitText: m.SplitText };
        return loaded;
      },
      (err: unknown) => {
        pending = null;
        throw err;
      },
    );
  }
  return pending;
}

export function splitTextIfLoaded(): SplitTextApi | null {
  return loaded;
}

let preloadScheduled = false;

/** Agenda o download do SplitText (e do GSAP) para o ócio do navegador. */
export function preloadSplitTextWhenIdle(): void {
  if (preloadScheduled || loaded || typeof window === 'undefined') return;
  preloadScheduled = true;
  whenIdle(() => {
    loadSplitText().catch(() => {
      preloadScheduled = false;
    });
  });
}
