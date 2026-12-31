import type { ReactNode } from 'react';
import { SOCIAL_LINKS, type SocialLink } from './socialNetworks';

// lucide-react não traz ícone de marca. Estes são os do protótipo aprovado.
const ICONS: Record<SocialLink['network'], ReactNode> = {
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.6" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  linkedin: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M8 10v7M8 7.2v.1M11.5 17v-4c0-1.7 1-3 2.7-3 1.6 0 2.3 1.1 2.3 3v4M11.5 10.2V17" />
    </>
  ),
  youtube: (
    <>
      <path d="M20.3 7.1c-.2-1-1-1.7-2-2C16.6 4.6 12 4.6 12 4.6s-4.6 0-6.3.5c-1 .3-1.8 1-2 2C3.2 8.7 3.2 12 3.2 12s0 3.3.5 4.9c.2 1 1 1.7 2 2 1.7.5 6.3.5 6.3.5s4.6 0 6.3-.5c1-.3 1.8-1 2-2 .5-1.6.5-4.9.5-4.9s0-3.3-.5-4.9Z" />
      <path
        d="m10.2 15.2 4.7-3.2-4.7-3.2v6.4Z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
};

/** Redes do rodapé. Rede sem endereço não aparece; sem nenhuma, nem a lista. */
export function SocialLinks() {
  const active = SOCIAL_LINKS.filter((s) => s.url);
  if (active.length === 0) return null;
  return (
    <ul className="footer__social" aria-label="Redes sociais">
      {active.map(({ network, label, url }) => (
        <li key={network}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${label} do Interpop (abre em outra aba)`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {ICONS[network]}
            </svg>
            <span>{label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
