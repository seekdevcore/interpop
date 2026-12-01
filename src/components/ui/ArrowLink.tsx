import type { ComponentPropsWithRef, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import './ArrowLink.css';

/**
 * Link de seta: pílula com a seta num círculo, que anda 3px no hover.
 * Altura mínima de 40px (WCAG 2.5.8 pede 24).
 *
 * Só para navegação. Uma ação (Sair, Salvar) é <Button>.
 *
 * - `to`: rota do site, vira <Link> do React Router.
 * - `href`: destino de fora (mailto:, outro site), vira <a>.
 * - `direction="back"` põe a seta antes do texto; `"forward"`, depois.
 * - `onDark`: para fundo escuro (sidebar do Admin), com anel de foco branco.
 */
type Direction = 'back' | 'forward';

interface CommonProps {
  direction: Direction;
  onDark?: boolean;
  children: ReactNode;
  className?: string;
}

type RouteLinkProps = CommonProps &
  Omit<LinkProps, 'className' | 'children'> & { href?: never };

type HrefLinkProps = CommonProps &
  Omit<ComponentPropsWithRef<'a'>, 'className' | 'children'> & {
    href: string;
    to?: never;
  };

export type ArrowLinkProps = RouteLinkProps | HrefLinkProps;

export function ArrowLink({
  direction,
  onDark = false,
  children,
  className,
  ...rest
}: ArrowLinkProps) {
  const classes = [
    'arrow-link',
    `arrow-link--${direction}`,
    onDark && 'arrow-link--on-dark',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const Arrow = direction === 'back' ? ArrowLeft : ArrowRight;
  const icon = (
    <span className="arrow-link__icon" aria-hidden="true">
      <Arrow size={16} strokeWidth={2.5} />
    </span>
  );
  const label = <span className="arrow-link__label">{children}</span>;
  const content =
    direction === 'back' ? (
      <>
        {icon}
        {label}
      </>
    ) : (
      <>
        {label}
        {icon}
      </>
    );

  if (rest.to !== undefined) {
    return (
      <Link {...rest} className={classes}>
        {content}
      </Link>
    );
  }
  return (
    <a {...rest} className={classes}>
      {content}
    </a>
  );
}
