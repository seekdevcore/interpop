/**
 * Demo: o que a matéria precisa ter para ser salva e para ir ao ar.
 * Espelho de backend/apps/articles/validation.py (ADR-061, ADR-062). O nome, o
 * formato e o número de fotos ficam de fora: o editor já os confere.
 */
import type { DemoArticle } from '@/mocks/demo/fixtures';
import { bodyErrors, linkedImages } from '@/utils/articleBody';

export type ArticleChanges = Partial<
  Pick<
    DemoArticle,
    | 'title'
    | 'excerpt'
    | 'body'
    | 'cover_image'
    | 'cover_caption'
    | 'category_id'
    | 'status'
    | 'is_featured'
    | 'photos'
  >
>;

export const TITLE_REQUIRED = 'O título é obrigatório.';

const MAX_LENGTH = {
  title: [120, 'O título aceita até 120 caracteres.'],
  excerpt: [240, 'O resumo aceita até 240 caracteres.'],
} as const;

const REQUIRED_TO_PUBLISH = {
  title: TITLE_REQUIRED,
  excerpt: 'O resumo é obrigatório.',
  body: 'O corpo é obrigatório.',
  category_id: 'A categoria é obrigatória.',
  cover_image: 'A imagem de capa é obrigatória.',
  cover_caption: 'A legenda da capa é obrigatória (ex.: "Foto: Agência").',
} as const;

const MAX_BODY_ERRORS = 50;

/** O multipart troca `\n` por `\r\n`; isso não conta como mudança. */
export const comparable = (text: string) =>
  text.replaceAll('\r\n', '\n').trim();

/** Erros por campo; vazio quando a matéria pode ser salva. */
export function articleErrors(
  before: DemoArticle | null,
  changes: ArticleChanges,
  articles: DemoArticle[],
): Record<string, string[]> {
  const final = { ...before, ...changes };
  const publishing = final.status === 'published';
  const errors: Record<string, string[]> = {};

  for (const field of ['title', 'excerpt'] as const) {
    const [limit, message] = MAX_LENGTH[field];
    const size = [...comparable(final[field] ?? '')].length;
    if ((publishing || field in changes) && size > limit)
      errors[field] = [message];
  }
  if (!publishing) return errors;

  for (const [field, message] of Object.entries(REQUIRED_TO_PUBLISH)) {
    const value = final[field as keyof typeof REQUIRED_TO_PUBLISH];
    if (!(typeof value === 'string' ? value.trim() : value))
      errors[field] = [message];
  }

  const body = final.body ?? '';
  const photos = (final.photos ?? []).map((photo) => photo.name);
  // Numa matéria no ar, só se o corpo mudou ou se saiu uma foto que ele usa.
  const used = linkedImages(body);
  const unchanged =
    before?.status === 'published' &&
    comparable(body) === comparable(before.body) &&
    !before.photos.some(({ name }) => used.has(name) && !photos.includes(name));
  if (!errors.body && !unchanged) {
    const syntax = syntaxErrors(body, articles, photos);
    if (syntax.length) errors.body = syntax;
  }
  return errors;
}

function syntaxErrors(body: string, articles: DemoArticle[], photos: string[]) {
  const onAir = articles.filter((a) => a.status === 'published');
  const errors = bodyErrors(body, new Set(onAir.map((a) => a.slug)), photos);
  const extra = errors.length - MAX_BODY_ERRORS;
  if (extra <= 0) return errors;
  return [
    ...errors.slice(0, MAX_BODY_ERRORS),
    extra === 1
      ? 'Há mais 1 erro no corpo.'
      : `Há mais ${extra} erros no corpo.`,
  ];
}
