/**
 * NewsCard: qual imagem o navegador busca primeiro (F7).
 *
 * `priority` é para a imagem que abre a página (Destaque da Home, primeiro
 * card de Notícias). Todas as outras esperam a vez com `loading="lazy"`.
 */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { makeArticle } from '@/test/articles';
import { NewsCard } from '../NewsCard';

const COVER = 'https://exemplo.test/capa.webp';

function renderCard(props: Partial<Parameters<typeof NewsCard>[0]> = {}) {
  render(
    <MemoryRouter>
      <NewsCard article={makeArticle(1, { cover_image: COVER })} {...props} />
    </MemoryRouter>,
  );
  return document.querySelector<HTMLImageElement>('.news-card__image img')!;
}

describe('NewsCard — ordem de carregamento da imagem', () => {
  it.each(['default', 'featured', 'compact'] as const)(
    'sem priority, a variante %s espera a vez',
    (variant) => {
      const img = renderCard({ variant });
      expect(img).toHaveAttribute('loading', 'lazy');
      expect(img).not.toHaveAttribute('fetchpriority');
    },
  );

  it.each(['default', 'featured'] as const)(
    'com priority, a variante %s carrega já e na frente das outras',
    (variant) => {
      const img = renderCard({ variant, priority: true });
      expect(img).toHaveAttribute('src', COVER);
      expect(img).toHaveAttribute('loading', 'eager');
      expect(img).toHaveAttribute('decoding', 'async');
      expect(img).toHaveAttribute('fetchpriority', 'high');
    },
  );
});
