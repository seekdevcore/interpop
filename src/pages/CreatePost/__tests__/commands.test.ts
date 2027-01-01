import { describe, expect, it } from 'vitest';

import { bodyErrors } from '@/utils/articleBody';
import {
  chooseOption,
  commandAt,
  GUIDE,
  insertCommand,
  MORE_COMMANDS,
  TOOLS,
  wrapSelection,
  type Edit,
} from '../commands';

/** Aplica a troca e devolve o texto com a seleção entre « e ». */
function applied(value: string, { from, to, text, select }: Edit) {
  const next = value.slice(0, from) + text + value.slice(to);
  const [start, end] = select;
  return `${next.slice(0, start)}«${next.slice(start, end)}»${next.slice(end)}`;
}

/** O texto com `|` no cursor, ou com a seleção entre dois `|`. */
function at(marked: string): [string, number, number] {
  const from = marked.indexOf('|');
  const last = marked.lastIndexOf('|');
  return [marked.replaceAll('|', ''), from, last > from ? last - 1 : from];
}

const tool = (label: string) => TOOLS.find((t) => t.label === label)!;
const more = (label: string) =>
  MORE_COMMANDS.flatMap(({ items }) => items).find((c) => c.label === label)!;

describe('barra de formatação', () => {
  it('envolve o trecho escolhido e o deixa selecionado', () => {
    const [value, from, to] = at('o |cinema coreano| cresceu');
    expect(
      applied(value, wrapSelection(value, from, to, tool('Negrito'))),
    ).toBe('o \\textbf{«cinema coreano»} cresceu');
  });

  it('sem seleção, põe um exemplo pronto para trocar', () => {
    const [value, from, to] = at('o | cresceu');
    expect(
      applied(value, wrapSelection(value, from, to, tool('Itálico'))),
    ).toBe('o \\textit{«termo estrangeiro»} cresceu');
  });

  it('separa o título do texto em volta com linhas em branco', () => {
    const [value, from, to] = at('antes\n|Meio|\ndepois');
    expect(
      applied(
        value,
        wrapSelection(value, from, to, tool('Subtítulo principal')),
      ),
    ).toBe('antes\n\n\\section{«Meio»}\n\ndepois');
  });

  it('não sobra linha em branco no começo nem no fim', () => {
    expect(applied('', wrapSelection('', 0, 0, tool('Sub-seção')))).toBe(
      '\\subsection{«Nome do Tópico»}',
    );
  });
});

describe('menu "Mais comandos"', () => {
  it('insere no meio da frase com o cursor no lugar de preencher', () => {
    const [value, from, to] = at('veja | hoje');
    expect(
      applied(value, insertCommand(value, from, to, more('Outra matéria'))),
    ).toBe('veja \\artigo{«»}{Leia mais} hoje');
  });

  it('põe a citação com autoria em bloco próprio', () => {
    const [value, from, to] = at('antes|');
    expect(
      applied(
        value,
        insertCommand(value, from, to, more('Citação com autoria')),
      ),
    ).toBe(
      'antes\n\n\\begin{quote}[«»]\n“Insira a citação aqui.”\n\\end{quote}',
    );
  });

  it('põe a imagem com o cursor no nome do arquivo', () => {
    expect(
      applied('', insertCommand('', 0, 0, more('Imagem com legenda'))),
    ).toBe(
      '\\begin{figure}\n  \\image{«»}\n  \\caption{Legenda ou crédito.}\n\\end{figure}',
    );
  });
});

describe('comando sob o cursor', () => {
  it.each([
    ['veja \\artigo{k-p|', { name: 'artigo', typed: 'k-p', from: 13 }],
    ['veja \\artigo{|}{Leia}', { name: 'artigo', typed: '', from: 13 }],
    ['\\begin{quote}[Bong J|]', { name: 'quote', typed: 'Bong J', from: 14 }],
    ['  \\image{pal|}', { name: 'image', typed: 'pal', from: 9 }],
  ])('%s', (marked, expected) => {
    const [value, caret] = at(marked);
    expect(commandAt(value, caret)).toEqual(expected);
  });

  it.each([
    'texto comum|',
    '\\artigo{k-pop}|{Leia}',
    '\\artigo{k-pop}{Le|ia}',
    '\\begin{quote}|',
    '\\begin{quote}[Autoria]|',
    '\\artigo{k-pop\n|',
    '\\image{palco.jpg}|',
  ])('nenhum em %s', (marked) => {
    const [value, caret] = at(marked);
    expect(commandAt(value, caret)).toBeNull();
  });
});

describe('escolher uma sugestão', () => {
  const choose = (marked: string, option: string) => {
    const [value, caret] = at(marked);
    return applied(
      value,
      chooseOption(value, caret, commandAt(value, caret)!, option),
    );
  };

  it('completa o comando que ainda não foi fechado', () => {
    expect(choose('🎬 veja \\artigo{on|', 'onda-coreana')).toBe(
      '🎬 veja \\artigo{onda-coreana}{«Leia mais»}',
    );
    expect(choose('\\begin{quote}[Bo|', 'Bong Joon-ho')).toBe(
      '\\begin{quote}[Bong Joon-ho]«»',
    );
  });

  it('troca o endereço inteiro, mesmo com o cursor no meio dele', () => {
    expect(choose('\\artigo{on|da}{Leia mais}.', 'onda-coreana')).toBe(
      '\\artigo{onda-coreana}{«Leia mais»}.',
    );
    expect(choose('\\begin{quote}[A|na]\nOi\n\\end{quote}', 'Bia')).toBe(
      '\\begin{quote}[Bia]«»\nOi\n\\end{quote}',
    );
  });

  it('a imagem fecha o comando e não ganha texto de link', () => {
    expect(choose('\\image{pa|', 'palco (1).jpg')).toBe(
      '\\image{palco (1).jpg}«»',
    );
    expect(choose('\\image{pa|lco.jpg}\n', 'plateia.jpg')).toBe(
      '\\image{plateia.jpg}«»\n',
    );
  });
});

describe('guia', () => {
  const examples = GUIDE.flatMap((group) => group.items);

  it('todo exemplo passa pelo leitor do corpo sem erro', () => {
    for (const { example } of examples)
      expect([example, bodyErrors(example)]).toEqual([example, []]);
  });

  it('cita todos os comandos do corpo', () => {
    const all = examples.map((item) => item.example).join('\n');
    for (const command of [
      '\\section{',
      '\\subsection{',
      '\\textbf{',
      '\\textit{',
      '\\begin{quote}',
      '\\begin{quote}[',
      '\\tag{',
      '\\artigo{',
      '\\href{',
      '\\begin{figure}',
      '\\image{',
      '\\begin{video}',
      '\\url{',
      '\\caption{',
    ])
      expect(all).toContain(command);
  });
});
