/**
 * Foco por código no Painel. O botão que faz uma ação costuma sumir com ela
 * (a linha sai da lista, a permissão foi perdida), e o foco cairia no início
 * da página.
 */
import { useCallback, useEffect, useState, type RefObject } from 'react';

/** Leva o foco e a tela. O elemento precisa aceitar foco (`tabIndex={-1}`). */
export function moveFocus(
  element: HTMLElement | null,
  block: ScrollLogicalPosition = 'nearest',
) {
  element?.focus({ preventScroll: true });
  // `instant`: o site rola suave (global.css) mesmo com movimento reduzido.
  element?.scrollIntoView({ block, behavior: 'instant' });
}

/**
 * Devolve uma função que leva o foco depois da próxima renderização, quando o
 * destino já está na tela e o Modal já devolveu o foco a quem o abriu.
 */
export function useFocusMove() {
  const [move, setMove] = useState<{ to: RefObject<HTMLElement | null> }>();
  useEffect(() => {
    if (move) moveFocus(move.to.current);
  }, [move]);
  return useCallback(
    (to: RefObject<HTMLElement | null>) => setMove({ to }),
    [],
  );
}
