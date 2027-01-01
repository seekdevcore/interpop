/**
 * Sintaxe do corpo da matéria (ADR-061): lê o texto e devolve os blocos para
 * desenhar e os erros para corrigir.
 *
 * O servidor tem o mesmo parser em `backend/apps/articles/body_syntax.py`, só
 * com os erros. Os dois passam pelos mesmos casos
 * (`__tests__/articleBodyCases.json`): mudou um lado, muda o outro.
 *
 * O texto é percorrido uma vez só, sem voltar atrás, e a recursão tem limite:
 * um corpo malicioso custa tempo proporcional ao tamanho e não estoura a pilha.
 */

export type LinkName = 'tag' | 'artigo' | 'href';

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'error'; text: string }
  | { type: 'bold' | 'italic'; children: Inline[] }
  | { type: 'link'; name: LinkName; target: string; children: Inline[] };

export interface Video {
  provider: 'YouTube' | 'Vimeo';
  id: string;
  /** Código extra dos vídeos não listados do Vimeo. */
  hash?: string;
}

export type Block =
  | { type: 'section' | 'subsection' | 'paragraph'; children: Inline[] }
  | { type: 'quote'; paragraphs: Inline[][]; cite: Inline[] }
  | { type: 'video'; video: Video; caption: Inline[] }
  /** `name`: nome da foto na biblioteca da matéria. */
  | { type: 'photo'; name: string; caption: Inline[] }
  | { type: 'error'; text: string };

export interface BodyError {
  /** Posição no texto com as quebras de linha normalizadas. */
  start: number;
  line: number;
  message: string;
}

const MAX_DEPTH = 5;

// Espaços por extenso: `\s` e `trim()` não são iguais no JavaScript e no Python.
const SPACES = ' \t\n\u00a0';
const BLANK_LINE = /\n[ \t\u00a0]*\n/g;
const COMMAND = /\\([a-zA-Z]+)/g;
const MARKER = /\\(begin|end)\{([^{}\n]*)\}/g;

// eslint-disable-next-line no-control-regex -- é o que barra espaço e controle no endereço
const HREF = /^https?:\/\/[^\x00-\x20\x7f-\xa0]+$/i;
const SLUG = /^[\p{L}\p{N}_-]+$/u;
const YOUTUBE =
  /^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?=[?&#/]|$)/i;
const VIMEO = [
  /^https:\/\/(?:www\.)?vimeo\.com\/(?:channels\/[A-Za-z0-9_-]+\/)?([0-9]{1,20})(?:\/([0-9a-f]{1,40}))?\/?(?=[?#]|$)/i,
  /^https:\/\/player\.vimeo\.com\/video\/([0-9]{1,20})(?:\?h=([0-9a-f]{1,40}))?(?=[?&#]|$)/i,
];

// Map, e não objeto: `\constructor` existe em todo objeto do JavaScript.
const ARGUMENTS = new Map([
  ['textbf', 1],
  ['textit', 1],
  ['tag', 2],
  ['artigo', 2],
  ['href', 2],
]);
/** Blocos de mídia: o comando que aponta a mídia, além da legenda. */
const MEDIA = new Map([
  ['video', 'url'],
  ['figure', 'image'],
]);
/** Comandos que só existem dentro de um bloco de mídia. */
const PLACE = new Map([
  ['url', '\\begin{video}'],
  ['image', '\\begin{figure}'],
  ['caption', '\\begin{figure} ou \\begin{video}'],
]);
const isLink = (name: string): name is LinkName =>
  name === 'tag' || name === 'artigo' || name === 'href';

const FILE =
  '\\file não é aceito; use \\url{…} com um link do YouTube ou do Vimeo';
const NO_CAPTION = 'falta o \\caption{…} com a descrição e o crédito da foto';
const VIDEO_URL =
  'o \\url{…} precisa ser o link https de um vídeo do YouTube ou do Vimeo';
const HREF_URL =
  '\\href precisa de um endereço sem espaços que comece com https:// ou http://';
const TAG_SLUG =
  '\\tag aceita só letras minúsculas, números e hífen no primeiro campo';
const missingText = (name: string) =>
  `falta o texto entre chaves em \\${name}${'{…}'.repeat(ARGUMENTS.get(name) ?? 1)}`;
const missingBrace = (name: string) => `falta fechar a chave de \\${name}{`;

/** O código do vídeo, ou null se o endereço não for de um vídeo aceito. */
function readVideo(url: string): Video | null {
  if (!HREF.test(url)) return null;
  const youtube = YOUTUBE.exec(url);
  if (youtube) return { provider: 'YouTube', id: youtube[1] };
  for (const pattern of VIMEO) {
    const vimeo = pattern.exec(url);
    if (vimeo)
      return {
        provider: 'Vimeo',
        id: vimeo[1],
        ...(vimeo[2] && { hash: vimeo[2] }),
      };
  }
  return null;
}

/** O player sai do código do vídeo, nunca do endereço digitado. */
export function videoPlayerUrl({ provider, id, hash }: Video): string {
  return provider === 'YouTube'
    ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`
    : `https://player.vimeo.com/video/${id}?${hash ? `h=${hash}&` : ''}autoplay=1&dnt=1`;
}

interface Match {
  start: number;
  end: number;
  /** Nome do comando, ou `begin`/`end` nos marcadores. */
  name: string;
  /** Nome do bloco, só nos marcadores. */
  block: string;
}

/** Primeiro trecho a partir de uma posição. Só anda para a frente. */
function cursor(src: string, pattern: RegExp, only?: string) {
  const matches: Match[] = [];
  for (const m of src.matchAll(pattern)) {
    if (only && m[1] !== only) continue;
    matches.push({
      start: m.index,
      end: m.index + m[0].length,
      name: m[1],
      block: m[2],
    });
  }
  let index = 0;
  return (position: number): Match | undefined => {
    while (index < matches.length && matches[index].start < position) index++;
    return matches[index];
  };
}

/** O que um comando virou e onde o texto continua. Sem `node`, tem erro. */
interface Read {
  node?: Inline;
  next: number;
}

/**
 * `articles`: endereços que existem. `photos`: nomes da biblioteca da matéria.
 * Sem a lista, `\artigo` e `\image` só conferem o formato.
 */
export function parseArticleBody(
  body: string,
  articles?: Iterable<string>,
  photos?: Iterable<string>,
): { blocks: Block[]; errors: BodyError[] } {
  const src = body.replace(/\r\n?/g, '\n');
  const known = articles && new Set(articles);
  const library = photos && new Set(photos);
  const found: { start: number; message: string }[] = [];

  const commandFrom = cursor(src, COMMAND);
  const markerFrom = cursor(src, MARKER);
  const beginFrom = cursor(src, MARKER, 'begin');
  const blankFrom = cursor(src, BLANK_LINE);

  const closing = new Map<number, number>();
  const opened: number[] = [];
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '{') opened.push(i);
    else if (src[i] === '}') {
      const open = opened.pop();
      if (open !== undefined) closing.set(open, i);
    }
  }

  // ── Apoio ──────────────────────────────────────────────────────────────────
  const fail = (start: number, message: string) =>
    void found.push({ start, message });
  const skip = (start: number) => {
    while (start < src.length && SPACES.includes(src[start])) start++;
    return start;
  };
  const trim = (start: number, end: number) => {
    while (end > start && SPACES.includes(src[end - 1])) end--;
    return end;
  };
  const lineEnd = (start: number, end: number) => {
    while (start < end && src[start] !== '\n') start++;
    return start;
  };
  /** Fim do `{…}` que começa em `start`: null sem chave, -1 sem fechar. */
  const group = (start: number, end: number): number | null => {
    if (start >= end || src[start] !== '{') return null;
    const close = closing.get(start) ?? end;
    return close < end ? close : -1;
  };
  const afterGroups = (start: number, end: number) => {
    let close = group(start, end);
    while (close !== null && close !== -1) {
      start = close + 1;
      close = group(start, end);
    }
    return start;
  };
  /** Linha em branco ou próximo bloco, o que vier antes. */
  const paragraphEnd = (start: number, end: number) =>
    Math.min(
      end,
      blankFrom(start)?.start ?? end,
      beginFrom(start)?.start ?? end,
    );

  // ── Texto corrido ──────────────────────────────────────────────────────────
  function inline(
    start: number,
    end: number,
    depth = 0,
    inLink = false,
  ): Inline[] {
    const nodes: Inline[] = [];
    for (;;) {
      const command = commandFrom(start);
      const stop = command && command.start < end ? command.start : end;
      if (stop > start)
        nodes.push({ type: 'text', text: src.slice(start, stop) });
      if (!command || stop === end) return nodes;
      const { node, next } = readCommand(command, end, depth, inLink);
      // O comando com erro aparece como foi digitado, e o texto segue.
      nodes.push(
        node ?? { type: 'error', text: src.slice(command.start, next) },
      );
      start = next;
    }
  }

  function readCommand(
    command: Match,
    end: number,
    depth: number,
    inLink: boolean,
  ): Read {
    const { start, end: position, name } = command;
    if (ARGUMENTS.has(name)) return readStyled(command, end, depth, inLink);
    if (
      name === 'begin' ||
      name === 'end' ||
      name === 'section' ||
      name === 'subsection'
    ) {
      const close = group(position, end);
      if (close === null) {
        fail(start, missingText(name));
        return { next: position };
      }
      if (close === -1) {
        fail(start, missingBrace(name));
        return { next: end };
      }
      if (name === 'begin')
        fail(start, 'o bloco \\begin{…} não existe; veja o guia de sintaxe');
      else if (name === 'end')
        fail(start, 'há um \\end sem o \\begin correspondente');
      else {
        fail(
          start,
          `\\${name} precisa ficar sozinho, fora de outro bloco, com uma linha em branco antes e depois`,
        );
      }
      return { next: close + 1 };
    }
    const place = PLACE.get(name);
    if (name === 'file') fail(start, FILE);
    else if (place) fail(start, `\\${name} só funciona dentro de ${place}`);
    else fail(start, `o comando \\${name} não existe; veja o guia de sintaxe`);
    return { next: afterGroups(position, end) };
  }

  function readStyled(
    command: Match,
    end: number,
    depth: number,
    inLink: boolean,
  ): Read {
    const { start, name } = command;
    const groups: { from: number; to: number }[] = [];
    let next = command.end;
    for (let i = 0; i < ARGUMENTS.get(name)!; i++) {
      const close = group(next, end);
      if (close === null) {
        fail(start, missingText(name));
        return { next };
      }
      if (close === -1) {
        fail(start, missingBrace(name));
        return { next: end };
      }
      groups.push({ from: next + 1, to: close });
      next = close + 1;
    }

    const text = groups[groups.length - 1];
    if (groups.some(({ from, to }) => skip(from) >= to))
      fail(start, missingText(name));
    else if (isLink(name) && inLink)
      fail(start, 'um link não pode ficar dentro de outro');
    else if (depth >= MAX_DEPTH) {
      fail(
        start,
        `há comandos demais um dentro do outro; o limite é ${MAX_DEPTH}`,
      );
    } else if (!isLink(name)) {
      const type = name === 'textbf' ? 'bold' : 'italic';
      return {
        node: { type, children: inline(text.from, text.to, depth + 1, inLink) },
        next,
      };
    } else {
      const from = skip(groups[0].from);
      const target = src.slice(from, trim(from, groups[0].to));
      const problem = linkProblem(name, target);
      if (problem) fail(start, problem);
      // Mesmo com o endereço errado, os erros de dentro do texto contam.
      const children = inline(text.from, text.to, depth + 1, true);
      if (!problem)
        return { node: { type: 'link', name, target, children }, next };
    }
    return { next };
  }

  function linkProblem(name: LinkName, target: string): string | null {
    if (name === 'href') return HREF.test(target) ? null : HREF_URL;
    if (name === 'tag') {
      return SLUG.test(target) && target === target.toLowerCase()
        ? null
        : TAG_SLUG;
    }
    return (known ? known.has(target) : SLUG.test(target))
      ? null
      : `não existe matéria com o endereço “${target}”`;
  }

  // ── Blocos ─────────────────────────────────────────────────────────────────
  function paragraph(start: number, end: number): Block {
    const command = commandFrom(start);
    const name = command?.start === start ? command.name : '';
    if (command && (name === 'section' || name === 'subsection')) {
      const close = group(command.end, end);
      if (close === end - 1) {
        if (skip(command.end + 1) < close) {
          return { type: name, children: inline(command.end + 1, close) };
        }
        fail(start, missingText(name));
        return { type: 'error', text: src.slice(start, end) };
      }
    }
    return { type: 'paragraph', children: inline(start, end) };
  }

  function quote(begin: number, start: number, end: number): Block | null {
    let cite: Inline[] = [];
    if (src[start] === '[') {
      const limit = lineEnd(start, end);
      let close = start;
      while (close < limit && src[close] !== ']') close++;
      if (close === limit) {
        fail(begin, 'falta fechar o colchete da autoria em \\begin{quote}[');
        return null;
      }
      cite = inline(start + 1, close);
      start = close + 1;
    }
    let position = skip(start);
    if (position >= end) {
      fail(begin, 'falta o texto dentro de \\begin{quote}');
      return null;
    }
    const paragraphs: Inline[][] = [];
    while (position < end) {
      const stop = paragraphEnd(position, end);
      paragraphs.push(inline(position, trim(position, stop)));
      position = skip(stop);
    }
    return { type: 'quote', paragraphs, cite };
  }

  function media(
    kind: string,
    begin: number,
    start: number,
    end: number,
  ): Block | null {
    const isVideo = kind === 'video';
    const source = MEDIA.get(kind)!;
    const accepted = [source, 'caption', ...(isVideo ? ['file'] : [])];
    const seen = new Set<string>();
    let video: Video | null = null;
    let photo: string | null = null;
    let caption: Inline[] = [];
    let hasCaption = false;
    let position = skip(start);
    while (position < end) {
      const command = commandFrom(position);
      const name = command?.start === position ? command.name : '';
      if (!command || !accepted.includes(name) || seen.has(name)) {
        // Um aviso basta: o resto do bloco costuma ser a mesma confusão.
        if (!seen.has('stray'))
          fail(
            position,
            `dentro de \\begin{${kind}} só cabem um \\${source}{…} e um \\caption{…}`,
          );
        seen.add('stray');
        position = Math.min(commandFrom(position + 1)?.start ?? end, end);
        continue;
      }
      seen.add(name);
      const close = group(command.end, end);
      if (name === 'file') fail(position, FILE);
      else if (close === null) {
        fail(position, missingText(name));
        hasCaption ||= name === 'caption';
      } else if (close === -1) {
        fail(position, missingBrace(name));
        return null;
      } else if (name === 'caption') {
        hasCaption = skip(command.end + 1) < close;
        if (hasCaption) caption = inline(command.end + 1, close);
      } else {
        const from = skip(command.end + 1);
        const target = src.slice(from, trim(from, close));
        if (isVideo) {
          video = readVideo(target);
          if (!video) fail(position, VIDEO_URL);
        } else if (!target) {
          fail(position, 'falta o nome do arquivo em \\image{…}');
        } else if (library && !library.has(target)) {
          fail(
            position,
            `a imagem “${target}” não está na biblioteca de mídia`,
          );
        } else photo = target;
      }
      position = skip(
        close === null || close === -1 ? lineEnd(position, end) : close + 1,
      );
    }
    const other = seen.has('file') || seen.has('stray');
    if (other) return null;
    if (!seen.has(source)) {
      fail(
        begin,
        isVideo
          ? 'falta o \\url{…} do vídeo'
          : 'falta o \\image{…} com o nome do arquivo',
      );
      return null;
    }
    if (video) return { type: 'video', video, caption };
    if (!isVideo && !hasCaption) {
      fail(begin, NO_CAPTION);
      return null;
    }
    return photo ? { type: 'photo', name: photo, caption } : null;
  }

  function environment(marker: Match): { block: Block; next: number } {
    const { start, end, block: name } = marker;
    const following = markerFrom(start + 1);
    const closed =
      following?.name === 'end' && following.block === name ? following : null;
    let block: Block | null = null;
    if (name !== 'quote' && !MEDIA.has(name)) {
      fail(
        start,
        `o bloco \\begin{${name}} não existe; veja o guia de sintaxe`,
      );
    } else if (!closed) fail(start, `falta fechar com \\end{${name}}`);
    else if (name === 'quote') block = quote(start, end, closed.start);
    else block = media(name, start, end, closed.start);
    const next = closed ? closed.end : paragraphEnd(start + 1, src.length);
    return {
      block: block ?? {
        type: 'error',
        text: src.slice(start, trim(start, next)),
      },
      next,
    };
  }

  const blocks: Block[] = [];
  for (
    let position = skip(0);
    position < src.length;
    position = skip(position)
  ) {
    const marker = markerFrom(position);
    if (marker?.start === position && marker.name === 'begin') {
      const { block, next } = environment(marker);
      blocks.push(block);
      position = next;
    } else {
      const stop = paragraphEnd(position, src.length);
      blocks.push(paragraph(position, trim(position, stop)));
      position = stop;
    }
  }

  let line = 1;
  let counted = 0;
  const errors = found
    .sort((a, b) => a.start - b.start)
    .map(({ start, message }) => {
      for (; counted < start; counted++) if (src[counted] === '\n') line++;
      return { start, line, message };
    });
  return { blocks, errors };
}

/** Os erros como o servidor os escreve: "Linha 12: falta fechar…". */
export function bodyErrors(
  body: string,
  articles?: Iterable<string>,
  photos?: Iterable<string>,
): string[] {
  return parseArticleBody(body, articles, photos).errors.map(
    ({ line, message }) => `Linha ${line}: ${message}`,
  );
}

/** Nomes de foto citados em `\image`. */
export function linkedImages(body: string): Set<string> {
  const names = body.replace(/\r\n?/g, '\n').matchAll(/\\image\{([^{}]*)\}/g);
  return new Set(
    Array.from(names, ([, name]) =>
      name.replace(/^[ \t\n\u00a0]+|[ \t\n\u00a0]+$/g, ''),
    ),
  );
}

/** O texto que o leitor vê, sem os comandos e sem os trechos com erro. */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text') return node.text;
      return node.type === 'error' ? '' : inlineText(node.children);
    })
    .join('');
}
