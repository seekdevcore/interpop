import { inlineText, parseArticleBody, type Block } from './articleBody';

const WORDS_PER_MINUTE = 200;

function blockText(block: Block): string {
  switch (block.type) {
    case 'error':
      return '';
    case 'quote':
      return [...block.paragraphs, block.cite].map(inlineText).join('\n');
    case 'video':
    case 'photo':
      return inlineText(block.caption);
    default:
      return inlineText(block.children);
  }
}

/** Minutos de leitura do corpo da matéria, no mínimo um. */
export function readingTime(body: string): number {
  const text = parseArticleBody(body).blocks.map(blockText).join('\n');
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}
