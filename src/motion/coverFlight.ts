/**
 * Capa que voa do card até o artigo e volta (Fatia 6c, ADR-050).
 *
 * Como funciona:
 * - No clique do card, antes de navegar, uma cópia da imagem do card
 *   (`img.cover-flight`, fixa na tela, `aria-hidden`, sem receber clique)
 *   fica sobre ele. Quando a capa do artigo monta e decodifica, a capa
 *   de verdade fica escondida (`visibility`, o layout não muda) e a cópia
 *   voa até ela. No fim, a capa aparece e a cópia sai.
 * - Na volta (link do artigo ou botão voltar do navegador), se o destino
 *   for a página de onde o card foi clicado, a cópia sai da capa do artigo
 *   e pousa no mesmo card.
 *
 * Regras:
 * - Sem voo, e a navegação segue igual: movimento reduzido, GSAP fora da
 *   memória, clique com tecla modificadora ou outro botão, imagem do card
 *   ainda não carregada, card sem capa, card ou capa fora da tela.
 * - Nada fica invisível nem duplicado: artigo sem capa, artigo ou lista que
 *   demora, nova navegação, rolagem, toque ou tecla no meio do voo
 *   encerram o voo e devolvem a visibilidade de tudo.
 * - O foco não muda, e a cópia fica fora da árvore de leitura.
 *
 * Sem o plugin Flip: a cópia é fixa na tela (`left`/`top` 0, movida por
 * `transform`), então o voo é um `gsap.to` de um retângulo da tela a outro,
 * medido com `getBoundingClientRect`. É a mesma conta que o `Flip.fit` faria
 * aqui, sem os 9 kB gzip do plugin (ADR-050, Fatia 6c). Se o destino andar
 * no meio do voo, a cópia acompanha e pousa onde ele está.
 */
import { useCallback, useEffect, useRef, type MouseEvent } from 'react';
import { gsapIfLoaded, preloadGsapWhenIdle, type GsapApi } from './gsap';
import { prefersReducedMotion } from './media';
import { CASCADE_SHOW_EVENT } from './useCascade';

/** Tempos do voo (os testes encurtam a espera). */
export const coverFlightTiming = {
  /** Quanto a cópia espera o destino (artigo ou lista) chegar, em ms. */
  waitMs: 1500,
  /** Quanto o voo espera a capa decodificar antes de sair, em ms. */
  decodeMs: 600,
  /** Duração do voo, em s. */
  duration: 0.7,
};

export type CoverState = 'loading' | 'cover' | 'none';

interface Origin {
  slug: string;
  /** Página do card (caminho + busca). A volta só voa para ela. */
  from: string;
  /** Posição do card entre os cards do mesmo artigo na página. */
  index: number;
}

interface Hidden {
  el: HTMLElement;
  visibility: string;
}

interface Flight {
  slug: string;
  dir: 'forward' | 'back';
  proxy: HTMLImageElement;
  gsap: GsapApi;
  index: number;
  hidden: Hidden[];
  target: HTMLElement | null;
  tween: { kill(): unknown } | null;
  timer: number;
  scheduled: boolean;
  unlisten: () => void;
}

let origin: Origin | null = null;
let flight: Flight | null = null;
/** Caixas de imagem dos cards montados, por artigo. */
const cards = new Map<string, Set<HTMLElement>>();

const here = () => window.location.pathname + window.location.search;

function onScreen(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return (
    r.width > 0 &&
    r.height > 0 &&
    r.bottom > 0 &&
    r.right > 0 &&
    r.top < window.innerHeight &&
    r.left < window.innerWidth
  );
}

function isLoaded(img: HTMLImageElement | null): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

const px = (value: string) => parseFloat(value) || 0;
const CORNERS = [
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomRightRadius',
  'borderBottomLeftRadius',
] as const;

/**
 * Raio visível de cada canto: o do próprio elemento ou o de um ancestral
 * que corta o conteúdo e tem o mesmo canto (o card arredonda a imagem).
 */
function visibleRadius(el: Element): string {
  const r = el.getBoundingClientRect();
  const own = getComputedStyle(el);
  const out = CORNERS.map((c) => px(own[c]));
  const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
  let node = el.parentElement;
  for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
    const cs = getComputedStyle(node);
    if (cs.overflow === 'visible' || cs.overflow === '') continue;
    const p = node.getBoundingClientRect();
    const top = near(p.top, r.top);
    const bottom = near(p.bottom, r.bottom);
    const left = near(p.left, r.left);
    const right = near(p.right, r.right);
    const hits = [top && left, top && right, bottom && right, bottom && left];
    CORNERS.forEach((c, i) => {
      if (hits[i]) out[i] = Math.max(out[i], px(cs[c]));
    });
  }
  return out.map((v) => `${v}px`).join(' ');
}

/** Imagem pronta para pintar, ou o tempo acabou. `false`: falhou. */
function waitDecoded(img: HTMLImageElement, ms: number): Promise<boolean> {
  if (isLoaded(img) && typeof img.decode !== 'function') {
    return Promise.resolve(true);
  }
  return new Promise<boolean>((resolve) => {
    const timer = window.setTimeout(() => resolve(true), ms);
    const done = (ok: boolean) => {
      window.clearTimeout(timer);
      resolve(ok);
    };
    if (typeof img.decode === 'function') {
      img.decode().then(
        () => done(true),
        () => done(isLoaded(img)),
      );
    } else {
      img.addEventListener('load', () => done(true), { once: true });
      img.addEventListener('error', () => done(false), { once: true });
    }
  });
}

function makeProxy(
  gsap: GsapApi,
  img: HTMLImageElement,
  box: Element,
): HTMLImageElement {
  const r = box.getBoundingClientRect();
  const proxy = document.createElement('img');
  proxy.className = 'cover-flight';
  proxy.alt = '';
  proxy.setAttribute('aria-hidden', 'true');
  proxy.decoding = 'sync';
  proxy.src = img.currentSrc || img.getAttribute('src') || img.src;
  Object.assign(proxy.style, {
    position: 'fixed',
    left: '0px',
    top: '0px',
    margin: '0px',
    // Abaixo da barra de navegação: a capa passa por baixo dela.
    zIndex: 'calc(var(--z-navbar, 200) - 1)',
    pointerEvents: 'none',
    objectFit: 'cover',
    maxWidth: 'none',
    maxHeight: 'none',
    willChange: 'transform',
    borderRadius: visibleRadius(box),
    width: `${r.width}px`,
    height: `${r.height}px`,
  });
  // Na página antes do `gsap.set`: solta e sem tamanho, o GSAP a penduraria
  // no <html> por um instante para medir, e ela entraria duas vezes no DOM.
  document.body.appendChild(proxy);
  gsap.set(proxy, {
    x: r.left,
    y: r.top,
    width: r.width,
    height: r.height,
  });
  return proxy;
}

function hide(f: Flight, el: HTMLElement) {
  if (f.hidden.some((h) => h.el === el)) return;
  f.hidden.push({ el, visibility: el.style.visibility });
  el.style.visibility = 'hidden';
}

function restore(f: Flight, keep?: HTMLElement) {
  f.hidden = f.hidden.filter((h) => {
    if (h.el === keep) return true;
    h.el.style.visibility = h.visibility;
    return false;
  });
}

/**
 * Rolagem, toque, clique ou tecla no meio do voo: a cópia, fixa na tela,
 * ficaria fora do lugar. Redimensionar só conta se a largura mudar (a barra
 * de endereço do celular mexe só na altura).
 */
function listen(f: Flight) {
  const width = window.innerWidth;
  const stop = () => {
    if (flight === f) endFlight();
  };
  const onResize = () => {
    if (window.innerWidth !== width) stop();
  };
  const opts: AddEventListenerOptions = { capture: true, passive: true };
  window.addEventListener('wheel', stop, opts);
  window.addEventListener('pointerdown', stop, opts);
  window.addEventListener('keydown', stop, opts);
  window.addEventListener('resize', onResize, opts);
  f.unlisten = () => {
    window.removeEventListener('wheel', stop, opts);
    window.removeEventListener('pointerdown', stop, opts);
    window.removeEventListener('keydown', stop, opts);
    window.removeEventListener('resize', onResize, opts);
  };
}

function begin(
  gsap: GsapApi,
  proxy: HTMLImageElement,
  slug: string,
  dir: Flight['dir'],
  index: number,
): Flight {
  const f: Flight = {
    slug,
    dir,
    proxy,
    gsap,
    index,
    hidden: [],
    target: null,
    tween: null,
    timer: 0,
    scheduled: false,
    unlisten: () => {},
  };
  flight = f;
  // O destino não chegou a tempo: a cópia esmaece.
  f.timer = window.setTimeout(() => {
    if (flight === f) fade(f);
  }, coverFlightTiming.waitMs);
  listen(f);
  return f;
}

/** Encerra o voo na hora: nada escondido, nenhuma cópia na tela. */
function endFlight() {
  const f = flight;
  flight = null;
  if (f) {
    f.tween?.kill();
    window.clearTimeout(f.timer);
    f.unlisten();
    restore(f);
  }
  const gsap = gsapIfLoaded();
  document.querySelectorAll('img.cover-flight').forEach((proxy) => {
    gsap?.killTweensOf(proxy);
    proxy.remove();
  });
}

/** O voo não acontece: o que estava escondido aparece e a cópia esmaece. */
function fade(f: Flight) {
  if (flight === f) flight = null;
  f.tween?.kill();
  window.clearTimeout(f.timer);
  f.unlisten();
  restore(f);
  f.gsap.to(f.proxy, {
    autoAlpha: 0,
    scale: 0.96,
    duration: 0.3,
    ease: 'power1.out',
    overwrite: true,
    onComplete: () => f.proxy.remove(),
  });
}

/** A cópia pousou: o destino aparece por baixo e ela sai rápido. */
function finish(f: Flight, img: HTMLImageElement | null) {
  const reveal = () => {
    if (flight !== f) return;
    flight = null;
    window.clearTimeout(f.timer);
    f.unlisten();
    restore(f);
    f.gsap.to(f.proxy, {
      autoAlpha: 0,
      duration: 0.12,
      ease: 'none',
      onComplete: () => f.proxy.remove(),
    });
  };
  if (img) waitDecoded(img, 400).then(reveal);
  else reveal();
}

function fly(f: Flight, target: HTMLElement, img: HTMLImageElement | null) {
  window.clearTimeout(f.timer);
  if (!onScreen(target)) {
    fade(f);
    return;
  }
  f.target = target;
  // A cópia é fixa em left/top 0: x/y são a posição na tela.
  const end = boxOf(target);
  // O destino pode andar durante o voo (o card assenta depois do hover, o
  // texto acima da capa termina de montar). A cada quadro, a cópia soma ao
  // caminho a diferença entre a caixa de agora e a da saída, na proporção do
  // voo: sai do mesmo lugar e pousa exatamente onde o destino está.
  let now: Box | null = null;
  const live = () => {
    if (!now) {
      const b = boxOf(target);
      now = b.width > 0 ? b : end;
    }
    return now;
  };
  let tween: { ratio: number } | null = null;
  const follow = (k: keyof Box) =>
    f.gsap.utils.unitize(
      (v: number) => v + (live()[k] - end[k]) * (tween?.ratio ?? 0),
    );
  tween = f.tween = f.gsap.to(f.proxy, {
    ...end,
    borderRadius: visibleRadius(target),
    duration: coverFlightTiming.duration,
    ease: 'power3.inOut',
    overwrite: true,
    modifiers: {
      x: follow('x'),
      y: follow('y'),
      width: follow('width'),
      height: follow('height'),
    },
    // Uma medida por quadro: a próxima é lida no quadro seguinte.
    onUpdate: () => {
      now = null;
    },
    onComplete: () => finish(f, img),
  });
}

/* ------------------------------------------------------------------ ida */

function startFromCard(
  event: MouseEvent<HTMLElement>,
  box: HTMLElement | null,
  slug: string,
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  endFlight();
  if (!box) {
    origin = null;
    return;
  }
  const index = Math.max(0, boxesOf(slug).indexOf(box));
  origin = { slug, from: here(), index };

  const gsap = gsapIfLoaded();
  const img = box.querySelector('img');
  if (!gsap || prefersReducedMotion() || !isLoaded(img) || !onScreen(box)) {
    return;
  }
  begin(gsap, makeProxy(gsap, img, box), slug, 'forward', index);
}

/** A capa do artigo montou: se a cópia espera por ela, voa. */
function attachCover(img: HTMLImageElement, slug: string): () => void {
  const path = window.location.pathname;
  const f = flight;
  if (f && f.dir === 'forward' && f.slug === slug && !f.target) {
    f.target = img;
    if (!onScreen(img)) {
      fade(f);
    } else {
      hide(f, img);
      // A legenda fica sobre a capa: sem a imagem por baixo, seria texto
      // claro solto na página. Some e volta junto com a capa.
      img
        .closest('figure')
        ?.querySelectorAll<HTMLElement>('figcaption')
        .forEach((caption) => hide(f, caption));
      waitDecoded(img, coverFlightTiming.decodeMs).then((ok) => {
        if (flight !== f) return;
        if (ok) fly(f, img, img);
        else fade(f);
      });
    }
  }
  return () => detachCover(img, slug, path);
}

/** A capa do artigo desmontou: saída do artigo, talvez com voo de volta. */
function detachCover(img: HTMLImageElement, slug: string, path: string) {
  if (window.location.pathname === path) {
    // Ainda no artigo (StrictMode remonta o ref): só some se o voo perdeu
    // o destino de verdade.
    requestAnimationFrame(() => {
      if (!img.isConnected && flight?.target === img) endFlight();
    });
    return;
  }
  const o = origin?.slug === slug ? origin : null;
  if (o) origin = null;
  if (flight?.target === img) {
    endFlight();
    return;
  }
  const gsap = gsapIfLoaded();
  if (
    !o ||
    o.from !== here() ||
    !gsap ||
    prefersReducedMotion() ||
    !isLoaded(img) ||
    !onScreen(img)
  ) {
    return;
  }
  endFlight();
  const f = begin(gsap, makeProxy(gsap, img, img), slug, 'back', o.index);
  if (boxesOf(slug).length) scheduleLanding(f);
}

/** O artigo saiu (sem capa montada): a cópia que esperava por ele some. */
function leaveArticle(slug: string, path: string) {
  if (window.location.pathname === path) return;
  if (flight?.dir === 'forward' && flight.slug === slug) endFlight();
}

/** O artigo chegou sem capa (ou falhou): a cópia esmaece. */
function dropForward(slug: string) {
  const f = flight;
  if (f && f.dir === 'forward' && f.slug === slug && !f.target) fade(f);
}

/* ---------------------------------------------------------------- volta */

function boxesOf(slug: string): HTMLElement[] {
  return [...(cards.get(slug) ?? [])]
    .filter((box) => box.isConnected)
    .sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
}

function attachCard(box: HTMLElement, slug: string): () => void {
  let set = cards.get(slug);
  if (!set) {
    set = new Set();
    cards.set(slug, set);
  }
  set.add(box);
  const f = flight;
  if (f && f.dir === 'back' && f.slug === slug) {
    // O card do pouso fica escondido já ao montar: não pisca antes de a
    // cópia chegar. Os cards montam na ordem do documento.
    const img = box.querySelector('img');
    if (img && boxesOf(slug).indexOf(box) === f.index) hide(f, img);
    if (!f.scheduled) scheduleLanding(f);
  }
  return () => {
    const current = cards.get(slug);
    current?.delete(box);
    if (current?.size === 0) cards.delete(slug);
    if (flight && flight.target === box) endFlight();
  };
}

/**
 * Pouso no próximo quadro, depois de a lista montar e de a página voltar
 * ao topo (ScrollToHashOrTop).
 */
function scheduleLanding(f: Flight) {
  f.scheduled = true;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (flight === f) land(f);
    }),
  );
}

function land(f: Flight) {
  const boxes = boxesOf(f.slug);
  if (boxes.length === 0) {
    // A lista saiu de novo: espera a próxima ou o tempo acabar.
    f.scheduled = false;
    return;
  }
  const box = boxes[f.index] ?? boxes[0];
  // A cascata (Fatia 6b) mostra este card na hora, parado.
  box.dispatchEvent(new CustomEvent(CASCADE_SHOW_EVENT, { bubbles: true }));
  const img = box.querySelector('img');
  if (!img || !onScreen(box)) {
    fade(f);
    return;
  }
  restore(f, img);
  hide(f, img);
  fly(f, box, img);
}

/* ---------------------------------------------------------------- hooks */

/**
 * Card que lança a capa. `attachBox` vai no `ref` da caixa da imagem;
 * `onClick`, no link do card. `enabled`: o card tem capa (não a imagem de
 * reserva).
 */
export function useCardFlight(slug: string, enabled: boolean) {
  const box = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (enabled && !prefersReducedMotion()) preloadGsapWhenIdle();
  }, [enabled]);

  const attachBox = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return undefined;
      box.current = el;
      const detach = enabled ? attachCard(el, slug) : () => {};
      return () => {
        detach();
        if (box.current === el) box.current = null;
      };
    },
    [slug, enabled],
  );

  const onClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      startFromCard(event, enabled ? box.current : null, slug);
    },
    [slug, enabled],
  );

  return { attachBox, onClick };
}

/**
 * Capa do artigo, destino da ida e ponto de partida da volta. Devolve o
 * ref da `<img>` da capa. `state`: `loading` enquanto o artigo não chegou,
 * `cover` com a capa na tela, `none` sem capa (ou com erro).
 */
export function useCoverFlight(slug: string | undefined, state: CoverState) {
  useEffect(() => {
    if (slug && state === 'none') dropForward(slug);
  }, [slug, state]);

  useEffect(() => {
    if (!slug) return undefined;
    const path = window.location.pathname;
    return () => leaveArticle(slug, path);
  }, [slug]);

  const ready = state === 'cover';
  return useCallback(
    (img: HTMLImageElement | null) => {
      if (!img || !slug || !ready) return undefined;
      return attachCover(img, slug);
    },
    [slug, ready],
  );
}
