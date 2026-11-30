import type { ReactNode, Ref } from 'react';

export type HeadingLevel = 2 | 3 | 4;

interface StepHeadingProps {
  level: HeadingLevel;
  children: ReactNode;
  ref?: Ref<HTMLHeadingElement>;
  /** id do "Passo N de M": lido junto quando o título recebe o foco. */
  describedBy?: string;
}

/**
 * Título de um passo do 2FA. Recebe o foco quando o passo troca
 * (tabIndex -1: focável por script, fora da ordem do Tab), para o leitor de
 * tela anunciar onde a pessoa está (WCAG 2.4.3).
 *
 * O nível vem de quem usa: h2 no login (abaixo do h1 da tela), h4 no /perfil
 * (abaixo do h3 da linha).
 */
export function StepHeading({
  level,
  children,
  ref,
  describedBy,
}: StepHeadingProps) {
  const Tag = `h${level}` as 'h2' | 'h3' | 'h4';
  return (
    <Tag
      ref={ref}
      tabIndex={-1}
      className="mfa-titulo"
      aria-describedby={describedBy}
    >
      {children}
    </Tag>
  );
}
