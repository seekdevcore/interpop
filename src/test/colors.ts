/**
 * Contas de cor para os testes de contraste: valor de um token em cada tema,
 * mistura de cor translúcida com o fundo e contraste do WCAG 2.2.
 */
import { GLOBAL_CSS, parseCss } from './css';

export type Theme = 'claro' | 'escuro';
/** Vermelho, verde e azul de 0 a 255; opacidade de 0 a 1. */
export type Rgba = [number, number, number, number];

const globalDecls = parseCss(GLOBAL_CSS);
const tokensOf = (selector: string) =>
  new Map(
    globalDecls
      .filter((d) => d.selector === selector && d.prop.startsWith('--'))
      .map((d) => [d.prop, d.value]),
  );

/** Tokens de `:root` (tema claro). */
export const lightTokens = tokensOf(':root');
/** Tokens de `html.dark`: só o que o tema escuro troca. */
export const darkTokens = tokensOf('html.dark');

function parse(value: string): Rgba | null {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value)?.[1];
  if (hex) {
    const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
    return [0, 2, 4]
      .map((i) => parseInt(full.slice(i, i + 2), 16))
      .concat(1) as Rgba;
  }
  const rgba = /^rgba?\(([^)]+)\)$/.exec(value)?.[1].split(',').map(Number);
  return rgba ? [rgba[0], rgba[1], rgba[2], rgba[3] ?? 1] : null;
}

/** Cor de um token no tema, seguindo os apelidos (`var(--outro)`). */
export function colorOf(token: string, theme: Theme): Rgba {
  const value =
    (theme === 'escuro' ? darkTokens.get(token) : undefined) ??
    lightTokens.get(token);
  if (!value) throw new Error(`${token} não existe em ${GLOBAL_CSS}`);
  const alias = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (alias) return colorOf(alias, theme);
  const color = parse(value);
  if (!color) throw new Error(`${token}: ${value} não é uma cor simples`);
  return color;
}

/** A cor de cima pintada sobre a de baixo (que precisa ser opaca). */
export function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3];
  const mix = (i: 0 | 1 | 2) => top[i] * a + bottom[i] * (1 - a);
  return [mix(0), mix(1), mix(2), 1];
}

function luminance([r, g, b]: Rgba): number {
  const [lr, lg, lb] = [r, g, b]
    .map((c) => c / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/** Contraste entre a tinta e um fundo opaco, de 1 a 21. */
export function contrast(ink: Rgba, ground: Rgba): number {
  const [hi, lo] = [luminance(over(ink, ground)), luminance(ground)].sort(
    (x, y) => y - x,
  );
  return (hi + 0.05) / (lo + 0.05);
}
