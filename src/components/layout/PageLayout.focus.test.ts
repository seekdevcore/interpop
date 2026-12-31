/**
 * O link "Pular para o conteúdo" aparece sobre o menu, que é branco. O
 * contorno de foco dele já foi branco também, e não dava para ver.
 *
 * Lê o CSS com `?raw` porque o jsdom não aplica folha de estilo importada.
 */
import { describe, expect, it } from 'vitest';
import layoutCss from './PageLayout.css?raw';
import globalCss from '../../styles/global.css?raw';

/** Valor de um token no tema claro (`:root`), seguindo os apelidos. */
function resolve(token: string): string {
  const value = new RegExp(`${token}:\\s*([^;]+);`).exec(globalCss)?.[1].trim();
  const alias = /^var\((--[\w-]+)\)$/.exec(value ?? '')?.[1];
  return alias ? resolve(alias) : (value ?? '');
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('link "Pular para o conteúdo"', () => {
  it('o contorno de foco se destaca do menu branco (WCAG 1.4.11, 3:1)', () => {
    const token =
      /\.skip-link:focus-visible\s*\{[^}]*outline:[^;]*var\((--[\w-]+)\)/.exec(
        layoutCss,
      )?.[1] ?? '';
    const ring = resolve(token);
    expect(ring).toMatch(/^#[\da-f]{6}$/i);
    expect(contrast(ring, resolve('--clr-surface'))).toBeGreaterThanOrEqual(3);
  });
});
