/** Os campos do editor e o que falta em cada um para a matéria ir ao ar. */
export interface ArticleForm {
  title: string;
  excerpt: string;
  body: string;
  /** Id da categoria, como o `<select>` o guarda. */
  category_id: string;
  cover_caption: string;
  is_featured: boolean;
}

export const EMPTY: ArticleForm = {
  title: '',
  excerpt: '',
  body: '',
  category_id: '',
  cover_caption: '',
  is_featured: false,
};

/** Os campos com erro próprio, na ordem da tela: o foco vai ao primeiro. */
export const FIELDS = [
  'title',
  'excerpt',
  'body',
  'category_id',
  'cover_image',
  'cover_caption',
] as const;

export type FieldName = (typeof FIELDS)[number];
export type FieldErrors = Partial<Record<FieldName, string>>;

export const fieldId = (name: FieldName) => `post-${name}`;

/** As mesmas frases do servidor (`apps/articles/validation.py`). */
const REQUIRED: Record<FieldName, string> = {
  title: 'O título é obrigatório.',
  excerpt: 'O resumo é obrigatório.',
  body: 'O corpo é obrigatório.',
  category_id: 'A categoria é obrigatória.',
  cover_image: 'A imagem de capa é obrigatória.',
  cover_caption: 'A legenda da capa é obrigatória (ex.: "Foto: Agência").',
};

/** O rascunho só precisa do título; para ir ao ar, tudo. */
export function missingFields(
  form: ArticleForm,
  hasCover: boolean,
  needed: readonly FieldName[] = FIELDS,
): FieldErrors {
  return Object.fromEntries(
    needed
      .filter((name) =>
        name === 'cover_image' ? !hasCover : !form[name].trim(),
      )
      .map((name) => [name, REQUIRED[name]]),
  );
}

export const sameForm = (a: ArticleForm, b: ArticleForm) =>
  (Object.keys(EMPTY) as (keyof ArticleForm)[]).every(
    (key) => a[key] === b[key],
  );

/** A cópia por cima da matéria. Campo estranho ou de outro tipo fica de fora. */
export const withCopy = (
  base: ArticleForm,
  copy: Partial<ArticleForm>,
): ArticleForm =>
  Object.fromEntries(
    Object.entries(base).map(([key, value]) => {
      const kept = copy[key as keyof ArticleForm];
      return [key, typeof kept === typeof value ? kept : value];
    }),
  ) as unknown as ArticleForm;
