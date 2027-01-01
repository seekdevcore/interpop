import type { ReactNode } from 'react';
import { ArrowLink } from '@/components/ui/ArrowLink';
import { useAuth } from '@/contexts/AuthContext';

interface HeaderProps {
  title: string;
  /** Linha embaixo do título. */
  subtitle?: ReactNode;
  /** Botões, à direita. */
  children?: ReactNode;
}

export function Header({ title, subtitle, children }: HeaderProps) {
  const { can } = useAuth();
  return (
    <header className="create-post__header">
      <div className="create-post__header-left">
        {can('panel.access') ? (
          <ArrowLink to="/admin" direction="back">
            Painel
          </ArrowLink>
        ) : (
          <ArrowLink to="/" direction="back">
            Início
          </ArrowLink>
        )}
        <span className="create-post__header-divider" aria-hidden="true" />
        <div>
          <h1>{title}</h1>
          {subtitle}
        </div>
      </div>
      {children && (
        <div className="create-post__header-actions">{children}</div>
      )}
    </header>
  );
}
