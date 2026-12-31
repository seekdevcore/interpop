/**
 * O link "Pular para o conteúdo" aparece sobre o menu. O contorno de foco
 * dele já foi branco sobre o menu branco, e não dava para ver.
 *
 * Lê o CSS com `?raw` porque o jsdom não aplica folha de estilo importada.
 */
import { describe, expect, it } from 'vitest';
import { colorOf, contrast, over, type Theme } from '@/test/colors';
import layoutCss from './PageLayout.css?raw';

describe('link "Pular para o conteúdo"', () => {
  const token =
    /\.skip-link:focus-visible\s*\{[^}]*outline:[^;]*var\((--[\w-]+)\)/.exec(
      layoutCss,
    )?.[1] ?? '';

  it.each<Theme>(['claro', 'escuro'])(
    'o contorno de foco se destaca do menu %s (WCAG 1.4.11, 3:1)',
    (theme) => {
      // o menu é translúcido: por baixo dele passa o fundo da página
      const menu = over(
        colorOf('--clr-navbar-bg', theme),
        colorOf('--clr-bg', theme),
      );
      expect(contrast(colorOf(token, theme), menu)).toBeGreaterThanOrEqual(3);
    },
  );
});
