import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DevelopedBy } from '../ui/DevelopedBy';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { LegalContent } from '@/pages/Legal/LegalContent';
import { AboutContent } from '@/pages/About/AboutContent';
import interpopLogo from '@/assets/interpop-logo.svg';
import './AuthLayout.css';

interface AuthLayoutProps {
  children: ReactNode;
  heading: string;
  subheading: string;
  /** `steps`: formulário em etapas (Criar conta). O topo fica fixo em vez de
   *  centralizado pela etapa atual, para o título e o indicador não pularem
   *  a cada troca de etapa. */
  variant?: 'steps';
}

/** Qual painel está aberto no footer de auth — `null` = todos fechados. */
type AuthDoc = null | 'sobre' | 'privacidade' | 'termos';

export function AuthLayout({
  children,
  heading,
  subheading,
  variant,
}: AuthLayoutProps) {
  // Modal trigger state — abre Sobre/Privacidade/Termos *inline* sem fazer
  // o usuário sair da tela de login/cadastro (perderia os dados do form).
  const [openDoc, setOpenDoc] = useState<AuthDoc>(null);
  const close = () => setOpenDoc(null);

  return (
    <div
      className={
        variant ? `auth-layout auth-layout--${variant}` : 'auth-layout'
      }
    >
      {/* Brand panel (só no computador). O logo é o caminho para o início;
          o resto é decoração e fica fora da árvore de acessibilidade. */}
      <header className="auth-layout__brand">
        <div className="auth-layout__brand-inner">
          <Link
            to="/"
            className="auth-layout__logo"
            aria-label="Interpop — página inicial"
          >
            <img src={interpopLogo} alt="" />
          </Link>
          <blockquote className="auth-layout__tagline" aria-hidden="true">
            "O mundo acontece aqui."
          </blockquote>
          <div className="auth-layout__brand-bottom" aria-hidden="true">
            <div className="auth-layout__dots">
              <span />
              <span />
              <span />
            </div>
            <DevelopedBy />
          </div>
        </div>
        <div className="auth-layout__brand-overlay" />
        <img
          src="https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=900&q=75"
          alt=""
          loading="lazy"
          decoding="async"
          className="auth-layout__brand-img"
        />
      </header>

      {/* Form panel */}
      <div className="auth-layout__form-panel">
        <main className="auth-layout__form-wrapper">
          {/* No celular o painel da marca some; este logo leva ao início. */}
          <Link
            to="/"
            className="auth-layout__home"
            aria-label="Interpop — página inicial"
          >
            <img src={interpopLogo} alt="" />
          </Link>
          <div className="auth-layout__header">
            <h1>{heading}</h1>
            <p>{subheading}</p>
          </div>
          {children}
        </main>

        <footer className="auth-layout__footer">
          {/* Footer triggers → abrem modais inline em vez de navegar (evita
              perder os dados do formulário de login/cadastro). */}
          <button
            type="button"
            className="auth-layout__footer-btn"
            onClick={() => setOpenDoc('sobre')}
          >
            Sobre
          </button>
          <button
            type="button"
            className="auth-layout__footer-btn"
            onClick={() => setOpenDoc('privacidade')}
          >
            Privacidade
          </button>
          <button
            type="button"
            className="auth-layout__footer-btn"
            onClick={() => setOpenDoc('termos')}
          >
            Termos
          </button>
          <span>© {new Date().getFullYear()} Interpop</span>
        </footer>
      </div>

      {/* ── Modais inline (Sobre / Privacidade / Termos) ── */}
      <Modal
        open={openDoc === 'sobre'}
        onClose={close}
        title="Sobre o Interpop"
        size="lg"
        footer={
          <Button variant="primary" onClick={close}>
            Fechar
          </Button>
        }
      >
        <AboutContent onNavigate={close} headingLevel="h3" />
      </Modal>

      <Modal
        open={openDoc === 'privacidade'}
        onClose={close}
        title="Política de privacidade"
        size="lg"
        footer={
          <Button variant="primary" onClick={close}>
            Fechar
          </Button>
        }
      >
        <LegalContent type="privacidade" />
      </Modal>

      <Modal
        open={openDoc === 'termos'}
        onClose={close}
        title="Termos de uso"
        size="lg"
        footer={
          <Button variant="primary" onClick={close}>
            Fechar
          </Button>
        }
      >
        <LegalContent type="termos" />
      </Modal>
    </div>
  );
}
