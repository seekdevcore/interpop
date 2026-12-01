/**
 * Liga mola, preenchimento e ímã a um botão ou link (Fatia 6a, ADR-050).
 * Os efeitos leem o movimento reduzido na hora do evento; aqui só se liga e
 * desliga os ouvintes e se agenda o download do GSAP.
 */
import { useEffect, type RefObject } from 'react';
import { attachFill, attachMagnet, attachSpring } from './buttonEffects';
import { preloadGsapWhenIdle } from './gsap';
import { prefersReducedMotion } from './media';

export interface MagnetConfig {
  /** Área onde o ímã age (o formulário). */
  zone: RefObject<HTMLElement | null>;
  /** Campo que o botão não pode cobrir e onde o ímã solta. */
  guard?: RefObject<HTMLElement | null>;
  /** Teto do deslocamento, em px. */
  max?: number;
}

export interface ButtonMotion {
  spring?: boolean;
  fill?: boolean;
  magnet?: MagnetConfig;
  /** Botão com carregando → ✓: só pré-carrega o GSAP. */
  feedback?: boolean;
}

export function useButtonMotion(
  ref: RefObject<HTMLElement | null>,
  { spring = false, fill = false, magnet, feedback = false }: ButtonMotion,
): void {
  const zone = magnet?.zone;
  const guard = magnet?.guard;
  const max = magnet?.max;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const offs: (() => void)[] = [];
    if (spring) offs.push(attachSpring(el));
    const fillEl = fill ? el.querySelector<HTMLElement>('.btn__fill') : null;
    if (fillEl) offs.push(attachFill(el, fillEl));
    if (zone?.current)
      offs.push(
        attachMagnet(
          el,
          el.querySelector<HTMLElement>('.btn__label'),
          zone.current,
          {
            max,
            guard: guard?.current ?? null,
          },
        ),
      );
    if ((offs.length || feedback) && !prefersReducedMotion())
      preloadGsapWhenIdle();
    return () => offs.forEach((off) => off());
  }, [ref, spring, fill, zone, guard, max, feedback]);
}
