/**
 * Contraste dos dois temas (Fatia 4b, ADR-057; WCAG 2.2, 1.4.3 e 1.4.11).
 *
 * Os pares vêm de dois lugares:
 * - do próprio CSS, quando a mesma regra dá a cor do texto e a do fundo;
 * - da tabela GROUNDS, quando o fundo vem de um bloco acima. Um teste confere
 *   que nenhuma cor de texto do site ficou fora dela.
 */
import { describe, expect, it } from 'vitest';
import {
  colorOf,
  contrast,
  darkTokens,
  lightTokens,
  over,
  type Rgba,
  type Theme,
} from '@/test/colors';
import { GLOBAL_CSS, parseCss, sources, type Decl } from '@/test/css';

const THEMES: Theme[] = ['claro', 'escuro'];

/** Um token, ou uma pilha deles: o primeiro por cima, o último opaco. */
type Ground = string | string[];

const PAGE = ['--clr-bg', '--clr-surface'];
const TINTS = ['--clr-primary-50', '--clr-primary-100'];
const PANELS = ['--clr-panel', '--clr-panel-raised', '--clr-panel-band'];
/** Campo e caixa de confirmação do cartão da página Newsletter. */
const SIGNUP_BOX = ['--clr-on-panel-08', '--clr-panel-raised'];
const NAVBAR = ['--clr-navbar-bg', '--clr-bg'];
/** Faixa do convite da newsletter, acima do rodapé. */
const INVITE = '--clr-accent-soft';

/** Onde cada cor de texto aparece sem fundo na mesma regra. */
const GROUNDS: Record<string, Ground[]> = {
  '--clr-text': [...PAGE, '--clr-primary-50', NAVBAR],
  '--clr-muted': [...PAGE, '--clr-primary-50', NAVBAR],
  '--clr-subtle': PAGE,
  '--clr-primary-text': [...PAGE, ...TINTS, NAVBAR],
  '--clr-primary-text-strong': [...PAGE, ...TINTS],
  '--clr-on-primary': ['--clr-primary', '--clr-primary-hover'],
  '--clr-on-cat': ['--clr-primary-text'],

  '--clr-error': PAGE,
  '--clr-error-text': [...PAGE, INVITE],
  '--clr-error-text-strong': PAGE,
  '--clr-error-text-deep': [...PAGE, '--clr-error-tint', '--clr-error-wash'],
  '--clr-success-text': PAGE,
  '--clr-preview-text': ['--clr-surface'],

  '--clr-invite-text': [INVITE],
  '--clr-invite-success': [INVITE],

  '--clr-comment-text': PAGE,
  '--clr-comment-muted': PAGE,
  '--clr-comment-faint': PAGE,
  '--clr-like': PAGE,

  '--clr-cat-musica': PAGE,
  '--clr-cat-moda': PAGE,
  '--clr-cat-cinema': PAGE,
  '--clr-cat-literatura': PAGE,
  '--clr-cat-cultura-digital': PAGE,

  // marca de campo obrigatório e links do editor
  '--clr-terracotta': PAGE,

  '--clr-on-panel': [...PANELS, SIGNUP_BOX],
  '--clr-on-panel-90': PANELS,
  '--clr-on-panel-85': PANELS,
  '--clr-on-panel-80': PANELS,
  '--clr-on-panel-70': PANELS,
  '--clr-on-panel-65': PANELS,
  '--clr-on-panel-60': PANELS,
  '--clr-accent': ['--clr-panel-band', '--clr-panel-raised'],
  '--clr-panel-placeholder': [SIGNUP_BOX],
  '--clr-on-panel-error': PANELS,
  '--clr-on-panel-error-80': PANELS,
  '--clr-on-panel-alert': PANELS,

  // a etiqueta passa sobre o fundo do painel e sobre o lado claro da esfera
  '--clr-globe-text': [
    ['--clr-globe-label-bg', '--clr-globe-bg'],
    ['--clr-globe-label-bg', '--clr-globe-sphere-lit'],
  ],
};

/** Editorias: a cor chega por variável do componente (selo e filtro). */
const CATEGORIES = [
  'musica',
  'moda',
  'cinema',
  'literatura',
  'cultura-digital',
].map((slug) => `--clr-cat-${slug}`);

/** Variáveis de componente no lugar da cor; os pares delas estão abaixo. */
const COMPONENT_VARS = ['--badge-fg', '--chip-color', '--cat-color'];
const COMPONENT_PAIRS: [string, Ground][] = [
  ...CATEGORIES.flatMap((cat): [string, Ground][] => [
    [cat, `${cat}-bg`],
    ['--clr-on-cat', cat],
  ]),
  // selo sem editoria e filtro ativo sem cor própria
  ['--clr-primary-text', '--clr-primary-100'],
  ['--clr-on-cat', '--clr-primary'],
];

/** Texto sobre foto: o fundo é a imagem, e nada muda entre os temas. */
const ON_PHOTO = /^--clr-on-media/;

/** O que não é texto e precisa de 3:1 para ser visto (1.4.11). */
const NON_TEXT: [string, Ground][] = [
  // contorno de campo de formulário
  ...PAGE.map((g): [string, Ground] => ['--clr-field-line', g]),
  ['--clr-comment-field-line', '--clr-bg'],
  ['--clr-comment-field-line', '--clr-surface'],
  ['--clr-error', '--clr-surface'],
  // foco e campo ativo
  ...[...PAGE, NAVBAR].map((g): [string, Ground] => ['--clr-primary-text', g]),
  // convite da newsletter: contorno do campo (por fora e por dentro), foco e
  // botão
  ['--clr-invite-line', INVITE],
  ['--clr-invite-line', '--clr-surface'],
  ['--clr-primary-text', INVITE],
  ['--clr-primary', INVITE],
  // preenchimentos
  ...PAGE.map((g): [string, Ground] => ['--clr-primary', g]),
  ...PAGE.map((g): [string, Ground] => ['--clr-success', g]),
  ['--clr-on-success', '--clr-success'],
  ['--clr-success-icon', '--clr-bg'],
  ['--clr-error', '--clr-error-soft'],
  // gráficos e barras de Métricas
  ['--clr-chart-1', '--clr-surface'],
  ['--clr-chart-2', '--clr-surface'],
  ['--clr-chart-axis', '--clr-surface'],
  ['--clr-cat-default', '--clr-surface'],
];

/** Regras com cor e fundo juntos em que a cor é de ícone, não de texto. */
const ICON_RULES: Record<string, string> = {
  '.create-post__success-icon': 'marca de publicado',
  '.admin__stat-card--danger .admin__stat-icon': 'ícone do cartão de pedidos',
};

/**
 * Pares do tema claro que já reprovavam antes desta fatia. O tema claro não
 * muda aqui (ADR-057), então eles ficam anotados. O escuro não tem exceção.
 */
const LIGHT_DEBT = new Set<string>([
  // comentários: curtir, apagar, e a data em cinza-claro (2,4 a 4,4:1)
  '--clr-like em --clr-error-tint (4.5:1)',
  '--clr-like em --clr-bg (4.5:1)',
  '--clr-error em --clr-error-tint (4.5:1)',
  '--clr-comment-faint em --clr-bg (4.5:1)',
  '--clr-comment-faint em --clr-surface (4.5:1)',
  // texto de exemplo do campo da página Newsletter (4,0:1)
  '--clr-panel-placeholder em --clr-on-panel-08 sobre --clr-panel-raised (4.5:1)',
  // contorno de campo (1,1 a 1,5:1)
  '--clr-field-line em --clr-bg (3:1)',
  '--clr-field-line em --clr-surface (3:1)',
  '--clr-comment-field-line em --clr-bg (3:1)',
  '--clr-comment-field-line em --clr-surface (3:1)',
]);

// ── Pares do CSS ─────────────────────────────────────────────────────────

const decls = Object.keys(sources)
  .filter((f) => f.endsWith('.css') && !/^mocks\//.test(f))
  .flatMap((f) => parseCss(f))
  .filter((d) => !d.prop.startsWith('--'));
const varsIn = (value: string) =>
  [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(([, name]) => name);
/** Tokens do fundo de um bloco. Degradê não conta: aqui ele só faz enfeite. */
const groundVars = (block: Decl[]) =>
  block
    .filter((d) => /^background(-color)?$/.test(d.prop))
    .flatMap((d) =>
      varsIn(d.value.replace(/[\w-]+-gradient\((?:[^()]|\([^()]*\))*\)/g, '')),
    )
    .filter((v) => v.startsWith('--clr-'));

interface Pair {
  ink: string;
  ground: Ground;
  where: string;
  min: number;
}

/** Fundos possíveis de uma cor; a translúcida é pintada sobre a página. */
function grounds(token: string): Ground[] {
  if (THEMES.every((t) => colorOf(token, t)[3] === 1)) return [token];
  const below = /-panel/.test(token) ? PANELS : PAGE;
  return below.map((base) => [token, base]);
}

const sameRule: Pair[] = decls
  .filter((d) => d.prop === 'color')
  .flatMap((d) => {
    const inks = varsIn(d.value).filter((v) => v.startsWith('--clr-'));
    const backs = groundVars(d.block);
    return inks
      .filter((ink) => !ON_PHOTO.test(ink))
      .flatMap((ink) =>
        backs.flatMap(grounds).map((ground) => ({
          ink,
          ground,
          where: `${d.file.split('/').pop()}:${d.line}`,
          min: ICON_RULES[d.selector] ? 3 : 4.5,
        })),
      );
  });

const table: Pair[] = [
  ...Object.entries(GROUNDS).flatMap(([ink, list]) =>
    list.map((ground) => ({ ink, ground, where: 'tabela', min: 4.5 })),
  ),
  ...COMPONENT_PAIRS.map(([ink, ground]) => ({
    ink,
    ground,
    where: 'editorias',
    min: 4.5,
  })),
  ...NON_TEXT.map(([ink, ground]) => ({
    ink,
    ground,
    where: 'não é texto',
    min: 3,
  })),
];

function paint(ground: Ground, theme: Theme): Rgba {
  const stack = [ground].flat().map((token) => colorOf(token, theme));
  return stack.reduceRight((below, top) => over(top, below));
}

const name = ({ ink, ground, min }: Pair) =>
  `${ink} em ${[ground].flat().join(' sobre ')} (${min}:1)`;

/** Pares abaixo do mínimo, sem repetir, com o contraste medido. */
function failures(theme: Theme): Map<string, string> {
  const out = new Map<string, string>();
  for (const pair of [...sameRule, ...table]) {
    const ratio = contrast(colorOf(pair.ink, theme), paint(pair.ground, theme));
    if (ratio >= pair.min || out.has(name(pair))) continue;
    out.set(name(pair), `${ratio.toFixed(2)}:1, ${pair.where}`);
  }
  return out;
}

const list = (found: Map<string, string>) =>
  [...found].map(([key, detail]) => `${key} = ${detail}`);

// ── Testes ───────────────────────────────────────────────────────────────

describe('contraste nos dois temas', () => {
  it('as contas batem com valores conhecidos', () => {
    const black: Rgba = [0, 0, 0, 1];
    const white: Rgba = [255, 255, 255, 1];
    expect(contrast(black, white)).toBeCloseTo(21, 5);
    expect(contrast(white, white)).toBe(1);
    expect(contrast([0, 0, 0, 0.5], white)).toBeCloseTo(3.98, 1);
    expect(colorOf('--clr-primary-text', 'claro')).toEqual([25, 20, 76, 1]);
  });

  it('acha os pares no CSS', () => {
    expect(sameRule.length).toBeGreaterThan(60);
  });

  it('no escuro, todo texto dá 4,5:1 e todo contorno, 3:1', () => {
    expect(list(failures('escuro'))).toEqual([]);
  });

  it('no claro também, fora o que já reprovava antes', () => {
    const found = failures('claro');
    for (const known of LIGHT_DEBT) found.delete(known);
    expect(list(found)).toEqual([]);
  });

  it('as exceções do claro ainda são necessárias', () => {
    const found = failures('claro');
    expect([...LIGHT_DEBT].filter((known) => !found.has(known))).toEqual([]);
  });

  it('nenhuma cor de texto do site ficou fora da tabela', () => {
    const missing = decls
      .filter((d) => d.prop === 'color')
      .filter((d) => groundVars(d.block).length === 0)
      .flatMap((d) =>
        varsIn(d.value)
          .filter((v) => !GROUNDS[v] && !COMPONENT_VARS.includes(v))
          .filter((v) => !ON_PHOTO.test(v))
          .map((v) => `${v} em ${d.file}:${d.line} ${d.selector}`),
      );
    expect(missing).toEqual([]);
  });
});

describe('bloco html.dark', () => {
  it('avisa o navegador, para barra de rolagem e campo nativo', () => {
    const scheme = parseCss(GLOBAL_CSS).find(
      (d) => d.selector === 'html.dark' && d.prop === 'color-scheme',
    );
    expect(scheme?.value).toBe('dark');
  });

  it('só troca token que existe no claro', () => {
    const unknown = [...darkTokens.keys()].filter((t) => !lightTokens.has(t));
    expect(unknown).toEqual([]);
  });

  it('não mexe no que vale para os dois temas', () => {
    // O QR precisa do branco para o leitor; o resto fica sobre foto, sobre
    // painel escuro ou sobre vermelho, que não mudam.
    const fixed =
      /^--clr-(qr|on-danger|inverse|on-inverse|on-media|media-scrim|on-panel)/;
    expect([...darkTokens.keys()].filter((t) => fixed.test(t))).toEqual([]);
    expect(colorOf('--clr-qr', 'escuro')).toEqual([255, 255, 255, 1]);
  });

  it('a faixa "Como trabalhamos" tem valor nos dois temas', () => {
    for (const tokens of [lightTokens, darkTokens])
      expect(tokens.get('--clr-panel-band')).toBe('#17132d');
    // No escuro ela quase tem a luz da página: quem separa é o contorno.
    const edge = contrast(
      colorOf('--clr-panel-line', 'escuro'),
      colorOf('--clr-bg', 'escuro'),
    );
    expect(edge).toBeGreaterThan(1.25);
    const lines = decls.filter(
      (d) => d.selector === '.about-method' && d.prop === 'border-block',
    );
    expect(lines.map((d) => d.value)).toEqual([
      '1px solid var(--clr-panel-line)',
    ]);
  });

  it('nenhuma editoria usa a cor da marca, que marca o que se clica', () => {
    for (const theme of THEMES) {
      const brand = colorOf('--clr-primary-text', theme);
      for (const cat of CATEGORIES)
        expect(colorOf(cat, theme), `${cat} no ${theme}`).not.toEqual(brand);
    }
  });

  it('o amarelo é o oficial, e os rosas do Make ficaram fora', () => {
    const yellow = colorOf('--clr-accent', 'claro');
    expect(yellow).toEqual([248, 176, 70, 1]);
    expect(colorOf('--clr-primary', 'escuro')).toEqual(yellow);
    expect(colorOf('--clr-primary-text', 'escuro')).toEqual(yellow);
    expect([...darkTokens.values()].join(' ')).not.toMatch(
      /#(c26598|dfa0c3|703a61)/i,
    );
  });
});
