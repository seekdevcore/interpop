/**
 * Redes do Interpop: o único lugar para pôr ou trocar os endereços.
 *
 * `url` em branco = a rede não aparece no site. Endereço sempre com https://.
 */
export interface SocialLink {
  network: 'instagram' | 'linkedin' | 'youtube';
  label: string;
  url: string;
}

export const SOCIAL_LINKS: SocialLink[] = [
  { network: 'instagram', label: 'Instagram', url: '' },
  { network: 'linkedin', label: 'LinkedIn', url: '' },
  { network: 'youtube', label: 'YouTube', url: '' },
];
