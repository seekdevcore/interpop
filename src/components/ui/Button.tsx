import {
  useImperativeHandle,
  useRef,
  type ComponentPropsWithRef,
  type ReactNode,
} from 'react';
import { useButtonFeedback, type FeedbackPhase } from '@/motion/feedback';
import { useButtonMotion, type MagnetConfig } from '@/motion/useButtonMotion';
import {
  buttonClasses,
  type ButtonSize,
  type ButtonVariant,
} from './buttonClasses';
import './Button.css';

export type { ButtonSize, ButtonVariant };

// ComponentPropsWithRef: no React 19 o `ref` chega como prop (usado para
// devolver o foco depois de uma ação).
interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
  fullWidth?: boolean;
  /*
   * Movimento (Fatia 6a, ADR-050). Sem nenhuma destas props o botão é o de
   * sempre. Com movimento reduzido, nenhuma muda o que se vê.
   */
  /** Encolhe ao apertar e volta com elástico. */
  spring?: boolean;
  /** Preenchimento circular que nasce do cursor (só mouse). */
  fill?: boolean;
  /** Ímã leve dentro de uma área (só mouse com ponteiro fino). */
  magnet?: MagnetConfig;
  /** Carregando → ✓ do envio. `done` chama `onFeedbackEnd` depois do ✓. */
  feedback?: FeedbackPhase;
  onFeedbackEnd?: () => void;
}

/** Spinner e ✓ do carregando → ✓, fora do leitor de tela. */
function FeedbackMarks() {
  return (
    <>
      <span className="btn__spin" aria-hidden="true" />
      <svg
        className="btn__check"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  children,
  className = '',
  spring,
  fill,
  magnet,
  feedback,
  onFeedbackEnd,
  ref,
  ...props
}: ButtonProps) {
  const own = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => own.current as HTMLButtonElement, []);
  useButtonMotion(own, {
    spring,
    fill,
    magnet,
    feedback: feedback !== undefined,
  });
  useButtonFeedback(own, feedback, onFeedbackEnd);

  const motion = Boolean(spring || fill || magnet || feedback !== undefined);
  const cls = buttonClasses(variant, size, className, {
    full: fullWidth,
    motion,
    fill,
  });

  if (!motion)
    return (
      <button ref={own} className={cls} {...props}>
        {children}
      </button>
    );

  return (
    <button
      ref={own}
      className={cls}
      aria-busy={feedback === 'busy' ? true : undefined}
      {...props}
    >
      {fill && <span className="btn__fill" aria-hidden="true" />}
      <span className="btn__label">{children}</span>
      {feedback !== undefined && <FeedbackMarks />}
    </button>
  );
}
