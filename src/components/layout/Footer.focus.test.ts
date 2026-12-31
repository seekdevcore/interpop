/**
 * O rodapé é azul-marinho nos dois temas. No claro, o contorno de foco padrão
 * também é, e quem usa o teclado não via em que link estava.
 *
 * Lê o CSS com `?raw` porque o jsdom não aplica folha de estilo importada.
 */
import { describe, expect, it } from 'vitest';
import { colorOf, contrast, type Theme } from '@/test/colors';
import footerCss from './Footer.css?raw';

describe('links do rodapé', () => {
  const token =
    /\.footer :focus-visible\s*\{[^}]*outline-color:\s*var\((--[\w-]+)\)/.exec(
      footerCss,
    )?.[1] ?? '--clr-primary-text';

  it.each<Theme>(['claro', 'escuro'])(
    'o contorno de foco se destaca do fundo no tema %s (WCAG 1.4.11, 3:1)',
    (theme) => {
      expect(
        contrast(colorOf(token, theme), colorOf('--clr-panel', theme)),
      ).toBeGreaterThanOrEqual(3);
    },
  );
});
