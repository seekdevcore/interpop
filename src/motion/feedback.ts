/**
 * Carregando → ✓ do botão de envio (Fatia 6a, ADR-050), portado da réplica
 * (`loadingCheck`, v10 `patch_success_center.py`).
 *
 * - `busy`: o rótulo some (só na opacidade, para continuar sendo o nome
 *   acessível) e o giro aparece. O botão estreito (< 320px) vira círculo; se
 *   ocupava a largura toda, o círculo fica no centro.
 * - `done`: depois do giro, o botão fica verde, o ✓ é desenhado e, 0,6 s
 *   depois, `onEnd` é chamado (a tela troca ou navega).
 * - `idle`: desfaz tudo (o envio falhou).
 *
 * Com movimento reduzido nada muda na tela e `onEnd` é chamado na hora.
 */
import { useEffect, useRef, type RefObject } from 'react';
import type { GsapApi } from './gsap';
import { gsapIfLoaded, loadGsap } from './gsap';
import { prefersReducedMotion } from './media';

export type FeedbackPhase = 'idle' | 'busy' | 'done';

type Timeline = ReturnType<GsapApi['timeline']>;

/** Abaixo disso o botão vira círculo (como na réplica). */
const COLLAPSE_BELOW = 320;
/** Tempo com o ✓ na tela antes de seguir. */
const HOLD = 0.6;
/**
 * Rede de segurança: com a aba em segundo plano o navegador para o
 * requestAnimationFrame e a linha do tempo não anda. O envio deu certo, então
 * a tela segue de qualquer jeito.
 */
const SAFETY_MS = 3000;

const CLEAR_BUTTON =
  'width,paddingLeft,paddingRight,borderRadius,marginLeft,marginRight,display,backgroundColor,borderColor,color';

/** Valor do token no tema atual: o GSAP anima cor, não `var()`. */
function tokenColor(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return v || fallback;
}

function grows(el: HTMLElement): boolean {
  const value = getComputedStyle(el).flexGrow || el.style.flexGrow || '0';
  return parseFloat(value) > 0;
}

interface Controller {
  set(phase: FeedbackPhase): void;
  destroy(): void;
}

function createFeedback(el: HTMLElement, end: () => void): Controller {
  let phase: FeedbackPhase = 'idle';
  let busyTl: Timeline | null = null;
  let doneTl: Timeline | null = null;
  let touched = false;
  let ended = false;
  let safety: ReturnType<typeof setTimeout> | undefined;

  const part = <T extends Element>(sel: string) => el.querySelector<T>(sel);

  const finish = () => {
    if (ended || phase !== 'done') return;
    ended = true;
    clearTimeout(safety);
    end();
  };

  function buildBusy(gsap: GsapApi): Timeline {
    if (busyTl) return busyTl;
    touched = true;
    el.setAttribute('data-feedback', 'busy');

    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const collapse = w < COLLAPSE_BELOW && h > 0 && !grows(el);
    const start: Record<string, string | number> = { width: w };
    const box = el.parentElement;
    if (collapse && box) {
      const bs = getComputedStyle(box);
      const inner =
        box.clientWidth -
        (parseFloat(bs.paddingLeft) || 0) -
        (parseFloat(bs.paddingRight) || 0);
      if (Math.abs(w - inner) <= 1) {
        // Ocupava a linha toda: o círculo fica no centro.
        start.marginLeft = 'auto';
        start.marginRight = 'auto';
        if (!/flex|grid/.test(bs.display)) start.display = 'flex';
      }
    }

    const tl = gsap.timeline();
    tl.set(el, start);
    tl.to(part('.btn__label'), { opacity: 0, duration: 0.15 });
    if (collapse)
      tl.to(
        el,
        {
          width: h,
          paddingLeft: 0,
          paddingRight: 0,
          borderRadius: h / 2,
          duration: 0.35,
          ease: 'power2.inOut',
        },
        '<0.05',
      );
    tl.to(part('.btn__spin'), { autoAlpha: 1, duration: 0.15 });
    busyTl = tl;
    return tl;
  }

  function playDone(gsap: GsapApi) {
    if (phase !== 'done' || doneTl) return;
    el.setAttribute('data-feedback', 'done');
    const success = tokenColor('--clr-success', '#059669');
    doneTl = gsap
      .timeline()
      .addLabel('done')
      .to(part('.btn__spin'), { autoAlpha: 0, duration: 0.12 }, 'done')
      .to(
        el,
        {
          backgroundColor: success,
          borderColor: success,
          color: tokenColor('--clr-on-success', '#ffffff'),
          duration: 0.2,
        },
        'done',
      )
      .set(part('.btn__check'), { autoAlpha: 1 }, 'done')
      .fromTo(
        part('.btn__check path'),
        { strokeDashoffset: 22 },
        { strokeDashoffset: 0, duration: 0.35, ease: 'power2.out' },
        'done+=0.08',
      )
      .call(finish, undefined, `+=${HOLD}`);
  }

  function startDone(gsap: GsapApi) {
    if (phase !== 'done') return;
    const tl = buildBusy(gsap);
    // O ✓ só entra depois que o giro apareceu.
    if (tl.progress() < 1) tl.eventCallback('onComplete', () => playDone(gsap));
    else playDone(gsap);
  }

  function reset() {
    clearTimeout(safety);
    busyTl?.kill();
    doneTl?.kill();
    busyTl = doneTl = null;
    ended = false;
    if (!touched) return;
    touched = false;
    const gsap = gsapIfLoaded();
    if (gsap) {
      gsap.set(el, { clearProps: CLEAR_BUTTON });
      gsap.set(part('.btn__label'), { clearProps: 'opacity' });
      gsap.set([part('.btn__spin'), part('.btn__check')], {
        clearProps: 'opacity,visibility',
      });
      gsap.set(part('.btn__check path'), { clearProps: 'strokeDashoffset' });
    }
    el.removeAttribute('data-feedback');
  }

  return {
    set(next) {
      if (next === phase) return;
      phase = next;
      if (next === 'idle') {
        reset();
        return;
      }
      if (prefersReducedMotion()) {
        if (next === 'done') {
          ended = false;
          finish();
        }
        return;
      }
      if (next === 'busy') {
        ended = false;
        const run = (gsap: GsapApi) => {
          if (phase !== 'idle') buildBusy(gsap);
        };
        const gsap = gsapIfLoaded();
        if (gsap) run(gsap);
        else loadGsap().then(run, () => {});
        return;
      }
      // done
      clearTimeout(safety);
      safety = setTimeout(finish, SAFETY_MS);
      const gsap = gsapIfLoaded();
      if (gsap) startDone(gsap);
      else loadGsap().then(startDone, finish);
    },
    destroy() {
      clearTimeout(safety);
      busyTl?.kill();
      doneTl?.kill();
      busyTl = doneTl = null;
    },
  };
}

/**
 * Liga o carregando → ✓ ao botão. `phase` indefinido desliga o efeito.
 * `onEnd` é chamado uma vez por `done`, quando o ✓ termina (ou na hora, com
 * movimento reduzido).
 */
export function useButtonFeedback(
  ref: RefObject<HTMLElement | null>,
  phase: FeedbackPhase | undefined,
  onEnd?: () => void,
): void {
  const onEndRef = useRef(onEnd);
  const ctl = useRef<Controller | null>(null);

  useEffect(() => {
    onEndRef.current = onEnd;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || phase === undefined) return;
    if (!ctl.current)
      ctl.current = createFeedback(el, () => onEndRef.current?.());
    ctl.current.set(phase);
  }, [ref, phase]);

  useEffect(
    () => () => {
      ctl.current?.destroy();
      ctl.current = null;
    },
    [],
  );
}
