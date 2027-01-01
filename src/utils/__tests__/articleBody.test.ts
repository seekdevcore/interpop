import { describe, expect, it } from 'vitest';
import {
  bodyErrors,
  linkedImages,
  parseArticleBody,
  videoPlayerUrl,
} from '@/utils/articleBody';
import shared from './articleBodyCases.json';

// O pytest lê o mesmo arquivo (backend/apps/articles/tests/test_body_syntax.py).
describe('sintaxe do corpo: casos compartilhados com o servidor', () => {
  it.each(shared.cases)('$name', ({ body, errors }) => {
    expect(bodyErrors(body, shared.articles, shared.photos)).toEqual(errors);
  });
});

describe('sintaxe do corpo: o que só existe no site', () => {
  it('sem a lista de matérias, \\artigo não acusa endereço inexistente', () => {
    expect(bodyErrors('\\artigo{some}{x}')).toEqual([]);
    expect(bodyErrors('\\artigo{../admin}{x}')).toHaveLength(1);
  });

  it('sem a lista de fotos, \\image não acusa arquivo inexistente', () => {
    const body =
      '\\begin{figure}\n\\image{ palco.jpg }\n\\caption{Palco.}\n\\end{figure}';
    expect(bodyErrors(body)).toEqual([]);
    expect(bodyErrors(body, [], [])).toHaveLength(1);
    expect(parseArticleBody(body).blocks).toEqual([
      {
        type: 'photo',
        name: 'palco.jpg',
        caption: [{ type: 'text', text: 'Palco.' }],
      },
    ]);
  });

  it('linkedImages acha os nomes citados, sem os espaços das pontas', () => {
    const body =
      '\\image{ a (1).jpg }\r\n\\image{b.png} \\image{b.png} \\image{';
    expect([...linkedImages(body)]).toEqual(['a (1).jpg', 'b.png']);
  });

  it('entrega os blocos na ordem do texto', () => {
    const { blocks } = parseArticleBody(
      '\\section{A}\n\nUm \\textbf{dois}.\n\n\\begin{quote}[Renata]\nFala.\n\nOutra.\n\\end{quote}',
    );
    expect(blocks).toEqual([
      { type: 'section', children: [{ type: 'text', text: 'A' }] },
      {
        type: 'paragraph',
        children: [
          { type: 'text', text: 'Um ' },
          { type: 'bold', children: [{ type: 'text', text: 'dois' }] },
          { type: 'text', text: '.' },
        ],
      },
      {
        type: 'quote',
        cite: [{ type: 'text', text: 'Renata' }],
        paragraphs: [
          [{ type: 'text', text: 'Fala.' }],
          [{ type: 'text', text: 'Outra.' }],
        ],
      },
    ]);
  });

  it('o trecho com erro fica inteiro e o resto do texto continua', () => {
    expect(parseArticleBody('Um \\negrito{dois} três.').blocks).toEqual([
      {
        type: 'paragraph',
        children: [
          { type: 'text', text: 'Um ' },
          { type: 'error', text: '\\negrito{dois}' },
          { type: 'text', text: ' três.' },
        ],
      },
    ]);
  });

  it.each([
    [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1',
    ],
    [
      'https://vimeo.com/76979871',
      'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1',
    ],
    [
      'https://vimeo.com/76979871/8272103f6e',
      'https://player.vimeo.com/video/76979871?h=8272103f6e&autoplay=1&dnt=1',
    ],
  ])(
    'monta o endereço do player só com o código do vídeo: %s',
    (typed, player) => {
      const [block] = parseArticleBody(
        `\\begin{video}\\url{${typed}}\\end{video}`,
      ).blocks;
      expect(block.type === 'video' && videoPlayerUrl(block.video)).toBe(
        player,
      );
    },
  );

  it.each([
    ['abre', '\\textbf{'.repeat(100_000)],
    ['abre e fecha', '\\textbf{'.repeat(100_000) + '}'.repeat(100_000)],
    ['chaves', '{'.repeat(800_000)],
    ['blocos abertos', '\\begin{quote}'.repeat(60_000)],
    ['blocos colados', '\\begin{quote}x\\end{quote}'.repeat(30_000)],
    ['parágrafos', 'x\n\n'.repeat(250_000) + '\\x'],
    ['espaços', '\n' + ' '.repeat(800_000)],
    ['erros', '\\x '.repeat(250_000)],
    [
      'endereço comprido',
      `\\begin{video}\\url{https://youtube.com/watch?${'v=dQw4w9WgXcQ&'.repeat(50_000)} }\\end{video}`,
    ],
  ])('texto hostil não trava a página: %s', (_name, body) => {
    const start = performance.now();
    parseArticleBody(body, []);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
