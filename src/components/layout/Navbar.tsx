import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Button } from '../ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { shortName } from '@/utils/shortName';
import { NavbarUserMenu } from './NavbarUserMenu';
import { ThemeToggle } from './ThemeToggle';
import interpopLogo from '@/assets/interpop-logo.svg';
import './Navbar.css';

/**
 * Editorial-minimalist top nav (Option A from the ecossistemas_ui_ux audit).
 * The 5 categories live as filter chips inside /noticias and in the footer
 * Editorias column — surfacing them here too would be triple-redundant and
 * push the nav over Miller's Law (7±2).
 *
 * References: The Atlantic, Substack — minimal nav, content discovery
 * delegated to dedicated archive/explore pages.
 */
export function Navbar() {
  const navigate = useNavigate();
  const { currentUser, can, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const burgerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    // Esc fecha o menu do celular e devolve o foco ao botão, como no menu do
    // usuário.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      burgerRef.current?.focus();
    };
    // Sair com Tab também fecha: aberto, o menu cobre o que recebe o foco na
    // página (WCAG 2.4.11). Só no teclado: no clique do mouse, fechar moveria a
    // página antes de o botão ser solto, e o clique cairia em outro lugar.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      if (!headerRef.current?.contains(document.activeElement)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
    };
  }, [menuOpen]);

  async function handleLogout() {
    await logout();
    setMenuOpen(false);
    navigate('/login');
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? 'navbar__link navbar__link--active' : 'navbar__link';
  const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
    isActive
      ? 'navbar__mobile-link navbar__mobile-link--active'
      : 'navbar__mobile-link';

  return (
    <header className="navbar" ref={headerRef}>
      <div className="navbar__inner container">
        <Link
          to="/"
          className="navbar__logo"
          aria-label="Interpop — Página inicial"
        >
          {/* alt="" porque o <Link> pai já tem aria-label="Interpop — Página
              inicial". Imagem dentro de link com label deve ser decorativa pra
              leitor de tela não anunciar 2x. WAVE Redundant alt. */}
          <img src={interpopLogo} alt="" className="navbar__logo-img" />
        </Link>

        <nav className="navbar__nav" aria-label="Navegação principal">
          <NavLink to="/" end className={linkClass}>
            Início
          </NavLink>
          <NavLink to="/noticias" className={linkClass}>
            Notícias
          </NavLink>
          <NavLink to="/newsletter" className={linkClass}>
            Newsletter
          </NavLink>
          <NavLink to="/sobre" className={linkClass}>
            Sobre
          </NavLink>
        </nav>

        <div className="navbar__actions">
          <ThemeToggle />
          {currentUser ? (
            <NavbarUserMenu onOpen={() => setMenuOpen(false)} />
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                fill
                onClick={() => navigate('/login')}
              >
                Entrar
              </Button>
              <Button
                variant="primary"
                size="sm"
                spring
                onClick={() => navigate('/cadastro')}
              >
                Criar conta
              </Button>
            </>
          )}
        </div>

        <button
          ref={burgerRef}
          className="navbar__burger"
          aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span />
          <span />
          <span />
        </button>
      </div>

      {menuOpen && (
        <div className="navbar__mobile" role="dialog" aria-label="Menu mobile">
          <NavLink
            to="/"
            end
            onClick={() => setMenuOpen(false)}
            className={mobileLinkClass}
          >
            Início
          </NavLink>
          <NavLink
            to="/noticias"
            onClick={() => setMenuOpen(false)}
            className={mobileLinkClass}
          >
            Notícias
          </NavLink>
          <NavLink
            to="/newsletter"
            onClick={() => setMenuOpen(false)}
            className={mobileLinkClass}
          >
            Newsletter
          </NavLink>
          <NavLink
            to="/sobre"
            onClick={() => setMenuOpen(false)}
            className={mobileLinkClass}
          >
            Sobre
          </NavLink>
          {/* Tema e conta: só até 640 px. Acima disso eles continuam no topo, e
              o Navbar.css esconde este grupo para não repetir. */}
          <div className="navbar__mobile-actions">
            <ThemeToggle full />
            {currentUser ? (
              <>
                <NavLink
                  to="/perfil"
                  onClick={() => setMenuOpen(false)}
                  className={mobileLinkClass}
                >
                  Meu perfil
                </NavLink>
                {can('panel.access') && (
                  <NavLink
                    to="/admin"
                    onClick={() => setMenuOpen(false)}
                    className="navbar__mobile-link navbar__mobile-link--admin"
                  >
                    Painel
                  </NavLink>
                )}
                <Button variant="outline" fullWidth onClick={handleLogout}>
                  <span className="navbar__mobile-logout">
                    Sair ({shortName(currentUser.full_name)})
                  </span>
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  fullWidth
                  fill
                  onClick={() => {
                    navigate('/login');
                    setMenuOpen(false);
                  }}
                >
                  Entrar
                </Button>
                <Button
                  variant="primary"
                  fullWidth
                  spring
                  onClick={() => {
                    navigate('/cadastro');
                    setMenuOpen(false);
                  }}
                >
                  Criar conta
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
