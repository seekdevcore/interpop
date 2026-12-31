/** Cabeçalho das telas do Painel: menu do celular, migalha, título e ação. */
import type { ReactNode, Ref } from 'react';
import { Link } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { ADMIN_PATHS, ADMIN_ROOT, type AdminSection } from './sections';

const USERS_TEXT = {
  title: 'Usuários',
  subtitle: 'Acompanhe a comunidade e gerencie os acessos da plataforma.',
};

interface HeaderText {
  title: string;
  subtitle: string;
  /** Só nas abas de Usuários que têm endereço próprio. */
  crumb?: string;
}

const TEXTS: Record<AdminSection, HeaderText> = {
  pessoas: USERS_TEXT,
  permissoes: { ...USERS_TEXT, crumb: 'Papéis e permissões' },
  banimentos: { ...USERS_TEXT, crumb: 'Banimentos' },
  publicacoes: {
    title: 'Publicações',
    subtitle: 'Revise rascunhos e acompanhe o que está publicado.',
  },
  metricas: {
    title: 'Métricas',
    subtitle: 'Visão geral de leitores, engajamento e performance editorial.',
  },
};

/** Cargo sem nenhuma seção liberada. */
const NO_SECTION: HeaderText = {
  title: 'Painel',
  subtitle: 'Área da equipe editorial do Interpop.',
};

interface AdminHeaderProps {
  section: AdminSection | null;
  menuId: string;
  menuOpen: boolean;
  onOpenMenu: () => void;
  menuButtonRef: Ref<HTMLButtonElement>;
  /** Recebe o foco quando a seção aberta fecha sozinha. */
  titleRef: Ref<HTMLHeadingElement>;
  action?: ReactNode;
}

export function AdminHeader({
  section,
  menuId,
  menuOpen,
  onOpenMenu,
  menuButtonRef,
  titleRef,
  action,
}: AdminHeaderProps) {
  const { title, subtitle, crumb } = section ? TEXTS[section] : NO_SECTION;

  return (
    <header className="admin__header">
      <button
        ref={menuButtonRef}
        type="button"
        className="admin__menu-button"
        aria-label="Abrir menu"
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={onOpenMenu}
      >
        <Menu size={20} aria-hidden="true" />
      </button>

      <div className="admin__heading">
        <nav aria-label="Trilha de navegação">
          <ol className="admin__crumbs">
            {section && (
              <li>
                <Link to={ADMIN_ROOT}>Painel</Link>
              </li>
            )}
            {crumb && (
              <li>
                <Link to={ADMIN_PATHS.pessoas}>{title}</Link>
              </li>
            )}
            <li>
              <span aria-current="page">{crumb ?? title}</span>
            </li>
          </ol>
        </nav>
        <h1 id="admin-heading" ref={titleRef} tabIndex={-1}>
          {title}
        </h1>
        <p>{subtitle}</p>
      </div>

      {action}
    </header>
  );
}
