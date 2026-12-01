/**
 * Preferências do visitante lidas na hora do evento (ADR-050).
 *
 * Sem `matchMedia` (jsdom, navegador antigo) vale o caminho seguro:
 * movimento reduzido e sem ponteiro fino. O site fica como era antes do
 * GSAP.
 */
function matches(query: string, fallback: boolean): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
    return fallback;
  return window.matchMedia(query).matches;
}

export function prefersReducedMotion(): boolean {
  return matches('(prefers-reduced-motion: reduce)', true);
}

/** Mouse ou trackpad (o ímã e o preenchimento não fazem sentido no toque). */
export function hasFinePointer(): boolean {
  return matches('(hover: hover) and (pointer: fine)', false);
}
