/**
 * Texto que sobe linha a linha, de trás de uma máscara (Fatia 6b).
 *
 * Usado no manifesto da home e no título do artigo. Regras:
 * - Carga fria fica parada. Se o SplitText não estava na memória quando a
 *   página montou, o texto já foi pintado (é o LCP) e não some para subir.
 *   A subida só acontece na navegação dentro do site, depois do
 *   pré-carregamento no ócio.
 * - Movimento reduzido: parado.
 * - O plugin só é pedido quando há texto: no artigo, depois que os dados
 *   chegam, sem disputar a rede com eles.
 * - Só transform (`yPercent`), sem opacidade: nada de CLS. A máscara de cada
 *   linha corta o texto enquanto ele sobe.
 * - O leitor de tela lê a frase inteira: o SplitText põe `aria-label` no
 *   elemento e `aria-hidden` nas linhas. No fim, o HTML original volta.
 * - Uma vez por `key`: re-render não repete; um texto novo sobe de novo.
 */
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { prefersReducedMotion } from './media';
import { preloadSplitTextWhenIdle, splitTextIfLoaded } from './splitText';

export interface LineRevealOptions {
  duration: number;
  stagger: number;
  delay?: number;
}

export function useLineReveal<T extends HTMLElement>(
  ref: RefObject<T | null>,
  key: string | null | undefined,
  { duration, stagger, delay = 0 }: LineRevealOptions,
): void {
  const [readyAtMount] = useState(() => splitTextIfLoaded() !== null);

  // Só pede o plugin quando há texto: no artigo, enquanto os dados chegam,
  // ele não disputa a rede com eles nem com a capa (o LCP).
  const hasText = Boolean(key);
  useEffect(() => {
    if (hasText && !prefersReducedMotion()) preloadSplitTextWhenIdle();
  }, [hasText]);

  useLayoutEffect(() => {
    const el = ref.current;
    const api = splitTextIfLoaded();
    if (!key || !el || !readyAtMount || !api || prefersReducedMotion()) return;
    const { gsap, SplitText } = api;
    const split = SplitText.create(el, {
      type: 'lines',
      mask: 'lines',
      autoSplit: true,
      // Devolver a animação deixa o SplitText retomá-la do mesmo ponto se o
      // texto for redividido no meio (fonte que chega, tela que gira).
      onSplit: (self) =>
        gsap.fromTo(
          self.lines,
          { yPercent: 110 },
          {
            yPercent: 0,
            // O ponto de partida é escrito já, dentro do layout effect: a
            // linha nunca é pintada no lugar final antes de descer.
            lazy: false,
            duration,
            ease: 'expo.out',
            stagger,
            delay,
            onComplete: () => self.revert(),
          },
        ),
    });
    return () => {
      split.revert();
    };
  }, [ref, key, readyAtMount, duration, stagger, delay]);
}
