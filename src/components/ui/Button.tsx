import type { ComponentPropsWithRef, ReactNode } from 'react';
import './Button.css';

// inverse: fundo branco e texto azul-marinho, para superfícies escuras
// (rodapé, cartão da página Newsletter). Lá o primary some (1,1:1).
type Variant = 'primary' | 'outline' | 'ghost' | 'inverse';
type Size = 'sm' | 'md' | 'lg';

// ComponentPropsWithRef: no React 19 o `ref` chega como prop e o spread o
// repassa ao <button> (usado para devolver o foco depois de uma ação).
interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  children,
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      className={`btn btn--${variant} btn--${size} ${fullWidth ? 'btn--full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
