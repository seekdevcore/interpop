/**
 * Dropdown do usuário logado no Navbar.
 *
 * UX:
 *   - Hover ABRE em desktop (CSS via :hover no container).
 *   - Click no botão também abre/fecha (acessibilidade + mobile que não
 *     tem hover real).
 *   - Esc, click fora ou Tab para fora fecha.
 *   - No Esc, o foco volta para o trigger (a11y).
 *
 * 3 itens: Meu Perfil · (com `panel.access`) Painel · Sair.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LayoutDashboard, LogOut, UserRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { shortName } from '@/utils/shortName';
import { Avatar } from '../ui/Avatar';
import { RoleBadge } from '../ui/RoleBadge';

interface NavbarUserMenuProps {
  /** Avisa que vai abrir, para o Navbar fechar o menu do celular. */
  onOpen?: () => void;
}

export function NavbarUserMenu({ onOpen }: NavbarUserMenuProps = {}) {
  const navigate = useNavigate();
  const { currentUser, can, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  // Click fora fecha
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Esc fecha
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, close]);

  if (!currentUser) return null;

  async function handleLogout() {
    await logout();
    setOpen(false);
    navigate('/login');
  }

  function handleBlur(e: FocusEvent<HTMLDivElement>) {
    // Sem relatedTarget, o foco não foi a outro elemento (troca de aba, por
    // exemplo): o menu fica como está.
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
      setOpen(false);
    }
  }

  const name = shortName(currentUser.full_name);

  // Selo de cargo no header do dropdown: dev, admin e editor. O leitor comum
  // fica sem selo (visual mais limpo).
  const showRoleBadge = currentUser.role !== 'user';

  return (
    <div
      className={`navbar-menu ${open ? 'navbar-menu--open' : ''}`}
      ref={containerRef}
      onBlur={handleBlur}
    >
      <button
        ref={triggerRef}
        className="navbar-menu__trigger"
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Menu do usuário ${name}`}
      >
        <Avatar
          src={currentUser.avatar}
          initial={currentUser.avatar_initial}
          className="navbar-menu__avatar"
        />
        <span className="navbar-menu__name">{name}</span>
        <svg
          className="navbar-menu__chevron"
          viewBox="0 0 12 12"
          width="10"
          height="10"
          aria-hidden="true"
        >
          <path
            d="M2 4l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <div className="navbar-menu__dropdown" role="menu" aria-label="Menu">
        <div className="navbar-menu__header">
          <p className="navbar-menu__header-name">
            {currentUser.first_name} {currentUser.last_name}
          </p>
          {currentUser.username && (
            <p className="navbar-menu__header-username">
              @{currentUser.username}
            </p>
          )}
          {currentUser.email && (
            <p className="navbar-menu__header-email">{currentUser.email}</p>
          )}
          {showRoleBadge && <RoleBadge role={currentUser.role} />}
        </div>

        <div className="navbar-menu__divider" />

        <Link
          to="/perfil"
          className="navbar-menu__item"
          role="menuitem"
          onClick={() => setOpen(false)}
        >
          <UserRound size={16} />
          Meu perfil
        </Link>

        {can('panel.access') && (
          <Link
            to="/admin"
            className="navbar-menu__item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <LayoutDashboard size={16} />
            Painel
          </Link>
        )}

        <div className="navbar-menu__divider" />

        <button
          type="button"
          className="navbar-menu__item navbar-menu__item--danger"
          role="menuitem"
          onClick={handleLogout}
        >
          <LogOut size={16} />
          Sair
        </button>
      </div>
    </div>
  );
}
