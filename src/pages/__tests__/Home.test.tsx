/**
 * Home: o "Ver todas" do cabeçalho de Últimas Notícias (Fatia 5 da réplica
 * animada).
 *
 * Antes era um link de texto "Ver todas →". Agora é o link de seta, com a
 * seta em SVG decorativo. O nome acessível continua diferente do botão
 * "Ver todas as notícias" do fim da seção, que aponta para o mesmo lugar
 * (o WAVE acusa "Redundant link" quando os dois nomes são iguais).
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import articleService from '@/services/articleService';
import { loadSplitText } from '@/motion/splitText';
import { makeArticle } from '@/test/articles';
import { stubCanvas2d } from '@/test/canvas';
import {
  gsapClock,
  holdIdle,
  releaseIdle,
  stubMotionMedia,
  unstubMotionMedia,
} from '@/test/motion';
import { Home } from '../Home';

vi.mock('@/services/articleService', () => ({
  default: { list: vi.fn() },
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

// O jsdom não desenha: o globo do hero (Fatia 7) recebe um canvas falso.
let restoreCanvas = () => {};
beforeEach(() => {
  vi.mocked(articleService.list).mockResolvedValue({
    data: { results: [] },
  } as never);
  restoreCanvas = stubCanvas2d().restore;
});
afterEach(() => restoreCanvas());

describe('Home — globo no painel do hero (Fatia 7)', () => {
  it('o painel mostra o globo como imagem com nome, no lugar do logo', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const globo = screen.getByRole('img', {
      name: /^Globo terrestre pontilhado/,
    });
    const painel = globo.closest('.home-hero__visual');
    expect(painel).toHaveClass('has-globe');
    expect(painel).not.toHaveAttribute('aria-hidden');
    expect(painel?.querySelector('canvas')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(document.querySelector('.home-hero__visual-mark')).toBeNull();
    await screen.findByText('Nenhum artigo disponível no momento.');
  });
});

describe('Home — "Ver todas" de Últimas Notícias', () => {
  it('é o link de seta para frente, apontando para /noticias', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    await screen.findByText('Nenhum artigo disponível no momento.');

    const link = screen.getByRole('link', {
      name: 'Ver todas as notícias do header',
    });
    expect(link).toHaveAttribute('href', '/noticias');
    expect(link).toHaveClass(
      'home-news__see-all',
      'arrow-link',
      'arrow-link--forward',
    );
    expect(link.textContent).toBe('Ver todas');
    expect(
      link.querySelector('.arrow-link__icon svg[aria-hidden="true"]'),
    ).not.toBeNull();
  });

  it('o botão do fim da seção continua com o nome próprio', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    await screen.findByText('Nenhum artigo disponível no momento.');

    const cta = screen.getByRole('link', { name: 'Ver todas as notícias' });
    expect(cta).toHaveClass('btn', 'btn--outline');
    expect(cta).not.toHaveClass('arrow-link');
  });

  it('o botão do fim da seção ganha o preenchimento circular (Fatia 6a)', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    await screen.findByText('Nenhum artigo disponível no momento.');

    const cta = screen.getByRole('link', { name: 'Ver todas as notícias' });
    expect(cta).toHaveClass('btn--mo', 'btn--lg');
    expect(cta.querySelector('.btn__fill')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });
});

/** Subtítulos das duas seções e a ordem das imagens (F7). */
describe('Home — Destaque e Últimas Notícias (F7)', () => {
  const withCover = (n: number, is_featured = false) =>
    makeArticle(n, {
      is_featured,
      cover_image: `https://exemplo.test/${n}.webp`,
    });

  beforeEach(() => {
    vi.mocked(articleService.list).mockResolvedValue({
      data: { results: [withCover(1), withCover(2, true), withCover(3)] },
    } as never);
  });

  it('cada seção tem um subtítulo, fora do nome do título', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const destaque = await screen.findByRole('region', { name: 'Destaque' });
    const ultimas = screen.getByRole('region', { name: 'Últimas Notícias' });
    for (const [section, title, subtitle] of [
      [destaque, 'Destaque', 'Uma história para começar'],
      [
        ultimas,
        'Últimas Notícias',
        'Novas análises sobre os movimentos culturais que redesenham o mundo.',
      ],
    ] as const) {
      const h2 = within(section).getByRole('heading', { level: 2 });
      expect(h2).toHaveAccessibleName(title);
      const p = within(section).getByText(subtitle);
      expect(p.tagName).toBe('P');
      expect(h2).not.toContainElement(p);
    }
  });

  it('só a imagem do Destaque vem antes; as do carrossel esperam', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const destaque = await screen.findByRole('region', { name: 'Destaque' });
    const hero = destaque.querySelector('img')!;
    expect(hero).toHaveAttribute('src', 'https://exemplo.test/2.webp');
    expect(hero).toHaveAttribute('loading', 'eager');
    expect(hero).toHaveAttribute('fetchpriority', 'high');

    const others = screen
      .getByRole('region', { name: 'Últimas Notícias' })
      .querySelectorAll('.news-card img');
    expect(others.length).toBeGreaterThanOrEqual(2);
    others.forEach((img) => {
      expect(img).toHaveAttribute('loading', 'lazy');
      expect(img).not.toHaveAttribute('fetchpriority');
    });
  });

  it('sem matérias, não há Destaque nem o subtítulo dele', async () => {
    vi.mocked(articleService.list).mockResolvedValue({
      data: { results: [] },
    } as never);
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    await screen.findByText('Nenhum artigo disponível no momento.');
    expect(screen.queryByRole('region', { name: 'Destaque' })).toBeNull();
    expect(screen.queryByText('Uma história para começar')).toBeNull();
  });
});

/**
 * Manifesto subindo linha a linha (Fatia 6b). Só quando o SplitText já está
 * na memória ao montar (navegação dentro do site): na carga fria o manifesto
 * é o LCP e fica parado (ver useLineReveal.test.tsx).
 */
describe('Home — manifesto em linhas (Fatia 6b)', () => {
  const FRASE =
    'O Interpop é um projeto independente que busca analisar criticamente o Soft Power e seu papel na manutenção da hegemonia global.';
  let clock: Awaited<ReturnType<typeof gsapClock>>;

  beforeEach(async () => {
    holdIdle();
    stubMotionMedia();
    await loadSplitText();
    clock = await gsapClock();
  });
  afterEach(() => {
    clock.reset();
    releaseIdle();
    unstubMotionMedia();
  });

  it('durante a subida, o título e a seção do hero têm a frase inteira como nome', async () => {
    clock.pause();
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const h1 = screen.getByRole('heading', { level: 1, name: FRASE });
    expect(h1.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(
      0,
    );
    expect(screen.getByRole('region', { name: FRASE })).toHaveClass(
      'home-hero',
    );
    await screen.findByText('Nenhum artigo disponível no momento.');
  });

  it('no fim, o manifesto volta a ser o HTML de sempre, com os destaques em itálico', async () => {
    clock.fast(60);
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const h1 = screen.getByRole('heading', { level: 1 });
    await waitFor(() => expect(h1).not.toHaveAttribute('aria-label'));
    expect(h1.querySelectorAll('em')).toHaveLength(2);
    expect(h1.querySelector('div')).toBeNull();
    expect(h1).toHaveTextContent(FRASE);
    await screen.findByText('Nenhum artigo disponível no momento.');
  });

  it('com movimento reduzido, o manifesto não se divide', async () => {
    unstubMotionMedia();
    stubMotionMedia({ reducedMotion: true });
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).not.toHaveAttribute('aria-label');
    expect(h1.querySelector('div')).toBeNull();
    await screen.findByText('Nenhum artigo disponível no momento.');
  });
});
