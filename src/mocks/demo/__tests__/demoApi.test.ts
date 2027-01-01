// @vitest-environment node
/**
 * Integração do mock da API do site demo (Render, para o design).
 *
 * Usa os services REAIS (axios de src/services/api.ts) contra os handlers do
 * MSW via msw/node: se o mock divergir do contrato que as telas consomem,
 * quebra aqui e não na frente do designer. Ambiente `node` porque o
 * adaptador http do axios + FormData nativo do Node é o par que o MSW
 * intercepta sem perder o multipart (o FormData do jsdom não atravessa o
 * interceptor de XHR).
 *
 * Contrato espelhado: views/serializers de backend/apps (levantamento de
 * 2026-11-05), com as mensagens pt-BR literais do DRF/Django.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setupServer } from 'msw/node';
import type { AxiosError } from 'axios';
import { demoHandlers } from '@/mocks/handlers';
import { articleErrors } from '@/mocks/demo/articleRules';
import { demoDb, DEMO_ACCOUNTS } from '@/mocks/demo/db';
import articleService from '@/services/articleService';
import {
  authService,
  isGoogleLinkRequired,
  isMfaChallenge,
  type ApiUser,
  type MfaChallenge,
} from '@/services/authService';
import { mfaService } from '@/services/mfaService';
import commentService from '@/services/commentService';
import moderationService from '@/services/moderationService';
import newsletterService from '@/services/newsletterService';
import metricsService from '@/services/metricsService';
import { fetchSearch } from '@/pages/Buscar/services/searchService';

// api.ts dispara `window.dispatchEvent('auth:logout')` quando o refresh
// falha; no ambiente node não há window.
vi.stubGlobal('window', new EventTarget());

const server = setupServer(...demoHandlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => demoDb.reset());

const ADMIN = DEMO_ACCOUNTS.find((a) => a.role === 'admin')!.email;
const DEV = DEMO_ACCOUNTS.find((a) => a.role === 'dev')!.email;
const EDITOR = DEMO_ACCOUNTS.find((a) => a.role === 'editor')!.email;
const READER = DEMO_ACCOUNTS.find((a) => a.role === 'user')!.email;

/**
 * Entra na conta, completando o 2FA quando o login pede (ADR-049): a equipe
 * (dev, admin, editor) tem 2FA obrigatória, e no demo qualquer código de 6
 * dígitos vale, menos 000000.
 */
async function loginAs(email: string): Promise<ApiUser> {
  const { data } = await authService.login({ email, password: 'qualquer' });
  if (!isMfaChallenge(data)) return data;
  if ('mfa_required' in data) {
    return (await mfaService.verifyLogin(data.mfa_token, '123456')).data;
  }
  await mfaService.setup({ mfa_token: data.mfa_token });
  const { data: done } = await mfaService.confirm('123456', data.mfa_token);
  return done.user!;
}

/** Login que deve parar no desafio do 2FA. */
async function challengeFor(email: string): Promise<MfaChallenge> {
  const { data } = await authService.login({ email, password: 'qualquer' });
  if (!isMfaChallenge(data)) throw new Error('esperava desafio de 2FA');
  return data;
}

/** Executa e devolve a resposta de erro (falha o teste se não houver erro). */
async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (err) {
    const res = (err as AxiosError).response;
    if (!res) throw err;
    return { status: res.status, data: res.data as Record<string, unknown> };
  }
  throw new Error('esperava erro HTTP, request deu certo');
}

describe('auth', () => {
  it('me sem sessão → 401 com detail do DRF', async () => {
    const res = await failure(authService.me());
    expect(res.status).toBe(401);
    expect(res.data.detail).toBe(
      'As credenciais de autenticação não foram fornecidas.',
    );
  });

  it('login com conta demo e qualquer senha → usuário público', async () => {
    const user = await loginAs(EDITOR);
    expect(user).toMatchObject({ role: 'editor', is_banned: false });
    expect(user.full_name).toBe(`${user.first_name} ${user.last_name}`);
    expect(user.avatar_initial).toBe(user.first_name[0].toUpperCase());
    const { data: me } = await authService.me();
    expect(me.id).toBe(user.id);
  });

  it('login com e-mail desconhecido → non_field_errors', async () => {
    const res = await failure(
      authService.login({ email: 'ninguem@example.com', password: 'x' }),
    );
    expect(res.status).toBe(400);
    expect(res.data.non_field_errors).toEqual(['E-mail ou senha inválidos.']);
  });

  it('login de conta banida → "Conta suspensa."', async () => {
    const banned = demoDb.state.users.find((u) => u.is_banned)!;
    const res = await failure(
      authService.login({ email: banned.email, password: 'x' }),
    );
    expect(res.data.non_field_errors).toEqual(['Conta suspensa.']);
  });

  it('logout encerra a sessão', async () => {
    await loginAs(READER);
    const { data } = await authService.logout();
    expect(data).toEqual({ detail: 'Logout realizado.' });
    expect((await failure(authService.me())).status).toBe(401);
  });

  it('register cria conta, loga e devolve 201', async () => {
    const res = await authService.register({
      email: 'nova@example.com',
      username: 'nova.pessoa',
      first_name: 'Nova',
      last_name: 'Pessoa',
      password: 'Senha@123',
      password2: 'Senha@123',
    });
    expect(res.status).toBe(201);
    expect(res.data).toMatchObject({ role: 'user', full_name: 'Nova Pessoa' });
    expect((await authService.me()).data.username).toBe('nova.pessoa');
  });

  // Ordem do DRF: validadores de campo primeiro; `validate()` (senhas) só
  // roda se eles passarem, e para no primeiro erro (coincidência → força).
  const base = {
    email: 'outra@example.com',
    username: 'outra',
    first_name: 'A',
    last_name: 'B',
    password: 'Senha@123',
    password2: 'Senha@123',
  };

  it('register: e-mail duplicado (só caixa diferente) e username inválido', async () => {
    const res = await failure(
      authService.register({
        ...base,
        email: EDITOR.toUpperCase(),
        username: 'com espaço',
        password2: 'diferente',
      }),
    );
    expect(res.status).toBe(400);
    expect(res.data.email).toEqual(['Este e-mail já está em uso.']);
    expect(res.data.username).toEqual([
      'Use apenas letras, números, ponto, hífen ou underline (sem espaços).',
    ]);
    expect(res.data.password2).toBeUndefined();
  });

  it('register: curta (campo), senhas diferentes, depois senha fraca', async () => {
    // `CharField(min_length=8)` barra antes de `validate()` rodar
    const short = await failure(
      authService.register({ ...base, password: 'Ab@1', password2: 'x' }),
    );
    expect(short.data).toEqual({
      password: ['Certifique-se de que este campo tenha mais de 8 caracteres.'],
    });
    const mismatch = await failure(
      authService.register({ ...base, password2: 'Outra@123' }),
    );
    expect(mismatch.data).toEqual({ password2: ['As senhas não coincidem.'] });
    const weak = await failure(
      authService.register({
        ...base,
        password: 'fracafraca',
        password2: 'fracafraca',
      }),
    );
    expect(weak.data).toEqual({
      password: [
        'A senha precisa conter uma letra maiúscula, um número, um caractere especial (@$!%*?&#).',
      ],
    });
  });

  it('updateProfile (JSON) altera bio e nome', async () => {
    await loginAs(READER);
    const { data } = await authService.updateProfile({
      first_name: 'Carla',
      bio: 'Leitora assídua.',
    });
    expect(data).toMatchObject({
      first_name: 'Carla',
      bio: 'Leitora assídua.',
    });
    expect(data.full_name.startsWith('Carla ')).toBe(true);
  });

  it('updateProfile com avatar (multipart) devolve URL do avatar', async () => {
    await loginAs(READER);
    const avatar = new File([new Uint8Array([1, 2, 3])], 'eu.png', {
      type: 'image/png',
    });
    const { data } = await authService.updateProfile({ avatar });
    expect(typeof data.avatar).toBe('string');
  });

  it('changePassword encerra a sessão; senha nova fraca é recusada', async () => {
    await loginAs(READER);
    const weak = await failure(authService.changePassword('antiga', 'abc'));
    expect(weak.status).toBe(400);
    expect(weak.data.new_password).toBeDefined();
    const ok = await authService.changePassword('antiga', 'Nova@1234');
    expect(ok.data).toEqual({ detail: 'Senha alterada com sucesso.' });
    expect((await failure(authService.me())).status).toBe(401);
  });

  it('password reset: pedido sempre 200; confirmação exige token UUID', async () => {
    const req = await authService.requestPasswordReset('qualquer@example.com');
    expect(req.data.detail).toBe(
      'Se o e-mail existir, você receberá as instruções em instantes.',
    );
    const bad = await failure(
      authService.confirmPasswordReset('nao-e-uuid', 'Nova@1234'),
    );
    // `token` é UUIDField: malformado barra antes da busca no banco
    expect(bad.data.token).toEqual(['Deve ser um UUID válido.']);
    // Demo não envia e-mail: qualquer UUID bem formado vale como token
    const ok = await authService.confirmPasswordReset(
      '3f2b8c1e-0d4a-4e8b-9c1f-2a7d6e5b4c3a',
      'Nova@1234',
    );
    expect(ok.data.detail).toBe('Senha redefinida com sucesso.');
  });
});

describe('artigos e categorias', () => {
  it('categorias paginadas, ordenadas por nome, slug de Música com acento', async () => {
    const { data } = await articleService.listCategories();
    expect(data.count).toBe(5);
    expect(data.results.map((c) => c.slug)).toEqual([
      'cinema',
      'cultura-digital',
      'literatura',
      'moda',
      'música',
    ]);
  });

  it('anônimo vê só publicados; um deles é destaque', async () => {
    const { data } = await articleService.list({ page: '1' });
    expect(data.count).toBe(12);
    expect(data.results.every((a) => a.status === 'published')).toBe(true);
    expect(data.results.filter((a) => a.is_featured)).toHaveLength(1);
    // listagem não carrega body (payload enxuto, igual ao serializer)
    expect(data.results[0].body).toBeUndefined();
  });

  it('editor vê rascunhos também, no topo; depois, da mais nova para a mais antiga', async () => {
    await loginAs(EDITOR);
    // rascunho que já foi publicado: tem data antiga e continua no topo
    const oldest = demoDb.state.articles
      .filter((a) => a.status === 'published')
      .sort((a, b) => a.published_at!.localeCompare(b.published_at!))[0];
    oldest.status = 'draft';

    const { data } = await articleService.list({ page: '1' });
    expect(data.count).toBe(14);
    expect(data.results.map((a) => a.status)).toEqual([
      ...Array(3).fill('draft'),
      ...Array(11).fill('published'),
    ]);
    expect(data.results[2].slug).toBe(oldest.slug);
    const dates = data.results.slice(3).map((a) => a.published_at!);
    expect(dates).toEqual([...dates].sort().reverse());

    const drafts = await articleService.list({ status: 'draft' });
    expect(drafts.data.count).toBe(3);
  });

  it('resumo de publicações: total e por status', async () => {
    await loginAs(EDITOR);
    const { data } = await articleService.summary();
    expect(data).toEqual({ total: 14, draft: 2, published: 12 });
  });

  it('o que espera aprovação só vai no resumo de quem decide', async () => {
    await loginAs(ADMIN);
    const { data } = await articleService.summary();
    expect(data.awaiting).toBe(0);
  });

  it('filtra por categoria e busca no texto', async () => {
    const musica = await articleService.list({ category__slug: 'música' });
    expect(musica.data.count).toBe(3);
    expect(
      musica.data.results.every((a) => a.category?.slug === 'música'),
    ).toBe(true);
    const busca = await articleService.list({ search: 'hallyu' });
    expect(busca.data.count).toBeGreaterThan(0);
  });

  it('detalhe traz body, legenda e capa; rascunho é 404 para anônimo', async () => {
    const { data: list } = await articleService.list({ page: '1' });
    const { data } = await articleService.get(list.results[0].slug);
    expect(data.body).toBeTruthy();
    expect(data.cover_caption).toBeTruthy();
    expect(data.cover_image).toBeTruthy();
    const draft = demoDb.state.articles.find((a) => a.status === 'draft')!;
    const res = await failure(articleService.get(draft.slug));
    expect(res.status).toBe(404);
  });

  it('recordView devolve 204 e soma uma visualização', async () => {
    const { data: list } = await articleService.list({ page: '1' });
    const slug = list.results[0].slug;
    const before = (await articleService.get(slug)).data.view_count;
    const res = await articleService.recordView(slug);
    expect(res.status).toBe(204);
    expect((await articleService.get(slug)).data.view_count).toBe(before + 1);
  });

  it('leitor não cria artigo (403); anônimo recebe 401', async () => {
    const payload = {
      title: 'X',
      excerpt: 'Y',
      body: 'Z',
      cover_caption: 'Foto: X',
    };
    expect((await failure(articleService.create(payload))).status).toBe(401);
    await loginAs(READER);
    const res = await failure(articleService.create(payload));
    expect(res.status).toBe(403);
    expect(res.data.detail).toBe(
      'Você não tem permissão para executar essa ação.',
    );
  });

  it('cria artigo (multipart) com slug unicode e vira destaque único', async () => {
    await loginAs(ADMIN);
    const cover = new File([new Uint8Array([9])], 'capa.jpg', {
      type: 'image/jpeg',
    });
    const res = await articleService.create({
      title: 'Ação & Reação: o pop coreano',
      excerpt: 'Resumo',
      body: 'Corpo do texto',
      category_id: 5,
      status: 'published',
      is_featured: true,
      cover_caption: 'Foto: Divulgação',
      cover_image: cover,
    });
    expect(res.status).toBe(201);
    const created = demoDb.state.articles.find(
      (a) => a.title === 'Ação & Reação: o pop coreano',
    )!;
    expect(created.slug).toBe('ação-reação-o-pop-coreano');
    expect(created.published_at).toBeTruthy();
    expect(demoDb.state.articles.filter((a) => a.is_featured)).toHaveLength(1);
    const { data } = await articleService.get(created.slug);
    expect(data.category?.slug).toBe('música');
  });

  // publication.py: a data original fica; republicar e editar têm a sua.
  it('PATCH marca edição e republicação sem mexer na data original', async () => {
    await loginAs(ADMIN);
    const { slug, body, published_at } = demoDb.state.articles.find(
      (a) => a.status === 'published' && !a.edited_at && !a.republished_at,
    )!;
    const patch = async (
      fields: Parameters<typeof articleService.update>[1],
    ) => {
      await articleService.update(slug, fields);
      return (await articleService.get(slug)).data;
    };
    expect((await patch({ body, is_featured: true })).edited_at).toBeNull();
    const edited = await patch({ body: 'Outro texto' });
    expect(edited.edited_at).toBeTruthy();
    expect(edited.republished_at).toBeNull();
    await patch({ status: 'draft' });
    const back = await patch({ status: 'published' });
    expect(back.republished_at).toBeTruthy();
    expect(back.published_at).toBe(published_at);
  });

  it('a versão só sobe quando a matéria muda de verdade', async () => {
    await loginAs(ADMIN);
    const a = demoDb.state.articles.find((x) => x.status === 'published')!;
    const save = async (
      fields: Parameters<typeof articleService.update>[1],
    ) => {
      const { data } = await articleService.update(a.slug, fields);
      expect((await articleService.get(a.slug)).data.version).toBe(
        data.version,
      );
      return data.version;
    };
    expect(await save({ title: a.title, body: a.body })).toBe(1);
    expect(await save({ is_featured: !a.is_featured })).toBe(1);
    expect(await save({ title: 'Outro título' })).toBe(2);
    expect(await save({ category_id: null, status: 'draft' })).toBe(3);
    const photo = new File(['x'], 'palco.jpg', { type: 'image/jpeg' });
    expect(await save({ new_photos: [photo] })).toBe(4);
    const created = await articleService.create({ title: 'Ideia', version: 9 });
    expect(created.data.version).toBe(1);
  });

  it('salvar por cima de uma versão que a pessoa não viu é recusado', async () => {
    await loginAs(ADMIN);
    const a = demoDb.state.articles.find((x) => x.status === 'published')!;
    await articleService.update(a.slug, { title: 'De outra aba', version: 1 });
    const res = await failure(
      articleService.update(a.slug, { title: 'Por cima', version: 1 }),
    );
    expect(res).toMatchObject({
      status: 409,
      data: {
        detail:
          'Esta matéria mudou desde que você a abriu. Recarregue a página para ver a versão atual.',
      },
    });
    expect(a.title).toBe('De outra aba');
  });

  it('tirar do ar apaga o destaque, para não voltar sem ninguém pedir', async () => {
    await loginAs(ADMIN);
    const star = demoDb.state.articles.find((a) => a.is_featured)!;
    await articleService.update(star.slug, { status: 'draft' });
    expect(star.is_featured).toBe(false);
  });

  it('rascunho perde a capa e a categoria quando elas vão vazias', async () => {
    await loginAs(ADMIN);
    const { data: draft } = await articleService.create({
      title: 'Rascunho com capa',
      status: 'draft',
      category_id: 5,
      cover_image: new File(['x'], 'capa.png', { type: 'image/png' }),
    });
    expect(draft.id).toBeTruthy();
    expect(draft.cover_image).toBeTruthy();

    await articleService.update(draft.slug, {
      cover_image: null,
      category_id: null,
    });
    const { data } = await articleService.get(draft.slug);
    expect([data.cover_image, data.category]).toEqual([null, null]);
  });

  // As mesmas regras de backend/apps/articles/validation.py (ADR-061).
  describe('rascunho e publicação', () => {
    const COMPLETE = {
      title: 'Título',
      excerpt: 'Resumo',
      body: 'Corpo',
      category_id: 5,
      cover_caption: 'Foto: X',
      status: 'published' as const,
    };
    const complete = () => ({
      ...COMPLETE,
      cover_image: new File([new Uint8Array([1])], 'c.jpg', {
        type: 'image/jpeg',
      }),
    });
    const onAir = () =>
      demoDb.state.articles.find((a) => a.status === 'published')!;
    const draft = () =>
      demoDb.state.articles.find((a) => a.status === 'draft')!;
    beforeEach(() => loginAs(ADMIN));

    it('rascunho só precisa do título', async () => {
      const res = await articleService.create({ title: 'Só o título' });
      expect(res.status).toBe(201);
      expect(
        demoDb.state.articles.find((a) => a.title === 'Só o título'),
      ).toMatchObject({
        status: 'draft',
        excerpt: '',
        body: '',
        cover_caption: '',
        cover_image: null,
        category_id: null,
      });
      const untitled = await failure(
        articleService.create({ title: '', body: 'B' }),
      );
      expect(untitled.status).toBe(400);
      expect(untitled.data).toEqual({ title: ['O título é obrigatório.'] });
    });

    it('rascunho com erro no corpo salva, com o texto como foi digitado', async () => {
      const body = '\n\\textbf{sem fechar\n';
      await articleService.update(draft().slug, { body });
      // O multipart manda `\r\n`, e o servidor também guarda assim.
      expect(draft().body.replaceAll('\r\n', '\n')).toBe(body);
    });

    it('publicar sem nada lista tudo o que falta', async () => {
      const res = await failure(
        articleService.create({ title: 'T', status: 'published' }),
      );
      expect(res.status).toBe(400);
      expect(res.data).toEqual({
        excerpt: ['O resumo é obrigatório.'],
        body: ['O corpo é obrigatório.'],
        category_id: ['A categoria é obrigatória.'],
        cover_image: ['A imagem de capa é obrigatória.'],
        cover_caption: [
          'A legenda da capa é obrigatória (ex.: "Foto: Agência").',
        ],
      });
    });

    it('publicar com erro no corpo devolve todos, com a linha', async () => {
      const res = await failure(
        articleService.create({
          ...complete(),
          body: 'Um.\n\n\\file{x}\n\n\\artigo{nao-existe}{veja}',
        }),
      );
      expect(res.status).toBe(400);
      const errors = res.data.body as string[];
      expect(errors.map((e) => e.split(':')[0])).toEqual([
        'Linha 3',
        'Linha 5',
      ]);
    });

    it('a lista de erros do corpo para em 50', async () => {
      const res = await failure(
        articleService.create({ ...complete(), body: '\\nada\n'.repeat(52) }),
      );
      const errors = res.data.body as string[];
      expect(errors).toHaveLength(51);
      expect(errors.at(-1)).toBe('Há mais 2 erros no corpo.');
    });

    it('publicar só pela situação confere o que já estava gravado', async () => {
      const a = draft();
      a.body = '\\textbf{sem fechar';
      const res = await failure(
        articleService.update(a.slug, { status: 'published' }),
      );
      expect(res.status).toBe(400);
      expect(Object.keys(res.data)).toEqual(['body']);
      expect(a.status).toBe('draft');
    });

    it('destaque em rascunho espera a publicação', async () => {
      const a = draft();
      const star = demoDb.state.articles.find((x) => x.is_featured)!;

      await articleService.update(a.slug, { is_featured: true });
      expect([star.is_featured, a.is_featured]).toEqual([true, true]);

      // Salvar a que está no ar não apaga a marca do rascunho.
      await articleService.update(star.slug, { title: 'Corrigido' });
      expect([star.is_featured, a.is_featured]).toEqual([true, true]);

      await articleService.update(a.slug, { ...complete(), title: 'Nova' });
      expect([star.is_featured, a.is_featured]).toEqual([false, true]);
    });

    it('o endereço é refeito na primeira publicação e não muda depois', async () => {
      const created = await articleService.create({ title: 'Provisório' });
      expect(created.data.slug).toBe('provisório');

      const renamed = await articleService.update('provisório', {
        title: 'Ainda rascunho',
      });
      expect(renamed.data.slug).toBe('provisório');

      const published = await articleService.update('provisório', {
        ...complete(),
        title: 'A onda coreana',
      });
      expect(published.data.slug).toBe('a-onda-coreana');

      for (const change of [
        { title: 'Outro título' },
        { status: 'draft' as const },
        { status: 'published' as const },
      ]) {
        const res = await articleService.update('a-onda-coreana', change);
        expect(res.data.slug).toBe('a-onda-coreana');
      }
    });

    it('título sem letra nem número também ganha endereço', async () => {
      const res = await articleService.create({ title: '???' });
      expect(res.data.slug).toBe('materia');
    });

    it('matéria no ar com link para matéria apagada aceita outras correções', async () => {
      const a = onAir();
      a.body = '\\artigo{apagada}{veja}';
      await articleService.update(a.slug, { title: 'Outro título' });
      expect(a.title).toBe('Outro título');
      // O formulário manda o corpo junto, com a quebra de linha do multipart.
      await articleService.update(a.slug, { body: a.body, excerpt: 'Novo' });
      const res = await failure(
        articleService.update(a.slug, { body: `${a.body} mais` }),
      );
      expect(res.status).toBe(400);
    });

    it('\\artigo só aceita matéria no ar', async () => {
      const to = (slug: string) =>
        articleService.create({
          ...complete(),
          body: `\\artigo{${slug}}{veja}`,
        });
      expect((await to(onAir().slug)).status).toBe(201);
      expect((await failure(to(draft().slug))).status).toBe(400);
    });

    it.each([
      ['title', 120, 'O título aceita até 120 caracteres.'],
      ['excerpt', 240, 'O resumo aceita até 240 caracteres.'],
    ] as const)('limite de %s: %i', async (field, limit, message) => {
      const { slug } = draft();
      // emoji conta um, como no servidor
      const fits = await articleService.update(slug, {
        [field]: '🎵'.repeat(limit),
      });
      expect(fits.status).toBe(200);
      const res = await failure(
        articleService.update(slug, { [field]: 'a'.repeat(limit + 1) }),
      );
      expect(res.status).toBe(400);
      expect(res.data).toEqual({ [field]: [message] });
    });

    // Biblioteca de mídia (ADR-062).
    describe('fotos', () => {
      const photo = (name: string) =>
        new File([new Uint8Array([1])], name, { type: 'image/jpeg' });
      const body =
        '\\begin{figure}\n\\image{show.jpg}\n\\caption{Foto: X}\n\\end{figure}';
      const withPhoto = async () => {
        const { data } = await articleService.create({
          ...complete(),
          body,
          new_photos: [photo('show.jpg'), photo('outra.jpg')],
        });
        return data;
      };
      const names = (photos?: { name: string }[]) => photos?.map((p) => p.name);

      it('entram com a matéria, voltam no detalhe e ficam fora da lista', async () => {
        const saved = await withPhoto();
        expect(names(saved.photos)).toEqual(['show.jpg', 'outra.jpg']);
        const { data } = await articleService.get(saved.slug);
        expect(data.photos).toEqual(saved.photos);
        expect(data.photos![0]).toMatchObject({
          id: expect.any(String),
          url: expect.stringMatching(/^blob:/),
        });
        const list = await articleService.list();
        expect(list.data.results[0]).not.toHaveProperty('photos');
      });

      it('salvar sem mexer nas fotos mantém todas; retirar tira só a pedida', async () => {
        const { slug, photos } = await withPhoto();
        const kept = await articleService.update(slug, { title: 'Outro' });
        expect(kept.data.photos).toEqual(photos);
        const { data } = await articleService.update(slug, {
          new_photos: [photo('nova.jpg')],
          removed_photos: [photos![1].id],
        });
        expect(names(data.photos)).toEqual(['show.jpg', 'nova.jpg']);
      });

      it('não deixa no ar matéria que usa foto retirada ou que não existe', async () => {
        const { slug, photos } = await withPhoto();
        const message =
          'Linha 2: a imagem “show.jpg” não está na biblioteca de mídia';
        const removed = await failure(
          articleService.update(slug, { removed_photos: [photos![0].id] }),
        );
        expect(removed.data).toEqual({ body: [message] });
        const missing = await failure(
          articleService.create({ ...complete(), body }),
        );
        expect(missing.data).toEqual({ body: [message] });
      });

      it('trocar a foto que o corpo usa conta como edição; a que ele não usa, não', async () => {
        const { slug, photos } = await withPhoto();
        const edited = async (id: string, name: string) => {
          await articleService.update(slug, {
            new_photos: [photo(name)],
            removed_photos: [id],
          });
          return (await articleService.get(slug)).data.edited_at;
        };
        expect(await edited(photos![1].id, 'outra.jpg')).toBeNull();
        expect(await edited(photos![0].id, 'show.jpg')).toBeTruthy();
      });
    });

    it('toda matéria de exemplo no ar passa nas regras de publicação', () => {
      const { articles } = demoDb.state;
      const published = articles.filter((a) => a.status === 'published');
      // Como se fosse publicada agora: confere tudo, inclusive o corpo.
      const errors = published.map((a) =>
        articleErrors(
          { ...a, status: 'draft' },
          { status: 'published' },
          articles,
        ),
      );
      expect(errors).toEqual(published.map(() => ({})));
      // A marcação antiga sairia como texto comum.
      for (const { body } of articles) expect(body).not.toMatch(/^(##|>) /m);
    });
  });

  it('slug repetido ganha sufixo -1', async () => {
    await loginAs(EDITOR);
    const existing = demoDb.state.articles[0];
    const cover = new File([new Uint8Array([1])], 'c.jpg', {
      type: 'image/jpeg',
    });
    await articleService.create({
      title: existing.title,
      excerpt: 'E',
      body: 'B',
      cover_caption: 'Foto: X',
      cover_image: cover,
    });
    expect(
      demoDb.state.articles.some((a) => a.slug === `${existing.slug}-1`),
    ).toBe(true);
  });

  it('PATCH só pelo autor ou admin; DELETE remove', async () => {
    const othersArticle = demoDb.state.articles.find(
      (a) =>
        a.author_id !== demoDb.state.users.find((u) => u.email === EDITOR)!.id,
    )!;
    await loginAs(EDITOR);
    const res = await failure(
      articleService.update(othersArticle.slug, { title: 'Invasão' }),
    );
    expect(res.status).toBe(403);

    await loginAs(ADMIN);
    await articleService.update(othersArticle.slug, { excerpt: 'Novo resumo' });
    expect((await articleService.get(othersArticle.slug)).data.excerpt).toBe(
      'Novo resumo',
    );
    const del = await articleService.remove(othersArticle.slug);
    expect(del.status).toBe(204);
    expect((await failure(articleService.get(othersArticle.slug))).status).toBe(
      404,
    );
  });
});

describe('comentários', () => {
  const featuredSlug = () =>
    demoDb.state.articles.find((a) => a.is_featured)!.slug;

  // Formato do backend: `parent_id` é write_only (não volta na resposta) e
  // a resposta (ReplySerializer) não tem `replies`/`replies_count`.
  it('lista paginada com respostas aninhadas (só topo na raiz)', async () => {
    const { data } = await commentService.list(featuredSlug(), { page: '1' });
    expect(data.count).toBeGreaterThan(0);
    expect(data).toHaveProperty('next');
    const withReplies = data.results.find((c) => c.replies.length > 0)!;
    expect(withReplies.replies_count).toBe(withReplies.replies.length);
    expect(withReplies).not.toHaveProperty('parent_id');
    const reply = withReplies.replies[0];
    expect(reply).not.toHaveProperty('replies');
    expect(data.results.some((c) => c.id === reply.id)).toBe(false);
    const times = withReplies.replies.map((r) => r.created_at);
    expect([...times].sort()).toEqual(times);
  });

  it('anônimo não comenta (401); leitor comenta e responde', async () => {
    expect(
      (await failure(commentService.add(featuredSlug(), 'Oi'))).status,
    ).toBe(401);
    await loginAs(READER);
    const { data: top, status } = await commentService.add(
      featuredSlug(),
      'Ótima análise!',
    );
    expect(status).toBe(201);
    expect(top).toMatchObject({ content: 'Ótima análise!', replies: [] });
    const { data: reply } = await commentService.add(
      featuredSlug(),
      'Concordo.',
      top.id,
    );
    const { data: list } = await commentService.list(featuredSlug());
    const parent = list.results.find((c) => c.id === top.id)!;
    expect(parent.replies.map((r) => r.id)).toEqual([reply.id]);
    const res = await failure(
      commentService.add(featuredSlug(), 'Resposta da resposta', reply.id),
    );
    expect(res.data.parent_id).toEqual([
      'Comentário pai inválido ou não encontrado.',
    ]);
  });

  it('curtir alterna; outro leitor não apaga comentário alheio; admin apaga', async () => {
    await loginAs(READER);
    const { data: c } = await commentService.add(featuredSlug(), 'Meu texto');
    expect((await commentService.toggleLike(c.id)).data).toEqual({
      liked: true,
      likes_count: 1,
    });
    expect((await commentService.toggleLike(c.id)).data.liked).toBe(false);

    await loginAs(EDITOR);
    expect((await failure(commentService.remove(c.id))).status).toBe(403);
    await loginAs(ADMIN);
    expect((await commentService.remove(c.id)).status).toBe(204);
    const { data } = await commentService.list(featuredSlug());
    expect(data.results.some((x) => x.id === c.id)).toBe(false);
  });

  it('comentários de rascunho → 404', async () => {
    const draft = demoDb.state.articles.find((a) => a.status === 'draft')!;
    expect((await failure(commentService.list(draft.slug))).status).toBe(404);
  });
});

describe('moderação', () => {
  // U11: só a equipe lê; o editor não recebe e-mail nem busca por ele.
  it('lista de usuários: leitor não entra, editor vê sem e-mail', async () => {
    await loginAs(READER);
    expect((await failure(moderationService.listUsers())).status).toBe(403);
    await loginAs(EDITOR);
    const { data } = await moderationService.listUsers();
    expect(data.results[0]).toHaveProperty('article_count');
    for (const user of data.results) {
      expect(user).not.toHaveProperty('email');
      expect(user).not.toHaveProperty('last_login');
    }
    const byEmail = await moderationService.listUsers({ search: READER });
    expect(byEmail.data.results).toHaveLength(0);
  });

  it('lista de usuários: admin recebe e-mail e busca por ele', async () => {
    await loginAs(ADMIN);
    const { data } = await moderationService.listUsers({ search: READER });
    expect(data.results.map((u) => u.email)).toEqual([READER]);
    expect(data.results[0]).toHaveProperty('article_count');
  });

  it('resumo de usuários: leitor não entra, só admin e dev veem suspensas', async () => {
    const { users } = demoDb.state;
    const counts = {
      total: users.length,
      active: users.filter((u) => !u.is_banned).length,
      staff: users.filter((u) => u.role === 'dev' || u.role === 'admin').length,
    };
    const banned = users.length - counts.active;
    await loginAs(READER);
    expect((await failure(moderationService.getUserSummary())).status).toBe(
      403,
    );
    await loginAs(EDITOR);
    expect((await moderationService.getUserSummary()).data).toEqual(counts);
    for (const account of [ADMIN, DEV]) {
      await loginAs(account);
      expect((await moderationService.getUserSummary()).data).toEqual({
        ...counts,
        banned,
      });
    }
  });

  it('lista de usuários tem mais de uma página, sem repetir ninguém', async () => {
    await loginAs(ADMIN);
    const first = (await moderationService.listUsers()).data;
    const second = (await moderationService.listUsers({ page: '2' })).data;
    expect(first.count).toBe(demoDb.state.users.length);
    expect(first.results).toHaveLength(20);
    const ids = [...first.results, ...second.results].map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
    const last = Math.ceil(first.count / 20);
    const beyond = moderationService.listUsers({ page: String(last + 1) });
    expect((await failure(beyond)).status).toBe(404);
  });

  it('ban_requested marca só o pedido em aberto de quem está vendo', async () => {
    const requested = async () => {
      const search = { search: 'pedro' };
      return (await moderationService.listUsers(search)).data.results.map(
        (u) => u.ban_requested,
      );
    };
    await loginAs('bia@example.com');
    expect(await requested()).toEqual([false]);
    await loginAs(ADMIN);
    expect(await requested()).toEqual([false]);
    const { data } = await moderationService.listBanRequests();
    await loginAs(EDITOR); // a Ana, que fez o pedido do seed
    expect(await requested()).toEqual([true]);
    await loginAs(ADMIN);
    await moderationService.decideBanRequest(data.results[0].id, {
      action: 'reject',
    });
    await loginAs(EDITOR);
    expect(await requested()).toEqual([false]);
  });

  it('busca nos pedidos: pela pessoa; e-mail só para admin e dev', async () => {
    const count = async (search: string) =>
      (await moderationService.listBanRequests({ status: 'pending', search }))
        .data.count;
    await loginAs(ADMIN);
    expect(await count('pedro')).toBe(1);
    expect(await count('pedro@example.com')).toBe(1);
    expect(await count('ana')).toBe(0); // quem pediu não conta
    await loginAs(EDITOR);
    expect(await count('alves')).toBe(1);
    expect(await count('pedro@example.com')).toBe(0);
  });

  it('admin lista bans ativos e bane leitor', async () => {
    await loginAs(ADMIN);
    const before = (await moderationService.listBans()).data.count;
    const target = demoDb.state.users.find(
      (u) => u.role === 'user' && !u.is_banned && u.email !== READER,
    )!;
    const { data: ban, status } = await moderationService.ban({
      user_id: target.id,
      reason: 'Spam repetido',
    });
    expect(status).toBe(201);
    expect(ban.user.id).toBe(target.id);
    expect((await moderationService.listBans()).data.count).toBe(before + 1);
    expect(demoDb.state.users.find((u) => u.id === target.id)!.is_banned).toBe(
      true,
    );
  });

  it('admin não bane outro admin (só dev); erro "Pk inválido"', async () => {
    await loginAs(ADMIN);
    const dev = demoDb.state.users.find((u) => u.role === 'dev')!;
    const res = await failure(
      moderationService.ban({ user_id: dev.id, reason: 'x' }),
    );
    expect(res.data.user_id).toEqual([
      `Pk inválido "${dev.id}" - objeto não existe.`,
    ]);
  });

  it('unban desativa o ban e libera o usuário', async () => {
    await loginAs(ADMIN);
    const { data } = await moderationService.listBans();
    const ban = data.results[0];
    expect((await moderationService.unban(ban.id)).status).toBe(204);
    expect(
      demoDb.state.users.find((u) => u.id === ban.user.id)!.is_banned,
    ).toBe(false);
    expect((await failure(moderationService.unban(ban.id))).status).toBe(404);
  });

  it('editor não vê bans (403), mas solicita ban; duplicata pendente falha', async () => {
    await loginAs(EDITOR);
    expect((await failure(moderationService.listBans())).status).toBe(403);
    const target = demoDb.state.users.find(
      (u) =>
        u.role === 'user' &&
        !u.is_banned &&
        !demoDb.state.banRequests.some(
          (r) => r.target_id === u.id && r.status === 'pending',
        ),
    )!;
    const { status } = await moderationService.createBanRequest({
      target_id: target.id,
      reason: 'Ofensas',
    });
    expect(status).toBe(201);
    const dup = await failure(
      moderationService.createBanRequest({ target_id: target.id, reason: 'x' }),
    );
    expect(dup.data.target_id).toEqual([
      'Já existe solicitação pendente para este usuário.',
    ]);
  });

  it('leitor vê lista de solicitações vazia; admin vê a pendente do seed', async () => {
    await loginAs(READER);
    expect((await moderationService.listBanRequests()).data.count).toBe(0);
    await loginAs(ADMIN);
    const { data } = await moderationService.listBanRequests({
      status: 'pending',
    });
    expect(data.count).toBe(1);
  });

  it('admin aprova solicitação → cria ban; decidir de novo → 400', async () => {
    await loginAs(ADMIN);
    const { data } = await moderationService.listBanRequests({
      status: 'pending',
    });
    const req = data.results[0];
    const { data: decided } = await moderationService.decideBanRequest(req.id, {
      action: 'approve',
    });
    expect(decided.status).toBe('approved');
    expect(decided.decided_by?.id).toBeTruthy();
    expect(
      demoDb.state.users.find((u) => u.id === req.target.id)!.is_banned,
    ).toBe(true);
    const again = await failure(
      moderationService.decideBanRequest(req.id, { action: 'reject' }),
    );
    expect(again.status).toBe(400);
    expect(again.data.detail).toBe('Solicitação já aprovada.');
  });

  it('usuário banido não comenta: 403 "Sua conta foi suspensa."', async () => {
    await loginAs(DEV);
    const target = demoDb.state.users.find((u) => u.email === READER)!;
    await moderationService.ban({ user_id: target.id, reason: 'teste' });
    // sessão do banido continua existindo (cookie), mas é barrada
    demoDb.setSession(target.id);
    const slug = demoDb.state.articles.find((a) => a.is_featured)!.slug;
    const res = await failure(commentService.add(slug, 'oi'));
    expect(res.status).toBe(403);
    expect(res.data.detail).toBe('Sua conta foi suspensa.');
  });

  it('leitor suspenso não apaga o próprio comentário', async () => {
    const comment = demoDb.state.comments.find((c) => !c.is_deleted)!;
    const author = demoDb.state.users.find((u) => u.id === comment.author_id)!;
    author.is_banned = true;
    demoDb.setSession(author.id);
    const res = await failure(commentService.remove(comment.id));
    expect(res.status).toBe(403);
    expect(res.data.detail).toBe('Sua conta foi suspensa.');
    expect(comment.is_deleted).toBe(false);
  });

  it('equipe suspensa perde o Painel e os rascunhos, mas lê o site', async () => {
    const { articles, users } = demoDb.state;
    const editor = users.find((u) => u.email === EDITOR)!;
    const admin = users.find((u) => u.email === ADMIN)!;
    const draft = articles.find((a) => a.status === 'draft')!;
    const published = articles.find((a) => a.status === 'published')!;
    editor.is_banned = true;
    admin.is_banned = true;

    for (const user of [editor, admin]) {
      demoDb.setSession(user.id);
      const refused = [
        articleService.create({ title: 'x', excerpt: 'x', body: 'x' }),
        articleService.update(published.slug, { title: 'x' }),
        articleService.remove(published.slug),
        metricsService.get('week'),
      ];
      for (const res of await Promise.all(refused.map(failure))) {
        expect(res.status).toBe(403);
        expect(res.data.detail).toBe('Sua conta foi suspensa.');
      }
      expect((await articleService.list({ page: '1' })).data.count).toBe(12);
      expect((await failure(articleService.get(draft.slug))).status).toBe(404);
      expect((await articleService.get(published.slug)).status).toBe(200);
    }
  });
});

describe('newsletter', () => {
  it('inscrição nova e repetida', async () => {
    expect(
      (await newsletterService.subscribe('novo@example.com')).data.detail,
    ).toBe('Inscrição realizada com sucesso!');
    expect(
      (await newsletterService.subscribe('novo@example.com')).data.detail,
    ).toBe('E-mail já inscrito e reativado.');
  });

  it('e-mail inválido → erro de campo do Django', async () => {
    const res = await failure(newsletterService.subscribe('sem-arroba'));
    expect(res.data.email).toEqual(['Insira um endereço de email válido.']);
  });

  it('cancelamento com token do seed; token malformado é recusado', async () => {
    const token = demoDb.state.subscribers.find((s) => s.is_active)!.token;
    expect((await newsletterService.unsubscribe(token)).data.detail).toBe(
      'Inscrição cancelada com sucesso.',
    );
    const again = await failure(newsletterService.unsubscribe(token));
    expect(again.data.token).toEqual(['Token inválido ou já cancelado.']);
    const bad = await failure(newsletterService.unsubscribe('abc'));
    expect(bad.data.token).toEqual(['Deve ser um UUID válido.']);
  });
});

describe('métricas do admin', () => {
  it('exige admin/dev', async () => {
    await loginAs(EDITOR);
    expect((await failure(metricsService.get('week'))).status).toBe(403);
  });

  it('por artigo: engajamento plausível e comentário novo soma 1', async () => {
    await loginAs(ADMIN);
    const before = (await metricsService.get('week')).data.per_article;
    before.forEach((a) => {
      expect(a.engagement_rate).toBeGreaterThan(0.01);
      expect(a.engagement_rate).toBeLessThan(0.15);
    });
    const slug = demoDb.state.articles.find(
      (a) => a.status === 'published',
    )!.slug;
    await commentService.add(slug, 'Comentário para a métrica');
    const after = (await metricsService.get('week')).data.per_article;
    const count = (rows: typeof before) =>
      rows.find((a) => a.slug === slug)!.comment_count;
    expect(count(after)).toBe(count(before) + 1);
  });

  it.each([
    ['day', 25, /^\d{2}:00$/],
    ['week', 8, /^\d{2}\/\d{2}$/],
    ['month', 31, /^\d{2}\/\d{2}$/],
    ['year', 13, /^[A-Z][a-z]{2}\/\d{2}$/],
  ] as const)(
    'período %s: %i buckets, labels no formato do backend',
    async (period, buckets, labelRe) => {
      await loginAs(ADMIN);
      const { data } = await metricsService.get(period);
      expect(data.period).toBe(period);
      const ts = data.time_series;
      expect(ts.labels).toHaveLength(buckets);
      ts.labels.forEach((l) => expect(l).toMatch(labelRe));
      for (const key of [
        'comments',
        'likes',
        'subscribers',
        'users',
        'articles',
      ] as const) {
        expect(ts[key]).toHaveLength(buckets);
      }
      expect(data.totals.articles).toBe(12);
      expect(data.category_breakdown.map((c) => c.slug)).toContain('música');
      expect(data.per_article.length).toBeGreaterThan(0);
      const first = data.per_article[0];
      expect(first.view_count).toBeGreaterThanOrEqual(
        data.per_article[data.per_article.length - 1].view_count,
      );
      expect(data.previous_period_stats).toHaveProperty('new_users');
    },
  );
});

describe('busca editorial', () => {
  it('encontra artigos que existem no demo (slug navegável)', async () => {
    const page = await fetchSearch({ q: 'hallyu' });
    expect(page.results.length).toBeGreaterThan(0);
    const slugs = demoDb.state.articles.map((a) => a.slug);
    page.results.forEach((r) => expect(slugs).toContain(r.slug));
    // O mesmo formato do servidor (ADR-023): o mock já copiou um erro do front.
    expect(Object.keys(page.results[0].author).sort()).toEqual([
      'display_name',
      'id',
      'slug',
    ]);
    expect(page.results[0].author.display_name).not.toBe('');
  });

  it('busca ignora acentos e caixa', async () => {
    const page = await fetchSearch({ q: 'MUSICA' });
    expect(page.total_estimate).toBeGreaterThan(0);
  });

  it('cenários fixos: flood → 429, qzxzqzx → 0 hits', async () => {
    const flood = await failure(fetchSearch({ q: 'flood' }));
    expect(flood.status).toBe(429);
    const zero = await fetchSearch({ q: 'qzxzqzx' });
    expect(zero.results).toEqual([]);
  });
});

describe('2FA (ADR-049, contrato fixado pelo front)', () => {
  it('leitor sem 2FA: login direto, com e-mail e mfa no usuário', async () => {
    const { data } = await authService.login({
      email: READER,
      password: 'x',
    });
    expect(isMfaChallenge(data)).toBe(false);
    expect(data).toMatchObject({
      email: READER,
      mfa: { enabled: false, confirmed_at: null, required: false },
    });
    const { data: me } = await authService.me();
    expect(me.mfa).toEqual({
      enabled: false,
      confirmed_at: null,
      required: false,
    });
  });

  it('equipe sem app cadastrado: mfa_setup_required, sem sessão', async () => {
    const challenge = await challengeFor(EDITOR);
    expect(challenge).toMatchObject({ mfa_setup_required: true });
    expect(challenge.mfa_token).toEqual(expect.any(String));
    expect((await failure(authService.me())).status).toBe(401);
  });

  it('cadastro forçado: setup com token, confirm abre a sessão', async () => {
    const { mfa_token } = await challengeFor(EDITOR);
    const { data: setup } = await mfaService.setup({ mfa_token });
    expect(setup.otpauth_uri).toMatch(/^otpauth:\/\/totp\/Interpop:/);
    expect(setup.qr_svg).toMatch(/^<svg/);
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);

    const res = await failure(mfaService.confirm('000000', mfa_token));
    expect(res).toEqual({ status: 400, data: { code: ['Código inválido.'] } });

    const { data } = await mfaService.confirm('123 456', mfa_token);
    expect(data.recovery_codes).toHaveLength(10);
    for (const code of data.recovery_codes)
      expect(code).toMatch(/^[a-z2-7]{8}$/);
    expect(data.user).toMatchObject({
      role: 'editor',
      mfa: { enabled: true, required: true },
    });
    const { data: me } = await authService.me();
    expect(me.mfa?.confirmed_at).toEqual(expect.any(String));
  });

  it('com 2FA ativa: mfa_required, e o código abre a sessão', async () => {
    await loginAs(EDITOR);
    await authService.logout();
    const challenge = await challengeFor(EDITOR);
    expect(challenge).toMatchObject({ mfa_required: true });

    const bad = await failure(
      mfaService.verifyLogin(challenge.mfa_token, '000000'),
    );
    expect(bad).toEqual({ status: 400, data: { code: ['Código inválido.'] } });

    const { data: user } = await mfaService.verifyLogin(
      challenge.mfa_token,
      '123-456',
    );
    expect(user).toMatchObject({ role: 'editor', mfa: { enabled: true } });
    expect((await authService.me()).data.id).toBe(user.id);
  });

  /*
   * "Lembrar de mim" (Fatia 3): o demo não tem cookie, então aceita o campo
   * e não faz nada com ele. O que importa aqui é não quebrar o login, nem o
   * direto nem o que passa pelo código.
   */
  it.each([true, false, undefined])(
    'remember=%s no login: leitor entra direto e a sessão abre',
    async (remember) => {
      const { data } = await authService.login({
        email: READER,
        password: 'x',
        remember,
      });
      expect(isMfaChallenge(data)).toBe(false);
      expect((await authService.me()).data.id).toBe((data as ApiUser).id);
    },
  );

  it.each([true, false])(
    'remember=%s no login com 2FA: o desafio vem igual e o código abre a sessão',
    async (remember) => {
      await loginAs(EDITOR);
      await authService.logout();
      const { data } = await authService.login({
        email: EDITOR,
        password: 'x',
        remember,
      });
      expect(data).toMatchObject({ mfa_required: true });
      const { mfa_token } = data as MfaChallenge;
      const { data: user } = await mfaService.verifyLogin(mfa_token, '123456');
      expect((await authService.me()).data.id).toBe(user.id);
    },
  );

  it('código de recuperação entra uma vez só', async () => {
    const { mfa_token } = await challengeFor(EDITOR);
    await mfaService.setup({ mfa_token });
    const {
      data: { recovery_codes },
    } = await mfaService.confirm('123456', mfa_token);
    await authService.logout();

    const first = await challengeFor(EDITOR);
    const upper = recovery_codes[0].toUpperCase();
    await mfaService.verifyLogin(first.mfa_token, upper);
    await authService.logout();

    const second = await challengeFor(EDITOR);
    const res = await failure(
      mfaService.verifyLogin(second.mfa_token, recovery_codes[0]),
    );
    expect(res.status).toBe(400);
  });

  it('o 5º código errado já devolve 401 e invalida o token', async () => {
    await loginAs(EDITOR);
    await authService.logout();
    const { mfa_token } = await challengeFor(EDITOR);
    for (let i = 0; i < 4; i += 1) {
      const res = await failure(mfaService.verifyLogin(mfa_token, '000000'));
      expect(res.status).toBe(400);
    }
    const fifth = await failure(mfaService.verifyLogin(mfa_token, '000000'));
    expect(fifth.status).toBe(401);
    const after = await failure(mfaService.verifyLogin(mfa_token, '123456'));
    expect(after.status).toBe(401);
  });

  it('token desconhecido → 401', async () => {
    const res = await failure(mfaService.verifyLogin('inventado', '123456'));
    expect(res.status).toBe(401);
  });

  it('leitor ativa pelo /perfil: senha → QR → código → códigos', async () => {
    expect(
      (await failure(mfaService.setup({ current_password: 'x' }))).status,
    ).toBe(401);
    await loginAs(READER);

    const empty = await failure(mfaService.setup({ current_password: '' }));
    expect(empty.status).toBe(400);
    expect(empty.data.current_password).toBeDefined();

    await mfaService.setup({ current_password: 'qualquer' });
    const { data } = await mfaService.confirm('123456');
    expect(data.recovery_codes).toHaveLength(10);
    expect(data.user).toBeUndefined();
    expect((await authService.me()).data.mfa).toMatchObject({
      enabled: true,
      required: false,
    });

    const again = await failure(mfaService.setup({ current_password: 'x' }));
    expect(again.status).toBe(400);
  });

  it('gerar novos códigos invalida os antigos', async () => {
    await loginAs(READER);
    await mfaService.setup({ current_password: 'x' });
    const {
      data: { recovery_codes: old },
    } = await mfaService.confirm('123456');

    const bad = await failure(
      mfaService.regenerateRecoveryCodes('x', '000000'),
    );
    expect(bad.status).toBe(400);
    const { data } = await mfaService.regenerateRecoveryCodes('x', '123456');
    expect(data.recovery_codes).toHaveLength(10);
    expect(data.recovery_codes).not.toContain(old[0]);

    await authService.logout();
    const { mfa_token } = await challengeFor(READER);
    const res = await failure(mfaService.verifyLogin(mfa_token, old[0]));
    expect(res.status).toBe(400);
  });

  it('desativar: leitor pode (204), equipe não (403)', async () => {
    await loginAs(READER);
    await mfaService.setup({ current_password: 'x' });
    await mfaService.confirm('123456');
    const wrong = await failure(mfaService.disable('x', '000000'));
    expect(wrong.status).toBe(400);
    const { status } = await mfaService.disable('x', '123456');
    expect(status).toBe(204);
    expect((await authService.me()).data.mfa?.enabled).toBe(false);

    await authService.logout();
    await loginAs(ADMIN);
    const res = await failure(mfaService.disable('x', '123456'));
    expect(res.status).toBe(403);
  });
});

/**
 * Entrar com Google no demo (Fatia 3b, ADR-048). O demo não fala com o
 * Google: lê o payload do JWT sem verificar a assinatura (só no demo; o
 * backend verifica com google-auth). Os casos e as mensagens são os do
 * backend.
 */
function googleCredential(claims: Record<string, unknown>): string {
  const part = (o: unknown) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: 'https://accounts.google.com',
    email_verified: true,
    ...claims,
  })}.assinatura-falsa`;
}

describe('Entrar com Google (demo)', () => {
  it('e-mail novo: cria conta de leitor, abre a sessão e devolve 201', async () => {
    const res = await authService.googleLogin(
      googleCredential({
        sub: 'g-novo',
        email: 'Nova.Pessoa@Gmail.com',
        given_name: 'Nová',
        family_name: 'Pessoa',
      }),
    );
    expect(res.status).toBe(201);
    expect(res.data).toMatchObject({
      role: 'user',
      first_name: 'Nová',
      last_name: 'Pessoa',
    });
    const { data: me } = await authService.me();
    expect(me.email).toBe('nova.pessoa@gmail.com');
    // O usuário vem do nome, nunca do e-mail (ADR-048, nota da Fatia 3b).
    expect(me.username).not.toContain('gmail');

    // Na segunda vez, o mesmo `sub` entra direto (200).
    await authService.logout();
    const again = await authService.googleLogin(
      googleCredential({ sub: 'g-novo', email: 'nova.pessoa@gmail.com' }),
    );
    expect(again.status).toBe(200);
    expect((again.data as ApiUser).id).toBe(me.id);
  });

  it('conta com o e-mail e sem Google: 409 link_required, depois a senha liga', async () => {
    const res = await authService.googleLogin(
      googleCredential({ sub: 'g-leitor', email: READER.toUpperCase() }),
    );
    expect(res.status).toBe(409);
    expect(res.data).toMatchObject({ code: 'link_required', email: READER });
    if (!isGoogleLinkRequired(res.data))
      throw new Error('esperava link_required');
    expect((await failure(authService.me())).status).toBe(401);

    const { data } = await authService.googleLink(
      res.data.link_token,
      'qualquer',
    );
    expect(isMfaChallenge(data)).toBe(false);
    expect((await authService.me()).data.email).toBe(READER);

    await authService.logout();
    const linked = await authService.googleLogin(
      googleCredential({ sub: 'g-leitor', email: READER }),
    );
    expect(linked.status).toBe(200);
  });

  it('a equipe ligada ao Google ainda passa pelo 2FA (ADR-049)', async () => {
    const res = await authService.googleLogin(
      googleCredential({ sub: 'g-admin', email: ADMIN }),
    );
    if (!isGoogleLinkRequired(res.data))
      throw new Error('esperava link_required');
    const { data: linked } = await authService.googleLink(
      res.data.link_token,
      'qualquer',
    );
    expect(isMfaChallenge(linked)).toBe(true);
    expect((await failure(authService.me())).status).toBe(401);

    const again = await authService.googleLogin(
      googleCredential({ sub: 'g-admin', email: ADMIN }),
    );
    expect(isMfaChallenge(again.data as MfaChallenge)).toBe(true);
  });

  it('conta suspensa: 400 "Conta suspensa."', async () => {
    const banned = demoDb.state.users.find((u) => u.is_banned)!;
    const res = await failure(
      authService.googleLogin(
        googleCredential({ sub: 'g-banida', email: banned.email }),
      ),
    );
    expect(res.status).toBe(400);
    expect(res.data.detail).toBe('Conta suspensa.');
  });

  it('credencial ilegível ou sem e-mail verificado: 400 neutro', async () => {
    const neutral = 'Não foi possível entrar com o Google. Tente de novo.';
    for (const credential of [
      'nao-e-jwt',
      googleCredential({ sub: 'g-x', email: 'x@y.co', email_verified: false }),
      googleCredential({ email: 'x@y.co' }),
    ]) {
      const res = await failure(authService.googleLogin(credential));
      expect(res.status).toBe(400);
      expect(res.data.detail).toBe(neutral);
    }
  });

  it('ligar: sem senha pede a senha; token inválido diz que o tempo acabou', async () => {
    const empty = await failure(authService.googleLink('qualquer', ''));
    expect(empty.data.detail).toBe('Digite a sua senha.');
    const expired = await failure(authService.googleLink('nao-vale', 'x'));
    expect(expired.status).toBe(400);
    expect(expired.data).toEqual({
      code: 'link_expired',
      detail: 'O tempo para ligar a conta acabou. Entre com o Google de novo.',
    });
  });
});
