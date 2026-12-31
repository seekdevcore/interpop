/**
 * Rodapé (Fatia 5 do site, F4): marca, redes, três colunas de links e a linha
 * de copyright. O formulário da newsletter saiu daqui; os testes dele estão
 * em NewsletterInvite.test.tsx.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import { Footer } from '../Footer';
import { SOCIAL_LINKS, type SocialLink } from '../socialNetworks';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

// A lista de verdade pode ter endereço em branco; aqui cada teste põe a sua.
vi.mock('../socialNetworks', () => ({ SOCIAL_LINKS: [] }));

const links = (...urls: [string, string, string]): SocialLink[] => [
  { network: 'instagram', label: 'Instagram', url: urls[0] },
  { network: 'linkedin', label: 'LinkedIn', url: urls[1] },
  { network: 'youtube', label: 'YouTube', url: urls[2] },
];
const ALL = links(
  'https://example.com/instagram',
  'https://example.com/linkedin',
  'https://example.com/youtube',
);

function setup(social: SocialLink[] = []) {
  SOCIAL_LINKS.splice(0, SOCIAL_LINKS.length, ...social);
  return render(
    <MemoryRouter>
      <Footer />
    </MemoryRouter>,
  );
}
const link = (name: string) => screen.getByRole('link', { name });

beforeEach(() => {
  SOCIAL_LINKS.length = 0;
});

describe('Rodapé — marca', () => {
  it('não tem mais o formulário da newsletter', () => {
    const { container } = setup();
    expect(container.querySelector('form, input, button')).toBeNull();
    expect(screen.queryByText('Fique por dentro')).not.toBeInTheDocument();
  });

  it('traz o logo, que volta ao início, o lema e a frase', () => {
    const { container } = setup();
    expect(link('Interpop — voltar ao início')).toHaveAttribute('href', '/');
    expect(container.querySelectorAll('.footer__logo')).toHaveLength(1);
    expect(screen.getByText('O mundo acontece aqui.').tagName).toBe('P');
    expect(
      screen.getByText(
        'Jornalismo independente sobre cultura pop, poder e relações internacionais.',
      ),
    ).toBeInTheDocument();
  });
});

describe('Rodapé — colunas de links', () => {
  it('os títulos das colunas são h2, os únicos do rodapé', () => {
    setup();
    const titles = screen.getAllByRole('heading');
    expect(titles.map((t) => t.textContent)).toEqual([
      'Editorias',
      'Interpop',
      'Conta',
    ]);
    expect(titles.map((t) => t.tagName)).toEqual(['H2', 'H2', 'H2']);
  });

  it.each([
    ['Música', '/noticias?categoria=música'],
    ['Moda', '/noticias?categoria=moda'],
    ['Cinema', '/noticias?categoria=cinema'],
    ['Literatura', '/noticias?categoria=literatura'],
    ['Cultura Digital', '/noticias?categoria=cultura-digital'],
    ['Sobre nós', '/sobre'],
    ['Redação', 'mailto:interpop.cc@gmail.com?subject=Redação'],
    ['Anuncie', 'mailto:interpop.cc@gmail.com?subject=Publicidade'],
    ['Contato', 'mailto:interpop.cc@gmail.com?subject=Contato'],
    ['Entrar — link do rodapé', '/login'],
    ['Criar conta — link do rodapé', '/cadastro'],
    ['Recuperar senha', '/recuperar-senha'],
  ])('%s leva a %s', (name, href) => {
    setup();
    const nav = screen.getByRole('navigation', { name: 'Links do rodapé' });
    const to = within(nav).getByRole('link', { name }).getAttribute('href');
    expect(decodeURI(to ?? '')).toBe(href);
  });
});

describe('Rodapé — linha de baixo', () => {
  it('mantém privacidade, termos, copyright e o crédito', () => {
    setup();
    expect(link('Privacidade')).toHaveAttribute('href', '/privacidade');
    expect(link('Termos de uso')).toHaveAttribute('href', '/termos');
    expect(
      screen.getByText(
        `© ${new Date().getFullYear()} Interpop. Todos os direitos reservados.`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Desenvolvido por')).toBeInTheDocument();
    expect(screen.getByAltText('Seek')).toBeInTheDocument();
  });
});

describe('Rodapé — redes', () => {
  const social = () => screen.queryByRole('list', { name: 'Redes sociais' });

  it('com endereço, cada rede vira um link seguro com nome próprio', () => {
    setup(ALL);
    const items = within(social()!).getAllByRole('link');
    expect(items).toHaveLength(3);
    for (const [i, { label, url }] of ALL.entries()) {
      expect(items[i]).toHaveAttribute('href', url);
      expect(items[i]).toHaveAccessibleName(
        `${label} do Interpop (abre em outra aba)`,
      );
      expect(items[i]).toHaveTextContent(label);
      expect(items[i]).toHaveAttribute('target', '_blank');
      expect(items[i]).toHaveAttribute('rel', 'noopener noreferrer');
      expect(items[i].querySelector('svg')).toHaveAttribute(
        'aria-hidden',
        'true',
      );
    }
  });

  it('rede sem endereço não aparece', () => {
    setup(links('', 'https://example.com/linkedin', ''));
    const items = within(social()!).getAllByRole('link');
    expect(items.map((a) => a.textContent)).toEqual(['LinkedIn']);
  });

  it('sem nenhum endereço, nem a lista aparece', () => {
    setup(links('', '', ''));
    expect(social()).toBeNull();
  });

  it('a lista do site só tem endereço https ou em branco', async () => {
    const real =
      await vi.importActual<typeof import('../socialNetworks')>(
        '../socialNetworks',
      );
    expect(real.SOCIAL_LINKS.map((s) => s.label)).toEqual([
      'Instagram',
      'LinkedIn',
      'YouTube',
    ]);
    for (const { url } of real.SOCIAL_LINKS)
      expect(url).toMatch(/^(https:\/\/\S+)?$/);
  });
});

it.each([
  ['sem redes', []],
  ['com redes', ALL],
])('rodapé %s: sem href="#" e sem violações (axe)', async (_, social) => {
  const { container } = setup(social);
  expect(container.querySelector('a[href="#"], a:not([href])')).toBeNull();
  expect(await axe(container)).toHaveNoViolations();
});
