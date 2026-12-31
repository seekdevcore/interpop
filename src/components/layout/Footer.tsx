import { Link } from 'react-router-dom';
import { DevelopedBy } from '../ui/DevelopedBy';
import interpopLogo from '@/assets/interpop-logo.svg';
import { SocialLinks } from './SocialLinks';
import './Footer.css';

// Single contact mailbox for the project — kept in one place so it can be
// updated without hunting the codebase.
const CONTACT_EMAIL = 'interpop.cc@gmail.com';

type LinkSpec = {
  label: string;
  to: string;
  /** External link (mailto: or http) — rendered as plain <a>. */
  external?: boolean;
  /** Opcional: aria-label distinto do texto visível.
   *  Usado quando o mesmo destino aparece em outro lugar da página (ex.:
   *  Entrar/Criar conta também ficam no Navbar) — WAVE flagga como
   *  "Redundant link" se accessible name + href forem idênticos. */
  ariaLabel?: string;
};

const NAV_COLUMNS: { heading: string; links: LinkSpec[] }[] = [
  {
    heading: 'Editorias',
    links: [
      { label: 'Música', to: '/noticias?categoria=música' },
      { label: 'Moda', to: '/noticias?categoria=moda' },
      { label: 'Cinema', to: '/noticias?categoria=cinema' },
      { label: 'Literatura', to: '/noticias?categoria=literatura' },
      { label: 'Cultura Digital', to: '/noticias?categoria=cultura-digital' },
    ],
  },
  {
    heading: 'Interpop',
    links: [
      { label: 'Sobre nós', to: '/sobre' },
      {
        label: 'Redação',
        to: `mailto:${CONTACT_EMAIL}?subject=Redação`,
        external: true,
      },
      {
        label: 'Anuncie',
        to: `mailto:${CONTACT_EMAIL}?subject=Publicidade`,
        external: true,
      },
      {
        label: 'Contato',
        to: `mailto:${CONTACT_EMAIL}?subject=Contato`,
        external: true,
      },
    ],
  },
  {
    heading: 'Conta',
    links: [
      { label: 'Entrar', to: '/login', ariaLabel: 'Entrar — link do rodapé' },
      {
        label: 'Criar conta',
        to: '/cadastro',
        ariaLabel: 'Criar conta — link do rodapé',
      },
      { label: 'Recuperar senha', to: '/recuperar-senha' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer__top container">
        <div className="footer__brand">
          <Link
            to="/"
            className="footer__logo"
            aria-label="Interpop — voltar ao início"
          >
            {/* alt="" porque o <Link> pai já tem aria-label. WAVE Redundant alt. */}
            <img src={interpopLogo} alt="" />
          </Link>
          <p className="footer__motto">O mundo acontece aqui.</p>
          <p className="footer__about">
            Jornalismo independente sobre cultura pop, poder e relações
            internacionais.
          </p>
          <SocialLinks />
        </div>

        <nav className="footer__links" aria-label="Links do rodapé">
          {NAV_COLUMNS.map((col) => (
            <div key={col.heading} className="footer__col">
              <h2>{col.heading}</h2>
              <ul>
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.external ? (
                      <a href={l.to} aria-label={l.ariaLabel}>
                        {l.label}
                      </a>
                    ) : (
                      <Link to={l.to} aria-label={l.ariaLabel}>
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="footer__bottom container">
        <p className="footer__copy">
          © {new Date().getFullYear()} Interpop. Todos os direitos reservados.
        </p>
        <div className="footer__bottom-right">
          <div className="footer__legal">
            <Link to="/privacidade">Privacidade</Link>
            <Link to="/termos">Termos de uso</Link>
          </div>
          <DevelopedBy />
        </div>
      </div>
    </footer>
  );
}
