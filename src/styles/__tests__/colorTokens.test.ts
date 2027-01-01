/**
 * Cores por token (Fatia 4a, ADR-057).
 *
 * O modo escuro só troca valores em global.css. Isso só funciona se:
 * - nenhuma cor for escrita direto fora de global.css;
 * - cada token tiver um sentido só: fundo, texto ou texto sobre a cor.
 *   `--clr-white` já foi fundo de cartão e texto sobre navy ao mesmo tempo:
 *   no escuro, o primeiro muda e o segundo não.
 */
import { describe, expect, it } from 'vitest';
import {
  blank,
  GLOBAL_CSS as GLOBAL,
  parseCss,
  sources,
  type Decl,
} from '@/test/css';

/** CSS que pode ter cor escrita direto. */
const CSS_EXCEPTIONS: Record<string, string> = {
  'mocks/demo/badge/DemoPanel.css':
    'painel da demo: não vai para o site publicado',
};

/** TypeScript que pode ter cor escrita direto. */
const TS_EXCEPTIONS: Record<string, string> = {
  'components/home/globe/geo.ts':
    'cores do globo no canvas, iguais nos dois temas; as da esfera vêm dos tokens',
  'components/ui/NewsCard.tsx':
    'imagem reserva em data URI: o SVG não enxerga os tokens da página',
  'motion/feedback.ts':
    'valor reserva para quando o CSS não carregou (o GSAP pede cor pronta)',
};

/** Variáveis que só o JavaScript define; o CSS traz valor reserva. */
const SET_BY_JS: Record<string, string> = {
  '--c': 'cor da etiqueta do fluxo ativo, posta por globeMotion.ts',
  '--ratio': 'proporção da foto do texto, posta por ArticleBody.tsx',
};

const files = Object.keys(sources);
const read = (file: string) => sources[file];

const NAMED =
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black ' +
  'blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse ' +
  'chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan ' +
  'darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta ' +
  'darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
  'darkslateblue darkslategray darkslategrey darkturquoise darkviolet ' +
  'deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite ' +
  'forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green ' +
  'greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender ' +
  'lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
  'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink ' +
  'lightsalmon lightseagreen lightskyblue lightslategray lightslategrey ' +
  'lightsteelblue lightyellow lime limegreen linen magenta maroon ' +
  'mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
  'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
  'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive ' +
  'olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise ' +
  'palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
  'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ' +
  'seagreen seashell sienna silver skyblue slateblue slategray slategrey ' +
  'snow springgreen steelblue tan teal thistle tomato turquoise violet ' +
  'wheat white whitesmoke yellow yellowgreen';

const HEX_OR_FUNCTION =
  /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const NAMED_COLOR = new RegExp(
  `(?<![\\w-])(?:${NAMED.replace(/ /g, '|')})(?![\\w-])`,
  'i',
);

/** `transparent` e `currentColor` não são cor escrita: valem em todo tema. */
const hasLiteralColor = (value: string) =>
  HEX_OR_FUNCTION.test(value) || NAMED_COLOR.test(value);

const uses = (d: Decl, token: string) =>
  new RegExp(`var\\(\\s*${token}(?![\\w-])`).test(d.value);
const show = (d: Decl) =>
  `${d.file}:${d.line} ${d.selector} { ${d.prop}: ${d.value} }`;

const cssFiles = files.filter((f) => f.endsWith('.css'));
const all = cssFiles.flatMap((f) => parseCss(f));
const site = all.filter((d) => d.file !== GLOBAL && !CSS_EXCEPTIONS[d.file]);

const isBackground = (d: Decl) => /^background(-color|-image)?$/.test(d.prop);
const isInk = (d: Decl) =>
  /^(color|stroke|fill|caret-color|outline(-color)?|border(-(top|right|bottom|left))?(-color)?)$/.test(
    d.prop,
  );

// ── Regras ───────────────────────────────────────────────────────────────

describe('cores do site só por token', () => {
  it('o leitor de CSS acha comentário, cor por nome, var() e última linha sem ;', () => {
    const css = `/* #fff */
.a { white-space: nowrap; color: WHITE }
@media (min-width: 1px) {
  .b > .c {
    background: linear-gradient(var(--x, #abc), transparent);
    content: '#fff;';
  }
}`;
    const found = parseCss('x.css', css);
    expect(found.map((d) => [d.line, d.selector, d.prop])).toEqual([
      [2, '.a', 'white-space'],
      [2, '.a', 'color'],
      [5, '.b > .c', 'background'],
      [6, '.b > .c', 'content'],
    ]);
    expect(found.map((d) => hasLiteralColor(d.value))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('lê todo o CSS do site', () => {
    expect(cssFiles).toContain(GLOBAL);
    expect(cssFiles.length).toBeGreaterThan(30);
    expect(site.length).toBeGreaterThan(1000);
  });

  it('nenhum CSS fora de global.css escreve cor direto', () => {
    expect(site.filter((d) => hasLiteralColor(d.value)).map(show)).toEqual([]);
  });

  it('nenhum componente escreve cor direto no TypeScript', () => {
    const literal = files
      .filter((f) => /\.tsx?$/.test(f))
      .filter((f) => !/(^|\/)(__tests__|test|mocks)\/|\.(test|spec)\./.test(f))
      .filter((f) => !TS_EXCEPTIONS[f])
      .flatMap((f) =>
        read(f)
          .replace(/\/\*[\s\S]*?\*\//g, blank)
          .split('\n')
          .map((line, i) => ({ line: line.replace(/(^|\s)\/\/.*$/, ''), i }))
          .filter(({ line }) => HEX_OR_FUNCTION.test(line))
          .map(({ line, i }) => `${f}:${i + 1} ${line.trim()}`),
      );
    expect(literal).toEqual([]);
  });

  it('toda variável usada existe', () => {
    const defined = new Set(all.map((d) => d.prop));
    const missing = all.flatMap((d) =>
      [...d.value.matchAll(/var\(\s*(--[\w-]+)/g)]
        .filter(([, name]) => !defined.has(name) && !SET_BY_JS[name])
        .map(([, name]) => `${name} em ${show(d)}`),
    );
    expect(missing).toEqual([]);
  });

  it('as exceções ainda são necessárias', () => {
    for (const f of Object.keys(CSS_EXCEPTIONS))
      expect(
        parseCss(f).some((d) => hasLiteralColor(d.value)),
        f,
      ).toBe(true);
    for (const f of Object.keys(TS_EXCEPTIONS))
      expect(read(f), f).toMatch(HEX_OR_FUNCTION);
    for (const name of Object.keys(SET_BY_JS))
      expect(
        all.some((d) => uses(d, name)),
        name,
      ).toBe(true);
  });
});

describe('cada token de cor tem um sentido só', () => {
  it('--clr-white e --clr-primary-dark só servem de base em global.css', () => {
    // Fundo de cartão, menu e campo: --clr-surface. Texto sobre a cor
    // principal: --clr-on-primary. Sobre painel navy: --clr-on-panel.
    const base = site.filter(
      (d) => uses(d, '--clr-white') || uses(d, '--clr-primary-dark'),
    );
    expect(base.map(show)).toEqual([]);
    const inTs = files.filter(
      (f) => /(?<!\.test)\.tsx?$/.test(f) && read(f).includes('--clr-white)'),
    );
    expect(inTs).toEqual([]);
  });

  it('token de texto não vira fundo', () => {
    const wrong = site.filter(
      (d) =>
        isBackground(d) &&
        // --clr-on-panel-08 e afins são véus claros sobre o navy: podem.
        /var\(\s*--clr-(on-[a-z]+(-[a-z]+)*|[a-z]+-text(-[a-z]+)?)\s*[,)]/.test(
          d.value,
        ),
    );
    expect(wrong.map(show)).toEqual([]);
  });

  it('token de fundo não vira texto, borda nem contorno', () => {
    const FILLS = [
      '--clr-primary',
      '--clr-primary-hover',
      '--clr-surface',
      '--clr-panel',
      '--clr-panel-raised',
      '--clr-panel-band',
      '--clr-inverse',
      '--clr-danger',
      '--clr-danger-hover',
    ];
    const wrong = site.filter(
      (d) =>
        isInk(d) &&
        FILLS.some(
          (token) =>
            uses(d, token) &&
            // Botão cheio: a borda pode ter a cor do próprio fundo.
            !(
              d.prop.startsWith('border') &&
              d.block.some((o) => isBackground(o) && uses(o, token))
            ),
        ),
    );
    expect(wrong.map(show)).toEqual([]);
  });
});
