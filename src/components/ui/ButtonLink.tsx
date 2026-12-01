/**
 * Link com cara de botão (classes do `Button`) e o mesmo movimento: mola e
 * preenchimento (Fatia 6a, ADR-050). Navegação continua sendo `<a>`.
 */
import { useRef } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { useButtonMotion } from '@/motion/useButtonMotion';
import {
  buttonClasses,
  type ButtonSize,
  type ButtonVariant,
} from './buttonClasses';
import './Button.css';

interface ButtonLinkProps extends Omit<LinkProps, 'className'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  spring?: boolean;
  fill?: boolean;
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className = '',
  spring,
  fill,
  children,
  ...props
}: ButtonLinkProps) {
  const own = useRef<HTMLAnchorElement>(null);
  useButtonMotion(own, { spring, fill });
  const motion = Boolean(spring || fill);
  const cls = buttonClasses(variant, size, className, { motion, fill });

  return (
    <Link ref={own} className={cls} {...props}>
      {motion ? (
        <>
          {fill && <span className="btn__fill" aria-hidden="true" />}
          <span className="btn__label">{children}</span>
        </>
      ) : (
        children
      )}
    </Link>
  );
}
