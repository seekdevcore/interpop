/**
 * Efeitos de botão portados da réplica animada (Fatia 6a, ADR-050).
 *
 * Cada função liga ouvintes nativos no elemento e devolve a limpeza. O
 * movimento reduzido é lido na hora do evento: quem liga a preferência com
 * a página aberta para de ver o movimento no próximo gesto.
 */
import { gsapIfLoaded, withGsap } from './gsap';
import { hasFinePointer, prefersReducedMotion } from './media';

type Cleanup = () => void;

function on<K extends keyof HTMLElementEventMap>(
  el: HTMLElement,
  type: K,
  fn: (e: HTMLElementEventMap[K]) => void,
): Cleanup {
  el.addEventListener(type, fn);
  return () => el.removeEventListener(type, fn);
}

function isDisabled(el: HTMLElement): boolean {
  return el.matches(':disabled, [aria-disabled="true"]');
}

function killTweensOf(...targets: (Element | null)[]) {
  const gsap = gsapIfLoaded();
  if (gsap) gsap.killTweensOf(targets.filter(Boolean));
}

/** Mola: encolhe ao apertar (ponteiro ou Enter/Espaço) e volta com elástico. */
export function attachSpring(el: HTMLElement): Cleanup {
  let pressed = false;
  const down = () => {
    if (prefersReducedMotion() || isDisabled(el)) return;
    pressed = true;
    withGsap((gsap) =>
      gsap.to(el, {
        scale: 0.94,
        duration: 0.08,
        ease: 'power2.out',
        overwrite: 'auto',
      }),
    );
  };
  const up = () => {
    if (!pressed) return;
    pressed = false;
    withGsap((gsap) =>
      gsap.to(el, {
        scale: 1,
        duration: 0.8,
        ease: 'elastic.out(1,.35)',
        overwrite: 'auto',
      }),
    );
  };
  const isPressKey = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Enter';
  const offs = [
    on(el, 'pointerdown', down),
    on(el, 'pointerup', up),
    on(el, 'pointerleave', up),
    on(el, 'pointercancel', up),
    on(el, 'keydown', (e) => {
      if (isPressKey(e) && !e.repeat) down();
    }),
    on(el, 'keyup', (e) => {
      if (isPressKey(e)) up();
    }),
  ];
  return () => {
    offs.forEach((off) => off());
    killTweensOf(el);
  };
}

/**
 * Preenchimento circular que nasce do cursor (ou do centro, no foco).
 * `x` e `y` contam da borda de fora do botão; o círculo é posicionado dentro
 * da borda (caixa de padding), por isso a borda é descontada.
 */
export function attachFill(el: HTMLElement, fill: HTMLElement): Cleanup {
  const grow = (x: number, y: number) => {
    withGsap((gsap) => {
      const { width: w, height: h } = el.getBoundingClientRect();
      const d = 2 * Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
      gsap.set(fill, {
        left: x - el.clientLeft,
        top: y - el.clientTop,
        width: d,
        height: d,
        xPercent: -50,
        yPercent: -50,
      });
      gsap.fromTo(
        fill,
        { scale: 0 },
        { scale: 1, duration: 0.45, ease: 'power3.out', overwrite: true },
      );
      el.setAttribute('data-filled', '');
    });
  };
  const shrink = (x?: number, y?: number) => {
    withGsap((gsap) => {
      if (x !== undefined && y !== undefined)
        gsap.set(fill, { left: x - el.clientLeft, top: y - el.clientTop });
      gsap.to(fill, {
        scale: 0,
        duration: 0.4,
        ease: 'power3.out',
        overwrite: true,
      });
      el.removeAttribute('data-filled');
    });
  };
  const local = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const focusVisible = () => {
    try {
      return el.matches(':focus-visible');
    } catch {
      return false;
    }
  };
  const offs = [
    on(el, 'pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || prefersReducedMotion()) return;
      grow(...local(e));
    }),
    on(el, 'pointerleave', (e) => {
      if (e.pointerType !== 'mouse' || !el.hasAttribute('data-filled')) return;
      shrink(...local(e));
    }),
    on(el, 'focus', () => {
      if (prefersReducedMotion() || !focusVisible()) return;
      grow(el.offsetWidth / 2, el.offsetHeight / 2);
    }),
    on(el, 'blur', () => {
      if (el.hasAttribute('data-filled')) shrink();
    }),
  ];
  return () => {
    offs.forEach((off) => off());
    killTweensOf(fill);
    el.removeAttribute('data-filled');
  };
}

export interface MagnetOptions {
  /** Alcance além da borda do botão, em px. */
  reach?: number;
  /** Fração do desvio do cursor que o botão segue. */
  pull?: number;
  /** Teto do deslocamento, em px. */
  max?: number;
  /** Elemento que o botão não pode cobrir e onde o ímã desliga. */
  guard?: HTMLElement | null;
}

/** Ímã: dentro da zona, o botão (e menos o rótulo) segue o mouse. */
export function attachMagnet(
  el: HTMLElement,
  label: HTMLElement | null,
  zone: HTMLElement,
  { reach = 110, pull = 0.35, max = Infinity, guard = null }: MagnetOptions,
): Cleanup {
  let active = false;
  const cap = (v: number) => Math.max(-max, Math.min(max, v));
  const targets = [el, label].filter(Boolean) as HTMLElement[];

  const release = () => {
    active = false;
    withGsap((gsap) =>
      gsap.to(targets, {
        x: 0,
        y: 0,
        duration: 0.9,
        ease: 'elastic.out(1,.3)',
        overwrite: 'auto',
      }),
    );
  };

  const move = (e: PointerEvent) => {
    if (
      e.pointerType !== 'mouse' ||
      prefersReducedMotion() ||
      !hasFinePointer()
    )
      return;
    const target = e.target as Node | null;
    if (
      isDisabled(el) ||
      el.hasAttribute('data-feedback') ||
      (guard && target && guard.contains(target))
    ) {
      if (active) release();
      return;
    }
    withGsap((gsap) => {
      const r = el.getBoundingClientRect();
      const ox = Number(gsap.getProperty(el, 'x')) || 0;
      const oy = Number(gsap.getProperty(el, 'y')) || 0;
      const cx = r.left + r.width / 2 - ox;
      const cy = r.top + r.height / 2 - oy;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      if (Math.hypot(dx, dy) >= reach + r.width / 2) {
        if (active) release();
        return;
      }
      active = true;
      let x = cap(dx * pull);
      const y = cap(dy * pull);
      if (guard) {
        // Na mesma linha do campo, a borda esquerda do botão não passa da
        // borda direita dele (folga de 4px).
        const g = guard.getBoundingClientRect();
        const left = r.left - ox;
        if (g.right <= left && g.bottom > r.top - oy && g.top < r.bottom - oy)
          x = Math.max(x, g.right + 4 - left);
      }
      const tween = {
        duration: 0.4,
        ease: 'power3.out',
        overwrite: 'auto' as const,
      };
      gsap.to(el, { x, y, ...tween });
      if (label)
        gsap.to(label, {
          x: cap(dx * pull * 0.34),
          y: cap(dy * pull * 0.34),
          ...tween,
        });
    });
  };

  const offs = [
    on(zone, 'pointermove', move),
    on(zone, 'pointerleave', () => {
      if (active) release();
    }),
  ];
  return () => {
    offs.forEach((off) => off());
    killTweensOf(...targets);
  };
}
