/**
 * Os comandos do corpo (ADR-061) que a barra, o menu, as sugestões e o guia do
 * editor oferecem, e as contas de texto de cada um. Nada aqui toca na tela: as
 * funções devolvem a troca, e o `BodyField` a aplica.
 */
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Quote,
  type LucideIcon,
} from 'lucide-react';

/** Trocar `from`–`to` por `text`; `select` é a seleção no texto já trocado. */
export interface Edit {
  from: number;
  to: number;
  text: string;
  select: [number, number];
}

interface Tool {
  label: string;
  icon: LucideIcon;
  open: string;
  close: string;
  /** O que entra quando não há trecho escolhido. */
  sample: string;
  /** Precisa de linhas em branco em volta. */
  block?: boolean;
}

export const TOOLS: Tool[] = [
  {
    label: 'Negrito',
    icon: Bold,
    open: '\\textbf{',
    close: '}',
    sample: 'texto em destaque',
  },
  {
    label: 'Itálico',
    icon: Italic,
    open: '\\textit{',
    close: '}',
    sample: 'termo estrangeiro',
  },
  {
    label: 'Subtítulo principal',
    icon: Heading2,
    open: '\\section{',
    close: '}',
    sample: 'Título da Seção',
    block: true,
  },
  {
    label: 'Sub-seção',
    icon: Heading3,
    open: '\\subsection{',
    close: '}',
    sample: 'Nome do Tópico',
    block: true,
  },
  {
    label: 'Citação',
    icon: Quote,
    open: '\\begin{quote}\n',
    close: '\n\\end{quote}',
    sample: '“Insira a citação aqui.”',
    block: true,
  },
];

export interface Command {
  label: string;
  /** Como ele aparece no menu. */
  hint: string;
  /** `|` é onde o cursor para. */
  text: string;
  block?: boolean;
}

export const MORE_COMMANDS: { title: string; items: Command[] }[] = [
  {
    title: 'Citação',
    items: [
      {
        label: 'Citação com autoria',
        hint: '\\begin{quote}[Autor]',
        text: '\\begin{quote}[|]\n“Insira a citação aqui.”\n\\end{quote}',
        block: true,
      },
    ],
  },
  {
    title: 'Links',
    items: [
      {
        label: 'Tag ou categoria',
        hint: '\\tag{slug}{Texto}',
        text: '\\tag{|slug-do-topico}{Texto da tag}',
      },
      {
        label: 'Outra matéria',
        hint: '\\artigo{slug}{Texto}',
        text: '\\artigo{|}{Leia mais}',
      },
      {
        label: 'Link externo',
        hint: '\\href{url}{Texto}',
        text: '\\href{|https://site.com}{Clique aqui}',
      },
    ],
  },
  {
    title: 'Mídias',
    items: [
      {
        label: 'Imagem com legenda',
        hint: '\\begin{figure}',
        text: '\\begin{figure}\n  \\image{|}\n  \\caption{Legenda ou crédito.}\n\\end{figure}',
        block: true,
      },
      {
        label: 'Vídeo externo',
        hint: '\\url{youtube.com}',
        text: '\\begin{video}\n  \\url{|https://youtube.com/watch?v=123}\n  \\caption{Legenda do vídeo.}\n\\end{video}',
        block: true,
      },
    ],
  },
];

interface GuideGroup {
  title: string;
  items: { label: string; use: string; example: string }[];
}

export const GUIDE: GuideGroup[] = [
  {
    title: 'Estrutura e texto',
    items: [
      {
        label: 'Subtítulo principal',
        use: 'Título de seção, sozinho entre linhas em branco.',
        example: '\\section{Título da Seção}',
      },
      {
        label: 'Sub-seção',
        use: 'Título menor, dentro de uma seção.',
        example: '\\subsection{Nome do Tópico}',
      },
      {
        label: 'Negrito',
        use: 'Destaca um trecho.',
        example: '\\textbf{texto em destaque}',
      },
      {
        label: 'Itálico',
        use: 'Para títulos de obras e termos estrangeiros.',
        example: '\\textit{termo estrangeiro}',
      },
    ],
  },
  {
    title: 'Citações',
    items: [
      {
        label: 'Citação',
        use: 'Em destaque, sem assinatura.',
        example: '\\begin{quote}\n“Insira a citação aqui.”\n\\end{quote}',
      },
      {
        label: 'Citação com autoria',
        use: 'O nome entre colchetes assina a citação.',
        example:
          '\\begin{quote}[Nome da pessoa]\n“Insira a citação aqui.”\n\\end{quote}',
      },
    ],
  },
  {
    title: 'Links',
    items: [
      {
        label: 'Tag ou categoria',
        use: 'Leva a uma categoria, pelo endereço dela.',
        example: '\\tag{cinema}{Cinema}',
      },
      {
        label: 'Outra matéria',
        use: 'Leva a outra matéria já publicada, pelo endereço dela.',
        example: '\\artigo{endereco-da-materia}{Leia mais}',
      },
      {
        label: 'Link externo',
        use: 'Leva a outro site.',
        example: '\\href{https://site.com}{Clique aqui}',
      },
    ],
  },
  {
    title: 'Mídias',
    items: [
      {
        label: 'Imagem com legenda',
        use: 'Foto da Biblioteca de mídia, pelo nome do arquivo. A legenda é obrigatória.',
        example:
          '\\begin{figure}\n  \\image{arquivo.jpg}\n  \\caption{Legenda ou crédito.}\n\\end{figure}',
      },
      {
        label: 'Vídeo externo',
        use: 'Vídeo do YouTube ou do Vimeo. A legenda é opcional.',
        example:
          '\\begin{video}\n  \\url{https://www.youtube.com/watch?v=dQw4w9WgXcQ}\n  \\caption{Legenda do vídeo.}\n\\end{video}',
      },
    ],
  },
];

/** As quebras que faltam para o bloco ficar sozinho entre linhas em branco. */
function blankLines(value: string, from: number, to: number) {
  const before = value.slice(0, from);
  const after = value.slice(to);
  const missing = (text: string, atEdge: (breaks: string) => boolean) =>
    !text.trim() || atEdge('\n\n') ? '' : atEdge('\n') ? '\n' : '\n\n';
  return [
    missing(before, (breaks) => before.endsWith(breaks)),
    missing(after, (breaks) => after.startsWith(breaks)),
  ];
}

export function wrapSelection(
  value: string,
  from: number,
  to: number,
  { open, close, sample, block }: Tool,
): Edit {
  const content = value.slice(from, to) || sample;
  const [before, after] = block ? blankLines(value, from, to) : ['', ''];
  const start = from + before.length + open.length;
  return {
    from,
    to,
    text: before + open + content + close + after,
    select: [start, start + content.length],
  };
}

export function insertCommand(
  value: string,
  from: number,
  to: number,
  { text, block }: Command,
): Edit {
  const [before, after] = block ? blankLines(value, from, to) : ['', ''];
  const caret = from + before.length + text.indexOf('|');
  return {
    from,
    to,
    text: before + text.replace('|', '') + after,
    select: [caret, caret],
  };
}

/** O comando que aceita sugestão, com o que já foi digitado até o cursor. */
export interface OpenCommand {
  name: 'artigo' | 'quote' | 'image';
  typed: string;
  /** Onde começa o que foi digitado. */
  from: number;
}

const OPEN: Record<OpenCommand['name'], RegExp> = {
  artigo: /\\artigo\{([^{}]*)$/,
  image: /\\image\{([^{}]*)$/,
  quote: /\\begin\{quote\}\[([^\]]*)$/,
};

export function commandAt(value: string, caret: number): OpenCommand | null {
  // Só a linha do cursor: nenhum deles atravessa a quebra.
  const line = value.slice(value.lastIndexOf('\n', caret - 1) + 1, caret);
  for (const name of ['artigo', 'image', 'quote'] as const) {
    const typed = OPEN[name].exec(line)?.[1];
    if (typed !== undefined) return { name, typed, from: caret - typed.length };
  }
  return null;
}

/**
 * Troca o que está entre os delimitadores pela opção, inclusive o que sobrou
 * depois do cursor. O cursor sai do comando, e a lista fecha sozinha.
 */
export function chooseOption(
  value: string,
  caret: number,
  { name, from }: OpenCommand,
  option: string,
): Edit {
  const close = name === 'quote' ? ']' : '}';
  const rest = /^[^{}[\]\n]*/.exec(value.slice(caret))![0];
  const closed = value[caret + rest.length] === close;
  const to = closed ? caret + rest.length + 1 : caret;
  const end = from + option.length + 1;
  if (name !== 'artigo')
    return { from, to, text: option + close, select: [end, end] };

  // O texto do link fica selecionado, pronto para trocar.
  const label = closed ? /^\{([^{}\n]*)\}/.exec(value.slice(to))?.[1] : null;
  const sample = 'Leia mais';
  return {
    from,
    to,
    text: option + close + (label == null ? `{${sample}}` : ''),
    select: [end + 1, end + 1 + (label ?? sample).length],
  };
}
