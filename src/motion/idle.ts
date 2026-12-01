/**
 * Depois do `load` e no ócio (Fatia 7, ADR-051).
 *
 * O `whenIdle` do GSAP (ADR-050) roda no primeiro ócio, que pode vir antes
 * do evento `load`. O chunk do globo é o maior pedido opcional da home e
 * não pode disputar banda com o que a página ainda está baixando, então
 * espera os dois: primeiro o `load`, depois o ócio. Devolve a função que
 * cancela (o componente desmonta antes disso ao sair da home).
 */
type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

export function afterLoadAndIdle(fn: () => void): () => void {
  const w = window as IdleWindow;
  let cancelled = false;
  let idleHandle: number | null = null;
  let timer: number | null = null;

  const run = () => {
    if (!cancelled) fn();
  };
  const idle = () => {
    window.removeEventListener('load', idle);
    if (cancelled) return;
    if (typeof w.requestIdleCallback === 'function') {
      idleHandle = w.requestIdleCallback(run, { timeout: 4000 });
    } else {
      timer = window.setTimeout(run, 1500);
    }
  };

  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle);

  return () => {
    cancelled = true;
    window.removeEventListener('load', idle);
    if (idleHandle !== null && typeof w.cancelIdleCallback === 'function') {
      w.cancelIdleCallback(idleHandle);
    }
    if (timer !== null) window.clearTimeout(timer);
  };
}
