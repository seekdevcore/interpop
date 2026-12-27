/** Barra lateral do Painel. Até 768 px vira a gaveta do `useAdminMenu`. */
import type { Ref } from 'react';
import { Link } from 'react-router-dom';
import { ChartNoAxesColumn, FileText, LogOut, Users, X } from 'lucide-react';
import { ArrowLink } from '@/components/ui/ArrowLink';
import { Avatar } from '@/components/ui/Avatar';
import { ROLE_META } from '@/components/ui/roleMeta';
import { useAuth } from '@/contexts/AuthContext';
import interpopLogo from '@/assets/interpop-logo.svg';
import { ADMIN_PATHS, canOpen, type AdminSection } from './sections';

const USER_SECTIONS: AdminSection[] = ['pessoas', 'permissoes', 'banimentos'];

interface AdminSidebarProps {
  id: string;
  section: AdminSection | null;
  /** Pedidos de banimento à espera de decisão (0 para quem não decide). */
  pendingCount: number;
  open: boolean;
  onClose: () => void;
  closeButtonRef: Ref<HTMLButtonElement>;
  onLogout: () => void;
}

export function AdminSidebar({
  id,
  section,
  pendingCount,
  open,
  onClose,
  closeButtonRef,
  onLogout,
}: AdminSidebarProps) {
  const { currentUser, can } = useAuth();
  // Usuários abre na primeira aba liberada; sem nenhuma, o link some.
  const users = USER_SECTIONS.find((key) => canOpen(key, can));
  const links = [
    users && {
      label: 'Usuários',
      to: ADMIN_PATHS[users],
      Icon: Users,
      active: section !== null && USER_SECTIONS.includes(section),
      pending: pendingCount,
    },
    canOpen('publicacoes', can) && {
      label: 'Publicações',
      to: ADMIN_PATHS.publicacoes,
      Icon: FileText,
      active: section === 'publicacoes',
      pending: 0,
    },
    canOpen('metricas', can) && {
      label: 'Métricas',
      to: ADMIN_PATHS.metricas,
      Icon: ChartNoAxesColumn,
      active: section === 'metricas',
      pending: 0,
    },
  ].filter((link) => !!link);

  return (
    <aside
      id={id}
      className={`admin__sidebar ${open ? 'admin__sidebar--open' : ''}`}
    >
      <div className="admin__brand">
        <img src={interpopLogo} alt="Interpop" className="admin__brand-img" />
        <span className="admin__brand-badge">Painel</span>
        <button
          ref={closeButtonRef}
          type="button"
          className="admin__menu-close"
          aria-label="Fechar menu"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <nav className="admin__nav" aria-label="Seções do Painel">
        {links.map(({ label, to, Icon, active, pending }) => (
          <Link
            key={to}
            to={to}
            className={`admin__nav-item ${active ? 'admin__nav-item--active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
            {pending > 0 && (
              <>
                {/* O número é para quem vê; a frase, para o leitor de tela. */}{' '}
                <span className="admin__sr-only">
                  {`${pending} ${
                    pending === 1
                      ? 'pedido de banimento pendente'
                      : 'pedidos de banimento pendentes'
                  }`}
                </span>
                <span
                  className="admin__nav-badge admin__nav-badge--danger"
                  aria-hidden="true"
                >
                  {pending}
                </span>
              </>
            )}
          </Link>
        ))}
      </nav>

      <div className="admin__sidebar-footer">
        <div className="admin__current-user">
          <Avatar
            src={currentUser?.avatar ?? null}
            initial={currentUser?.avatar_initial ?? ''}
            className="admin__avatar"
          />
          <div>
            <p className="admin__user-name">{currentUser?.full_name}</p>
            {/* Cargo real: dev e editor também entram no painel. */}
            {currentUser && (
              <p className="admin__user-role">
                {ROLE_META[currentUser.role].label}
              </p>
            )}
          </div>
        </div>
        <div className="admin__footer-actions">
          <ArrowLink to="/" direction="back" onDark>
            Voltar ao site
          </ArrowLink>
          <button
            className="admin__back-link admin__back-link--danger"
            onClick={onLogout}
          >
            <LogOut size={18} />
            Sair
          </button>
        </div>
      </div>
    </aside>
  );
}
