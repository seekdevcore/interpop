/**
 * Cards em cascata na primeira vez que aparecem (Fatia 6b).
 *
 * Devolve um ref de callback para o contêiner da lista. Regras:
 * - Nada fica invisível sem o GSAP. O estado escondido (opacity 0, alguns
 *   px abaixo) só é posto quando a animação vai mesmo rodar. Não há
 *   `opacity: 0` no CSS.
 * - O que já foi pintado não some para entrar de novo. Os itens que estão na
 *   tela só entram se o GSAP já estava na memória quando o componente montou
 *   (navegação dentro do site). Na carga fria, eles ficam parados, inclusive
 *   os do pé da tela, abaixo da linha de entrada; só os que estão fora da
 *   tela se escondem quando o GSAP chega e entram quando chegam à linha de
 *   entrada.
 * - Movimento reduzido ou navegador sem IntersectionObserver: parado.
 * - Só opacity e transform: o layout não muda (CLS zero). Escondido com
 *   opacity, o item continua na árvore de leitura e focável; o foco do
 *   teclado mostra o item na hora, e a impressão mostra tudo.
 * - Uma vez por montagem. Uma lista que troca de elemento (filtro, nova
 *   busca) aparece parada.
 * - O evento `CASCADE_SHOW_EVENT`, disparado de dentro de um item, mostra
 *   aquele item na hora, parado (a capa que voa pousa nele, Fatia 6c).
 */
import { useCallback, useRef, useState } from 'react';
import {
  gsapIfLoaded,
  onGsapLoaded,
  preloadGsapWhenIdle,
  type GsapApi,
} from './gsap';
import { prefersReducedMotion } from './media';

export interface CascadeOptions {
  /** Itens que entram. Padrão: os filhos diretos do contêiner. */
  items?: (container: HTMLElement) => HTMLElement[];
  /**
   * `items`: cada item entra quando chega à linha de entrada.
   * `container`: os itens entram juntos quando o contêiner chega (carrossel).
   */
  trigger?: 'items' | 'container';
  /** Linha de entrada, em fração da altura da tela. Padrão: 0,95. */
  start?: number;
  /** Deslocamento inicial, em px. Padrão: 24. */
  y?: number;
  duration?: number;
  stagger?: number;
}

type Settings = Required<CascadeOptions>;

/**
 * Pedido de "mostre este item agora, parado" (Fatia 6c): a capa que volta
 * do artigo pousa num card que ainda não entrou. Dispare com `bubbles`.
 */
export const CASCADE_SHOW_EVENT = 'cascade:show';

const childrenOf = (el: HTMLElement) =>
  Array.from(el.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement,
  );

export function useCascade<T extends HTMLElement>(
  options: CascadeOptions = {},
): (el: T | null) => (() => void) | undefined {
  // As opções valem as da primeira renderização: o ref fica estável e um
  // re-render não refaz a entrada.
  const [settings] = useState<Settings>(() => ({
    items: options.items ?? childrenOf,
    trigger: options.trigger ?? 'items',
    start: options.start ?? 0.95,
    y: options.y ?? 24,
    duration: options.duration ?? 0.55,
    stagger: options.stagger ?? 0.07,
  }));
  const [gsapAtMount] = useState(() => gsapIfLoaded() !== null);
  const armedEl = useRef<T | null>(null);

  return useCallback(
    (el: T | null) => {
      if (!el) return undefined;
      // Outro elemento depois do primeiro: lista trocada, aparece parada. O
      // mesmo elemento de novo (StrictMode) arma de novo.
      if (armedEl.current && armedEl.current !== el) return undefined;
      armedEl.current = el;
      if (prefersReducedMotion()) return undefined;
      preloadGsapWhenIdle();
      return arm(el, settings, gsapAtMount);
    },
    [settings, gsapAtMount],
  );
}

function arm(
  container: HTMLElement,
  settings: Settings,
  gsapAtMount: boolean,
): () => void {
  const { start, y, duration, stagger, trigger } = settings;
  const hasObserver = typeof window.IntersectionObserver === 'function';
  const rootMargin = `0px 0px -${Math.round((1 - start) * 100)}% 0px`;
  const entryLine = () => window.innerHeight * start;
  const isBelow = (node: HTMLElement) =>
    node.getBoundingClientRect().top >= entryLine();
  /** Fora da tela, abaixo dela: nunca foi visto. */
  const isOffScreen = (node: HTMLElement) =>
    node.getBoundingClientRect().top >= window.innerHeight;
  const isOnScreen = (node: HTMLElement) => {
    const r = node.getBoundingClientRect();
    return r.bottom > 0 && r.top < entryLine();
  };

  let gsap: GsapApi | null = null;
  let observer: IntersectionObserver | null = null;
  let unsubscribe: (() => void) | null = null;
  /** Escondidos, esperando a vez. */
  const waiting = new Set<HTMLElement>();
  /** Todo item que ganhou estilo, com a transição inline que ele tinha. */
  const touched = new Map<HTMLElement, string>();

  const hide = (items: HTMLElement[]) => {
    items.forEach((item) => {
      if (!touched.has(item)) touched.set(item, item.style.transition);
      // A transição do CSS (hover do card) brigaria com o GSAP.
      item.style.transition = 'none';
    });
    // `immediateRender`: o estado escondido entra na hora, sem esperar o
    // próximo tique do GSAP (nem a linha do tempo global, se estiver parada).
    gsap!.set(items, { opacity: 0, y, immediateRender: true });
  };

  /**
   * `instant`: o navegador calcula o estilo limpo antes de a transição do
   * CSS voltar, para o card não deslizar os px que faltavam.
   */
  const clear = (items: HTMLElement[], instant = false) => {
    if (!gsap) return;
    const mine = items.filter((item) => touched.has(item));
    if (mine.length === 0) return;
    gsap.set(mine, { clearProps: 'opacity,transform', immediateRender: true });
    if (instant) void mine[0].offsetWidth;
    mine.forEach((item) => {
      item.style.transition = touched.get(item) ?? '';
      touched.delete(item);
    });
  };

  /** Mostra na hora, sem animar (foco do teclado, impressão, desmontagem). */
  const showNow = (items: HTMLElement[], instant = false) => {
    items.forEach((item) => {
      waiting.delete(item);
      if (trigger === 'items') observer?.unobserve(item);
    });
    if (gsap && items.length) gsap.killTweensOf(items);
    clear(items, instant);
  };

  const play = (items: HTMLElement[]) => {
    gsap!.to(items, {
      opacity: 1,
      y: 0,
      duration,
      stagger,
      ease: 'power3.out',
      overwrite: true,
      onComplete: () => clear(items),
    });
  };

  const onItemsEnter: IntersectionObserverCallback = (entries) => {
    const ready = entries
      .filter((e) => e.isIntersecting)
      .map((e) => e.target as HTMLElement)
      .filter((item) => waiting.has(item))
      .sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      );
    if (ready.length === 0) return;
    ready.forEach((item) => {
      waiting.delete(item);
      observer?.unobserve(item);
    });
    play(ready);
  };

  const onContainerEnter: IntersectionObserverCallback = (entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    observer?.disconnect();
    const ready = [...waiting];
    waiting.clear();
    if (ready.length) play(ready);
  };

  const wait = (items: HTMLElement[], target: 'items' | 'container') => {
    hide(items);
    items.forEach((item) => waiting.add(item));
    observer = new IntersectionObserver(
      target === 'items' ? onItemsEnter : onContainerEnter,
      { rootMargin },
    );
    if (target === 'items') items.forEach((item) => observer!.observe(item));
    else observer.observe(container);
  };

  /**
   * `onScreenToo`: o GSAP já estava na memória ao montar, nada foi pintado
   * ainda. Sem ele (carga fria), o que está na tela já foi visto: só se
   * esconde o que está abaixo dela, mesmo o que passou da linha de entrada
   * mas aparece no pé da tela.
   */
  const begin = (api: GsapApi, onScreenToo: boolean) => {
    gsap = api;
    const focused = (item: HTMLElement) =>
      item.contains(document.activeElement);
    const waitsBelow = onScreenToo ? isBelow : isOffScreen;

    if (trigger === 'container') {
      const items = settings.items(container);
      if (items.length === 0) return;
      if (waitsBelow(container)) {
        if (hasObserver) wait(items, 'container');
      } else if (onScreenToo && isOnScreen(container)) {
        hide(items);
        play(items);
      }
      return;
    }

    const items = settings.items(container);
    const now = onScreenToo ? items.filter(isOnScreen) : [];
    const later = hasObserver
      ? items.filter((item) => waitsBelow(item) && !focused(item))
      : [];
    if (now.length) {
      hide(now);
      play(now);
    }
    if (later.length) wait(later, 'items');
  };

  const onFocusIn = (event: FocusEvent) => {
    const target = event.target as Node | null;
    if (!target || waiting.size === 0) return;
    // Contêiner como gatilho: foco em qualquer ponto dele (o trilho do
    // carrossel é focável) mostra o grupo todo.
    const hit =
      trigger === 'container'
        ? [...waiting]
        : [...waiting].filter((item) => item.contains(target));
    if (hit.length) showNow(hit);
  };
  const onBeforePrint = () => showNow([...touched.keys()]);
  const onShow = (event: Event) => {
    const target = event.target as Node | null;
    if (!target) return;
    const hit = [...touched.keys()].filter((item) => item.contains(target));
    if (hit.length) showNow(hit, true);
  };

  container.addEventListener('focusin', onFocusIn);
  container.addEventListener(CASCADE_SHOW_EVENT, onShow);
  window.addEventListener('beforeprint', onBeforePrint);

  const loaded = gsapIfLoaded();
  if (gsapAtMount && loaded) {
    begin(loaded, true);
  } else {
    unsubscribe = onGsapLoaded((api) => {
      unsubscribe = null;
      if (container.isConnected) begin(api, false);
    });
  }

  return () => {
    unsubscribe?.();
    observer?.disconnect();
    container.removeEventListener('focusin', onFocusIn);
    container.removeEventListener(CASCADE_SHOW_EVENT, onShow);
    window.removeEventListener('beforeprint', onBeforePrint);
    showNow([...touched.keys()]);
    waiting.clear();
  };
}
