// @vitest-environment node
/**
 * A demo decide por permissão, como o backend (ADR-054): a mesma tabela, as
 * mesmas travas e a mesma lista na sessão. Services reais contra os handlers
 * do MSW, como em `demoApi.test.ts`.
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
import { demoDb } from '@/mocks/demo/db';
import { cellKey } from '@/mocks/demo/permissions';
import api from '@/services/api';
import articleService from '@/services/articleService';
import { authService } from '@/services/authService';
import commentService from '@/services/commentService';
import metricsService from '@/services/metricsService';
import moderationService from '@/services/moderationService';
import {
  permissionService,
  type PermissionCode,
  type RoleKey,
} from '@/services/permissionService';

vi.stubGlobal('window', new EventTarget());

const server = setupServer(...demoHandlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => demoDb.reset());

const FORBIDDEN = 'Você não tem permissão para executar essa ação.';

const person = (role: RoleKey, index = 0) =>
  demoDb.state.users.filter((u) => u.role === role && !u.is_banned)[index];

/** Abre a sessão direto no banco: o login e o 2FA têm teste próprio. */
function enter(role: RoleKey) {
  const user = person(role);
  demoDb.setSession(user.id);
  return user;
}

const set = (role: RoleKey, code: PermissionCode, allowed: boolean) => {
  demoDb.state.role_permissions[cellKey(role, code)] = allowed;
};

/** Status da resposta, com ou sem erro. */
const status = (p: Promise<{ status: number }>) =>
  p.then(
    (res) => res.status,
    (err: AxiosError) => err.response?.status,
  );

async function refusal(p: Promise<unknown>) {
  try {
    await p;
  } catch (err) {
    const res = (err as AxiosError<Record<string, unknown>>).response;
    if (res) return { status: res.status, data: res.data };
    throw err;
  }
  throw new Error('esperava erro HTTP, request deu certo');
}

const sessionPermissions = async () =>
  (await authService.me()).data.permissions;

async function cell(role: RoleKey, code: PermissionCode) {
  const { data } = await permissionService.table();
  return data.groups.flatMap((g) => g.permissions).find((p) => p.key === code)!
    .roles[role];
}

describe('a lista de permissões na sessão', () => {
  it('segue o cargo e o que foi mudado pelo site', async () => {
    enter('user');
    expect(await sessionPermissions()).toEqual([
      'comments.create',
      'comments.delete_own',
    ]);
    enter('editor');
    expect(await sessionPermissions()).toContain('panel.access');
    set('editor', 'panel.access', false);
    const after = await sessionPermissions();
    expect(after).not.toContain('panel.access');
    // só existe no Painel: o valor fica salvo e não vale
    expect(after).not.toContain('users.view');
    expect(after).toContain('articles.create');
  });

  it('sai vazia para a conta suspensa', async () => {
    enter('admin').is_banned = true;
    expect(await sessionPermissions()).toEqual([]);
  });

  it('vem no login e no perfil salvo; no autor de matéria, não', async () => {
    const { data } = await authService.login({
      email: person('user').email,
      password: 'qualquer',
    });
    expect(data).toHaveProperty('permissions');
    const saved = await authService.updateProfile({ bio: 'oi' });
    expect(saved.data).toHaveProperty('permissions');
    const list = await articleService.list({ page: '1' });
    expect(list.data.results[0].author).not.toHaveProperty('permissions');
  });
});

describe('/auth/permissions/', () => {
  it('só responde a quem gerencia permissões', async () => {
    demoDb.setSession(null);
    expect(await status(permissionService.table())).toBe(401);
    for (const role of ['user', 'editor'] as const) {
      enter(role);
      expect(await status(permissionService.table())).toBe(403);
    }
    for (const role of ['admin', 'dev'] as const) {
      enter(role);
      expect(await status(permissionService.table())).toBe(200);
    }
    set('admin', 'permissions.manage', false);
    enter('admin');
    expect(await status(permissionService.table())).toBe(403);
  });

  it('muda a célula, devolve o valor novo e guarda só o que mudou', async () => {
    enter('admin');
    const { data } = await permissionService.change({
      role: 'editor',
      permission: 'articles.edit_others',
      allowed: true,
    });
    expect(data).toEqual({
      role: 'editor',
      permission: 'articles.edit_others',
      allowed: true,
      lock_reason: null,
    });
    expect((await cell('editor', 'articles.edit_others')).allowed).toBe(true);
    expect(demoDb.state.role_permissions).toEqual({
      'editor:articles.edit_others': true,
    });
  });

  it('recusa a célula travada com o motivo', async () => {
    enter('admin');
    const res = await refusal(
      permissionService.change({
        role: 'admin',
        permission: 'metrics.view',
        allowed: false,
      }),
    );
    expect(res.status).toBe(403);
    expect(res.data.detail).toBe(
      (await cell('admin', 'metrics.view')).lock_reason,
    );
    expect(demoDb.state.role_permissions).toEqual({});
  });

  it('o admin não concede o que o dev desligou para o cargo Admin', async () => {
    enter('dev');
    await permissionService.change({
      role: 'admin',
      permission: 'articles.edit_others',
      allowed: false,
    });
    enter('admin');
    const change = {
      role: 'editor' as const,
      permission: 'articles.edit_others' as const,
      allowed: true,
    };
    expect((await refusal(permissionService.change(change))).status).toBe(403);
    // desligar pode, e a célula fica travada para quem desligou
    set('editor', 'articles.edit_others', true);
    const { data } = await permissionService.change({
      ...change,
      allowed: false,
    });
    expect(data.allowed).toBe(false);
    expect(data.lock_reason).toBeTruthy();
  });

  it('valida cargo, permissão e valor', async () => {
    enter('dev');
    const res = await refusal(
      api.patch('/api/v1/auth/permissions/', { role: 'chefe', allowed: 'x' }),
    );
    expect(res).toEqual({
      status: 400,
      data: {
        role: ['"chefe" não é uma escolha válida.'],
        permission: ['Este campo é obrigatório.'],
        allowed: ['Deve ser um valor booleano válido.'],
      },
    });
  });
});

describe('Pessoas', () => {
  it('a lista, o resumo e a ficha pedem "Ver a lista de usuários"', async () => {
    enter('editor');
    const id = person('user').id;
    const calls = () =>
      Promise.all([
        status(moderationService.listUsers()),
        status(moderationService.getUserSummary()),
        status(api.get(`/api/v1/auth/users/${id}/`)),
      ]);
    expect(await calls()).toEqual([200, 200, 200]);
    set('editor', 'users.view', false);
    expect(await calls()).toEqual([403, 403, 403]);
    set('editor', 'users.view', true);
    set('editor', 'panel.access', false);
    expect(await calls()).toEqual([403, 403, 403]);
  });

  it('o e-mail aparece e é buscado só com "Ver e-mail"', async () => {
    const { email } = person('user');
    const found = async () => {
      const { data } = await moderationService.listUsers({ search: email });
      return data.results;
    };
    enter('editor');
    expect(await found()).toEqual([]);
    set('editor', 'users.view_email', true);
    expect((await found())[0]).toMatchObject({ email });
    enter('admin');
    set('admin', 'users.view_email', false);
    expect(await found()).toEqual([]);
    const { data } = await moderationService.listUsers();
    expect(data.results[0]).not.toHaveProperty('email');
  });

  it('a contagem de suspensas sai para quem pode banir', async () => {
    enter('editor');
    set('editor', 'bans.apply', true);
    expect((await moderationService.getUserSummary()).data).toHaveProperty(
      'banned',
    );
    enter('admin');
    set('admin', 'bans.apply', false);
    expect((await moderationService.getUserSummary()).data).not.toHaveProperty(
      'banned',
    );
  });
});

describe('Banimentos', () => {
  const pending = () =>
    demoDb.state.banRequests.find((r) => r.status === 'pending')!;
  const approve = (id: string) =>
    moderationService.decideBanRequest(id, { action: 'approve' });
  const requestBy = (requesterId: string, targetId: string) => {
    const request = {
      ...pending(),
      id: crypto.randomUUID(),
      requested_by_id: requesterId,
      target_id: targetId,
    };
    demoDb.state.banRequests.push(request);
    return request;
  };

  it('ver, banir e desbanir pedem "Banir e desbanir"', async () => {
    const target = person('user');
    enter('editor');
    expect(await status(moderationService.listBans())).toBe(403);
    set('editor', 'bans.apply', true);
    expect(await status(moderationService.listBans())).toBe(200);
    const { data: ban } = await moderationService.ban({
      user_id: target.id,
      reason: 'x',
    });
    expect(target.is_banned).toBe(true);
    expect(await status(moderationService.unban(ban.id))).toBe(204);
    enter('admin');
    set('admin', 'bans.apply', false);
    expect(
      await status(moderationService.ban({ user_id: target.id, reason: 'x' })),
    ).toBe(403);
  });

  it('ninguém bane a si mesmo, nem o editor que pode banir', async () => {
    const me = enter('editor');
    set('editor', 'bans.apply', true);
    const res = await refusal(
      moderationService.ban({ user_id: me.id, reason: 'x' }),
    );
    expect(res).toEqual({
      status: 400,
      data: {
        user_id: [
          'Você não pode banir este usuário: dev é imune a todos e admin só pode ser banido por um dev.',
        ],
      },
    });
  });

  it('a busca por e-mail nos banidos pede "Ver e-mail"', async () => {
    const banned = demoDb.state.users.find((u) => u.is_banned)!;
    const found = async () =>
      (await moderationService.listBans({ search: banned.email })).data.count;
    enter('admin');
    expect(await found()).toBe(1);
    set('admin', 'users.view_email', false);
    expect(await found()).toBe(0);
  });

  it('pedir banimento depende de "Solicitar banimento"', async () => {
    enter('editor');
    set('editor', 'bans.request', false);
    expect(
      await status(
        moderationService.createBanRequest({
          target_id: person('user').id,
          reason: 'x',
        }),
      ),
    ).toBe(403);
  });

  it('quem decide vê todos os pedidos, menos os contra si', async () => {
    const editor = person('editor', 1);
    requestBy(person('admin').id, editor.id);
    demoDb.setSession(editor.id);
    const targets = async () =>
      (await moderationService.listBanRequests()).data.results.map(
        (r) => r.target.id,
      );
    expect(await targets()).toEqual([]);
    set('editor', 'bans.review', true);
    expect(await targets()).toEqual([pending().target_id]);
  });

  it('decidir pede "Decidir pedidos de banimento", e não banir', async () => {
    const { id, target_id } = pending();
    enter('admin');
    set('admin', 'bans.review', false);
    expect(await status(approve(id))).toBe(403);
    set('admin', 'bans.review', true);
    set('admin', 'bans.apply', false);
    expect(await status(approve(id))).toBe(200);
    expect(demoDb.findUser(target_id)!.is_banned).toBe(true);
  });

  it('ninguém decide o pedido contra si', async () => {
    const me = person('editor');
    const { id } = requestBy(person('admin').id, me.id);
    enter('editor');
    set('editor', 'bans.review', true);
    for (const action of ['approve', 'reject'] as const) {
      const res = await refusal(
        moderationService.decideBanRequest(id, { action }),
      );
      expect(res).toEqual({
        status: 403,
        data: {
          detail: 'Você não pode decidir um pedido de banimento contra você.',
        },
      });
    }
  });

  it('sem banir, não aprova o próprio pedido, mas pode rejeitar', async () => {
    const me = enter('editor');
    set('editor', 'bans.review', true);
    const own = requestBy(me.id, person('user').id);
    const res = await refusal(approve(own.id));
    expect(res).toEqual({
      status: 403,
      data: {
        detail:
          'Você não pode aprovar o próprio pedido sem a permissão de banir. Outra pessoa precisa aprovar.',
      },
    });
    expect(own.status).toBe('pending');
    expect(
      await status(
        moderationService.decideBanRequest(own.id, { action: 'reject' }),
      ),
    ).toBe(200);
  });

  it('pedido contra quem virou admin: só o dev aprova', async () => {
    const promoted = person('user');
    const { id } = requestBy(person('editor').id, promoted.id);
    enter('admin');
    promoted.role = 'admin';
    const res = await refusal(approve(id));
    expect(res).toEqual({
      status: 403,
      data: {
        detail:
          'Hierarquia de banimento: dev é imune; admin só pode ser banido por um dev.',
      },
    });
    expect(promoted.is_banned).toBe(false);
    enter('dev');
    expect(await status(approve(id))).toBe(200);
  });
});

describe('Matérias', () => {
  const article = (authorId: string, own: boolean, state = 'published') =>
    demoDb.state.articles.find(
      (a) => (a.author_id === authorId) === own && a.status === state,
    )!;

  it('criar pede "Criar publicações"', async () => {
    enter('editor');
    set('editor', 'articles.create', false);
    const res = await refusal(
      articleService.create({ title: 'x', excerpt: 'x', body: 'x' }),
    );
    expect(res).toEqual({ status: 403, data: { detail: FORBIDDEN } });
  });

  it('a própria e a dos outros têm permissões separadas', async () => {
    const me = enter('editor');
    const own = article(me.id, true).slug;
    const other = article(me.id, false).slug;
    const edit = (slug: string) =>
      status(articleService.update(slug, { title: 'Novo título' }));

    expect([await edit(own), await edit(other)]).toEqual([200, 403]);
    set('editor', 'articles.manage_own', false);
    set('editor', 'articles.edit_others', true);
    expect([await edit(own), await edit(other)]).toEqual([403, 200]);
    // editar a dos outros não deixa excluir
    expect(await status(articleService.remove(other))).toBe(403);
    set('editor', 'articles.delete_others', true);
    expect(await status(articleService.remove(other))).toBe(204);
  });

  it('"Aprovar alterações e destaques" muda só o destaque, em matéria de qualquer pessoa', async () => {
    const me = enter('editor');
    const other = article(me.id, false);
    const edit = (fields: Parameters<typeof articleService.update>[1]) =>
      status(articleService.update(other.slug, fields));

    expect(await edit({ is_featured: true })).toBe(403);
    set('editor', 'articles.review', true);
    expect(await edit({ is_featured: true, version: 1 })).toBe(200);
    expect(other.is_featured).toBe(true);
    expect(await edit({ is_featured: false, title: 'Novo título' })).toBe(403);
    expect(await edit({ version: 1 })).toBe(403);
  });

  it('sem a permissão o destaque é ignorado, e a resposta diz como ficou', async () => {
    const me = enter('editor');
    const mine = article(me.id, true);
    const before = mine.is_featured;
    const { data } = await articleService.update(mine.slug, {
      title: 'Novo título',
      is_featured: !before,
    });
    expect([data.is_featured, mine.is_featured]).toEqual([before, before]);
    const created = await articleService.create({
      title: 'Ideia',
      is_featured: true,
    });
    expect(created.data.is_featured).toBe(false);
  });

  it('rascunhos: quem cria vê todos; quem só gerencia os próprios, os seus', async () => {
    const me = enter('editor');
    const mine = article(me.id, true);
    const foreign = article(me.id, false);
    mine.status = 'draft';
    foreign.status = 'draft';
    const open = async () => [
      await status(articleService.get(mine.slug)),
      await status(articleService.get(foreign.slug)),
    ];
    const drafts = async () =>
      (await articleService.list({ status: 'draft' })).data.results.map(
        (a) => a.slug,
      );

    expect(await open()).toEqual([200, 200]);
    set('editor', 'articles.create', false);
    expect(await open()).toEqual([200, 404]);
    expect(await drafts()).toContain(mine.slug);
    expect(await drafts()).not.toContain(foreign.slug);
    set('editor', 'articles.manage_own', false);
    expect(await open()).toEqual([404, 404]);
    expect(await drafts()).toEqual([]);
  });

  it('o resumo abre com qualquer permissão de publicações e conta o que a pessoa vê', async () => {
    expect(await status(articleService.summary())).toBe(401);
    enter('user');
    expect(await status(articleService.summary())).toBe(403);

    const me = enter('editor');
    article(me.id, true).status = 'draft';
    article(me.id, false).status = 'draft';
    const codes = [
      'articles.create',
      'articles.manage_own',
      'articles.edit_others',
      'articles.delete_others',
      'articles.review',
    ] as const;
    const only = (code?: PermissionCode) =>
      codes.forEach((c) => set('editor', c, c === code));
    const drafts = async () => (await articleService.summary()).data.draft;
    const all = demoDb.state.articles.filter((a) => a.status === 'draft');
    const own = all.filter((a) => a.author_id === me.id);

    only('articles.create');
    expect(await drafts()).toBe(all.length);
    only('articles.manage_own');
    expect(await drafts()).toBe(own.length);
    only('articles.edit_others');
    expect(await drafts()).toBe(0);
    only('articles.delete_others');
    expect(await drafts()).toBe(0);
    // quem decide precisa abrir o que vai decidir
    only('articles.review');
    expect(await drafts()).toBe(all.length);
    only();
    expect(await status(articleService.summary())).toBe(403);
  });
});

describe('Comentários e métricas', () => {
  it('comentar e curtir pedem "Comentar e curtir"', async () => {
    const comment = demoDb.state.comments.find((c) => !c.is_deleted)!;
    const { slug } = demoDb.state.articles.find((a) => a.is_featured)!;
    enter('user');
    set('user', 'comments.create', false);
    expect(await status(commentService.add(slug, 'oi'))).toBe(403);
    expect(await status(commentService.toggleLike(comment.id))).toBe(403);
  });

  it('excluir o dos outros pede permissão; o próprio, sempre pode', async () => {
    const me = enter('editor');
    const [first, second] = demoDb.state.comments.filter((c) => !c.is_deleted);
    first.author_id = person('user').id;
    second.author_id = me.id;
    expect(await status(commentService.remove(first.id))).toBe(403);
    expect(await status(commentService.remove(second.id))).toBe(204);
    set('editor', 'comments.delete_others', true);
    expect(await status(commentService.remove(first.id))).toBe(204);
  });

  it('métricas pedem "Ver métricas"', async () => {
    enter('editor');
    expect(await status(metricsService.get('week'))).toBe(403);
    set('editor', 'metrics.view', true);
    expect(await status(metricsService.get('week'))).toBe(200);
    enter('admin');
    set('admin', 'metrics.view', false);
    expect(await status(metricsService.get('week'))).toBe(403);
  });
});
