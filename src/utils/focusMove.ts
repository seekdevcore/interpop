/**
 * Foco por código. O botão que faz uma ação costuma sumir com ela (a linha
 * sai da lista, a última página chegou, o formulário deu lugar à
 * confirmação), e o foco cairia no início da página.
 */
import { useCallback, useEffect, useState, type RefObject } from 'react';

/** Leva o foco e a tela. O elemento precisa aceitar foco (`tabIndex={-1}`). */
export function moveFocus(
  element: HTMLElement | null,
  block: ScrollLogicalPosition = 'nearest',
) {
  if (!element) return;
  // `instant`: o site rola suave (global.css) mesmo com movimento reduzido.
  const show = () => element.scrollIntoView({ block, behavior: 'instant' });
  element.focus({ preventScroll: true });
  show();
  // Se a página ainda rolava suave (Tab até o botão e Enter logo em seguida),
  // o Chrome soma o resto dessa rolagem, e o elemento sai da tela.
  requestAnimationFrame(() => {
    if (document.activeElement === element) show();
  });
}

/**
 * O foco ainda é do botão que pediu mais itens? Vale também se ele caiu no
 * `body`: o botão sumiu da tela, ou o Safari não o focou no clique. Se a
 * pessoa já foi para outro lugar, quem chama não deve puxar o foco.
 */
export function focusIsStillOn(button: HTMLElement) {
  const at = document.activeElement;
  return !at || at === button || at === document.body;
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
