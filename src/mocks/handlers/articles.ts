/**
 * Demo: `/api/v1/categories/`, `/api/v1/article-summary/` e
 * `/api/v1/articles/*`
 * (backend/apps/articles/{views,serializers}.py).
 *
 * Rascunho: quem cria publicações ou decide aprovações vê todos; quem só
 * gerencia as próprias vê os seus. Os demais recebem 404 pelo endereço.
 */
import {
  articleErrors,
  comparable,
  TITLE_REQUIRED,
  type ArticleChanges,
} from '@/mocks/demo/articleRules';
import { demoDb } from '@/mocks/demo/db';
import type { DemoArticle, DemoUser } from '@/mocks/demo/fixtures';
import {
  authenticate,
  bool,
  charField,
  detail,
  errorBag,
  fileUrl,
  json,
  matchesSearch,
  MSG,
  noContent,
  paginate,
  readBody,
  route,
  safeDecode,
  type Body,
  type ErrorBag,
} from '@/mocks/demo/http';
import { articleDetail, articleListItem } from '@/mocks/demo/serializers';
import type { PermissionCode } from '@/services/permissionService';
import { linkedImages } from '@/utils/articleBody';

const ORDERING_FIELDS = ['published_at', 'view_count', 'created_at'] as const;
type OrderField = (typeof ORDERING_FIELDS)[number];

/** Comparação do Postgres: NULL é o maior valor (DESC → nulos primeiro). */
function compare(a: DemoArticle, b: DemoArticle, field: OrderField) {
  const x = a[field];
  const y = b[field];
  if (x === y) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  return x < y ? -1 : 1;
}

/** Rascunhos no topo; em cada grupo, da mais nova para a mais antiga. */
function draftsThenNewest(a: DemoArticle, b: DemoArticle) {
  if (a.status !== b.status) return a.status === 'draft' ? -1 : 1;
  const [x, y] = [a, b].map((i) => i.published_at ?? i.created_at);
  return y.localeCompare(x) || a.id.localeCompare(b.id);
}

/** OrderingFilter: `ordering=-view_count,created_at`; campos fora da lista são ignorados. */
function sortArticles(items: DemoArticle[], ordering: string | null) {
  const keys = (ordering ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter((k) =>
      (ORDERING_FIELDS as readonly string[]).includes(k.replace(/^-/, '')),
    );
  if (!keys.length) return [...items].sort(draftsThenNewest);
  return [...items].sort((a, b) => {
    for (const key of keys) {
      const desc = key.startsWith('-');
      const c = compare(a, b, key.replace(/^-/, '') as OrderField);
      if (c) return desc ? -c : c;
    }
    return 0;
  });
}

/** `visible_to`: o que a pessoa enxerga, publicado ou não. */
const visibleTo = (viewer: DemoUser | null) => (a: DemoArticle) =>
  a.status === 'published' ||
  demoDb.can(viewer, 'articles.create') ||
  demoDb.can(viewer, 'articles.review') ||
  (a.author_id === viewer?.id && demoDb.can(viewer, 'articles.manage_own'));

const findArticle = (slug: string) => {
  const a = demoDb.state.articles.find((x) => x.slug === safeDecode(slug));
  return a && visibleTo(demoDb.currentUser())(a) ? a : null;
};

const notFound = () => detail(MSG.notFound('Article'), 404);

type OthersCode = 'articles.edit_others' | 'articles.delete_others';

/** `_only_marks`: para só ligar ou desligar o destaque basta `articles.review`. */
const onlyMarks = (body: Body) =>
  'is_featured' in body &&
  Object.keys(body).every((key) => key === 'is_featured' || key === 'version');

/**
 * `ArticleAccess`: escrever depende de a matéria ser da pessoa ou de outra.
 * Devolve a matéria e quem escreve, ou a recusa.
 */
function writable(
  slug: string,
  others: OthersCode,
  marks = false,
):
  | { article: DemoArticle; user: DemoUser; error?: undefined }
  | { error: Response } {
  const needs: PermissionCode[] = ['articles.manage_own', others];
  if (marks) needs.push('articles.review');
  const auth = authenticate({ needs });
  if (auth.error) return { error: auth.error };
  const article = findArticle(slug);
  if (!article) return { error: notFound() };
  const own = article.author_id === auth.user.id;
  return demoDb.can(auth.user, own ? 'articles.manage_own' : others) ||
    (marks && demoDb.can(auth.user, 'articles.review'))
    ? { article, user: auth.user }
    : { error: detail(MSG.forbidden, 403) };
}

/** `PrimaryKeyRelatedField(queryset=Category, allow_null=True)`. */
function categoryField(bag: ErrorBag, body: Body) {
  if (!('category_id' in body)) return undefined;
  const raw = body.category_id;
  if (raw === null || raw === '') return null;
  const id = Number(raw);
  const exists =
    Number.isInteger(id) && demoDb.state.categories.some((c) => c.id === id);
  if (!exists) {
    bag.add('category_id', MSG.invalidPk(String(raw)));
    return undefined;
  }
  return id;
}

/** `ChoiceField(choices=Status)`. */
function statusField(
  bag: ErrorBag,
  body: Body,
): DemoArticle['status'] | undefined {
  if (!('status' in body)) return undefined;
  const v = String(body.status);
  if (v === 'draft' || v === 'published') return v;
  bag.add('status', MSG.invalidChoice(v));
  return undefined;
}

const CHANGED =
  'Esta matéria mudou desde que você a abriu. Recarregue a página para ver a versão atual.';

/** As fotos que a matéria terá: as que ficam e, depois, as novas. */
function photosField(body: Body, before: DemoArticle | null) {
  const sent = [body.new_photos ?? []].flat();
  const removed = [body.removed_photos ?? []].flat();
  return [
    ...(before?.photos ?? []).filter((photo) => !removed.includes(photo.id)),
    ...sent
      .filter((file) => file instanceof File)
      .map((file) => ({
        id: crypto.randomUUID() as string,
        name: file.name.normalize('NFC').trim(),
        url: fileUrl(file) ?? '',
      })),
  ];
}

/**
 * ArticleWriteSerializer: o formato de cada campo; sem erro de formato, a versão
 * que a pessoa abriu e as regras de rascunho e de publicação sobre o estado
 * final. `before` é null ao criar. Devolve os campos enviados ou o erro no
 * formato do DRF.
 */
function validateWrite(
  body: Body,
  before: DemoArticle | null,
  writer: DemoUser,
) {
  const bag = errorBag();
  const optional = { required: false, allowBlank: true };
  const sent = {
    title: charField(bag, body, 'title', {
      required: !before,
      messages: { required: TITLE_REQUIRED, blank: TITLE_REQUIRED },
    }),
    excerpt: charField(bag, body, 'excerpt', optional),
    body: charField(bag, body, 'body', { ...optional, trim: false }),
    cover_caption: charField(bag, body, 'cover_caption', {
      ...optional,
      maxLength: 300,
    }),
    category_id: categoryField(bag, body),
    status: statusField(bag, body),
    is_featured:
      'is_featured' in body && demoDb.can(writer, 'articles.review')
        ? bool(body.is_featured)
        : undefined,
    cover_image:
      body.cover_image === '' ? null : (fileUrl(body.cover_image) ?? undefined),
    photos: photosField(body, before),
  };
  if (bag.has()) return { error: bag.response() } as const;
  if (before && 'version' in body && Number(body.version) !== before.version)
    return { error: detail(CHANGED, 409) } as const;
  // Só os campos enviados: o que faltar fica como está.
  const fields: ArticleChanges = Object.fromEntries(
    Object.entries(sent).filter(([, value]) => value !== undefined),
  );
  const errors = articleErrors(before, fields, demoDb.state.articles);
  return Object.keys(errors).length
    ? ({ error: json(errors, 400) } as const)
    : ({ fields } as const);
}

const TEXT = ['title', 'excerpt', 'body', 'cover_caption'] as const;
const VERSIONED = [...TEXT, 'category_id', 'cover_image', 'status'] as const;

/** `differs`: mudança de verdade. Vazio e nulo são o mesmo. */
function differs(
  a: DemoArticle,
  f: ArticleChanges,
  fields: readonly (typeof VERSIONED)[number][],
) {
  const plain = (value: string | number | null | undefined) =>
    (typeof value === 'string' ? comparable(value) : value) || null;
  return fields.some((k) => f[k] !== undefined && plain(f[k]) !== plain(a[k]));
}

/** `save_article`, antes de aplicar o PATCH: a versão sobe quando a matéria
 *  muda (o destaque não conta), e o que sai do ar perde o destaque. */
function stampVersion(a: DemoArticle, f: ArticleChanges) {
  const photos = f.photos ?? a.photos;
  if (
    differs(a, f, VERSIONED) ||
    photos.length !== a.photos.length ||
    photos.some((photo) => !a.photos.includes(photo))
  )
    a.version += 1;
  if (a.status === 'published' && f.status === 'draft') f.is_featured = false;
}

/**
 * `publication_fields`, antes de aplicar o PATCH: a data original não muda, e o
 * endereço só é refeito na primeira publicação.
 */
function stampPublication(a: DemoArticle, f: ArticleChanges) {
  if ((f.status ?? a.status) !== 'published') return;
  const now = demoDb.nowIso();
  const used = linkedImages(f.body ?? a.body);
  if (!a.published_at) {
    a.published_at = now;
    if (a.status !== 'published')
      a.slug = demoDb.uniqueSlug(f.title ?? a.title, a.id);
  } else if (a.status !== 'published') a.republished_at = now;
  else if (
    f.cover_image ||
    f.photos?.some((p) => used.has(p.name) && !a.photos.includes(p)) ||
    differs(a, f, TEXT)
  )
    a.edited_at = now;
}

/** Só um destaque entre as que estão no ar (Article.save do backend). */
function enforceSingleFeatured(a: DemoArticle) {
  if (!a.is_featured || a.status !== 'published') return;
  demoDb.state.articles.forEach((o) => {
    if (o.id !== a.id && o.status === 'published') o.is_featured = false;
  });
}

/** Resposta de create/update: os campos do ArticleWriteSerializer. */
const writeOut = (a: DemoArticle) => ({
  id: a.id,
  slug: a.slug,
  title: a.title,
  excerpt: a.excerpt,
  body: a.body,
  cover_image: a.cover_image,
  cover_caption: a.cover_caption,
  photos: a.photos,
  category_id: a.category_id,
  status: a.status,
  is_featured: a.is_featured,
  version: a.version,
});

/** Throttle de view por slug (o backend usa LocMem de 5 min por IP). */
const VIEW_WINDOW_MS = 5 * 60_000;
const lastView = new Map<string, number>();

export const articleHandlers = [
  route('get', '/categories/', ({ request }) => {
    const items = [...demoDb.state.categories].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR'),
    );
    const page = paginate(request, items);
    return page.error ?? json(page.body);
  }),

  route('get', '/articles/', ({ request }) => {
    const p = new URL(request.url).searchParams;
    const filled = (k: string) => {
      const v = p.get(k);
      return v === null || v === '' ? null : v;
    };
    const category = filled('category__slug');
    const status = filled('status');
    const featured = filled('is_featured');
    const users = demoDb.state.users;
    const items = demoDb.state.articles
      .filter(visibleTo(demoDb.currentUser()))
      .filter(
        (a) =>
          !category ||
          demoDb.state.categories.find((c) => c.id === a.category_id)?.slug ===
            category,
      )
      .filter((a) => !status || a.status === status)
      .filter((a) => featured === null || a.is_featured === bool(featured))
      .filter((a) => {
        const author = users.find((u) => u.id === a.author_id);
        return matchesSearch(request, [
          a.title,
          a.excerpt,
          a.body,
          author?.first_name,
          author?.last_name,
        ]);
      });
    const page = paginate(request, sortArticles(items, p.get('ordering')));
    if (page.error) return page.error;
    return json({
      ...page.body,
      results: page.body.results.map((a) => articleListItem(demoDb, a)),
    });
  }),

  route('get', '/article-summary/', () => {
    const auth = authenticate({
      needs: [
        'articles.create',
        'articles.manage_own',
        'articles.edit_others',
        'articles.delete_others',
        'articles.review',
      ],
    });
    if (auth.error) return auth.error;
    const seen = demoDb.state.articles.filter(visibleTo(auth.user));
    const drafts = seen.filter((a) => a.status === 'draft').length;
    return json({
      total: seen.length,
      draft: drafts,
      published: seen.length - drafts,
      // As propostas e os pedidos entram na demo com as telas (13b).
      ...(demoDb.can(auth.user, 'articles.review') && { awaiting: 0 }),
    });
  }),

  route('post', '/articles/', async ({ request }) => {
    const auth = authenticate({ needs: 'articles.create' });
    if (auth.error) return auth.error;
    const result = validateWrite(await readBody(request), null, auth.user);
    if (result.error) return result.error;
    const f = result.fields;
    const now = demoDb.nowIso();
    const status = f.status ?? 'draft';
    const article: DemoArticle = {
      id: crypto.randomUUID(),
      slug: demoDb.uniqueSlug(f.title!),
      title: f.title!,
      excerpt: f.excerpt ?? '',
      body: f.body ?? '',
      cover_image: f.cover_image ?? null,
      cover_caption: f.cover_caption ?? '',
      author_id: auth.user.id,
      category_id: f.category_id ?? null,
      status,
      is_featured: f.is_featured ?? false,
      view_count: 0,
      published_at: status === 'published' ? now : null,
      created_at: now,
      updated_at: now,
      republished_at: null,
      edited_at: null,
      version: 1,
      photos: f.photos ?? [],
    };
    demoDb.state.articles.push(article);
    enforceSingleFeatured(article);
    return json(writeOut(article), 201);
  }),

  route<{ slug: string }>('get', '/articles/:slug/', ({ params }) => {
    const a = findArticle(params.slug);
    return a ? json(articleDetail(demoDb, a)) : notFound();
  }),

  route<{ slug: string }>(
    'patch',
    '/articles/:slug/',
    async ({ params, request }) => {
      const body = await readBody(request);
      const found = writable(
        params.slug,
        'articles.edit_others',
        onlyMarks(body),
      );
      if (found.error) return found.error;
      const a = found.article;
      const result = validateWrite(body, a, found.user);
      if (result.error) return result.error;
      const f = result.fields;
      stampVersion(a, f);
      stampPublication(a, f);
      Object.assign(a, f);
      a.updated_at = demoDb.nowIso();
      enforceSingleFeatured(a);
      return json(writeOut(a));
    },
  ),

  route<{ slug: string }>('delete', '/articles/:slug/', ({ params }) => {
    const found = writable(params.slug, 'articles.delete_others');
    if (found.error) return found.error;
    const a = found.article;
    const state = demoDb.state;
    state.articles = state.articles.filter((x) => x.id !== a.id);
    state.comments = state.comments.filter((c) => c.article_id !== a.id);
    return noContent();
  }),

  route<{ slug: string }>('post', '/articles/:slug/view/', ({ params }) => {
    const a = findArticle(params.slug);
    const now = demoDb.now();
    if (a && a.status === 'published') {
      const last = lastView.get(a.slug);
      if (last === undefined || now - last >= VIEW_WINDOW_MS) {
        a.view_count += 1;
        lastView.set(a.slug, now);
      }
    }
    return noContent();
  }),
];
