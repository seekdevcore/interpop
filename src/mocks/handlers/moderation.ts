/**
 * Demo: `/api/v1/moderation/*` (backend/apps/moderation/{views,serializers,
 * services}.py). Cada rota pede a sua permissão. A hierarquia vai pelo cargo,
 * como no backend: dev é imune; admin só é banido/desbanido por dev; ninguém
 * bane a si mesmo.
 */
import { demoDb } from '@/mocks/demo/db';
import type { DemoBan, DemoUser } from '@/mocks/demo/fixtures';
import {
  authenticate,
  charField,
  detail,
  errorBag,
  json,
  matchesSearch,
  MSG,
  noContent,
  paginate,
  readBody,
  route,
  str,
  type Body,
  type ErrorBag,
} from '@/mocks/demo/http';
import { banOut, banRequestOut } from '@/mocks/demo/serializers';

type Dated = { id: string; created_at: string };
const byCreatedDesc = (a: Dated, b: Dated) =>
  b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);

/**
 * `PrimaryKeyRelatedField(queryset=User.filter(role__in=roles,
 * is_banned=False))`: fora do queryset → "Pk inválido".
 */
function userPkField(
  bag: ErrorBag,
  body: Body,
  name: string,
  roles: DemoUser['role'][],
) {
  const raw = body[name];
  if (raw === undefined || raw === null || raw === '') {
    bag.add(name, raw === undefined ? MSG.required : MSG.null);
    return undefined;
  }
  const id = String(raw);
  const user = demoDb.state.users.find(
    (u) => u.id === id && roles.includes(u.role) && !u.is_banned,
  );
  if (!user) {
    bag.add(name, MSG.invalidPk(id));
    return undefined;
  }
  return user;
}

/** `is_within_reach_of`: a hierarquia, sem olhar a permissão. */
const withinReach = (target: DemoUser, actor: DemoUser) =>
  target.id !== actor.id &&
  target.role !== 'dev' &&
  (target.role !== 'admin' || actor.role === 'dev');

/** `_person_search`: quem não vê e-mail não busca por ele (U11). */
const matchesPerson = (request: Request, viewer: DemoUser, id: string) => {
  const u = demoDb.findUser(id);
  return matchesSearch(request, [
    ...(demoDb.can(viewer, 'users.view_email') ? [u?.email] : []),
    u?.username,
    u?.first_name,
    u?.last_name,
  ]);
};

/** services.ban_user: reativa a linha de ban do usuário ou cria uma. */
function banUser(
  target: DemoUser,
  actor: DemoUser,
  reason: string,
  trigger: string,
  expiresAt: string | null,
) {
  const { bans } = demoDb.state;
  const now = demoDb.nowIso();
  let ban = bans.find((b) => b.user_id === target.id);
  if (ban) {
    Object.assign(ban, {
      banned_by_id: actor.id,
      reason,
      trigger_message: trigger,
      expires_at: expiresAt,
      is_active: true,
      unbanned_by_id: null,
      unbanned_at: null,
      created_at: now,
    } satisfies Partial<DemoBan>);
  } else {
    ban = {
      id: crypto.randomUUID(),
      user_id: target.id,
      banned_by_id: actor.id,
      unbanned_by_id: null,
      reason,
      trigger_message: trigger,
      created_at: now,
      expires_at: expiresAt,
      is_active: true,
      unbanned_at: null,
    };
    bans.push(ban);
  }
  target.is_banned = true;
  return ban;
}

const REQUEST_STATUS_LABEL = {
  pending: 'pendente',
  approved: 'aprovada',
  rejected: 'rejeitada',
} as const;

export const moderationHandlers = [
  route('get', '/moderation/bans/', ({ request }) => {
    const auth = authenticate({ needs: 'bans.apply' });
    if (auth.error) return auth.error;
    const items = demoDb.state.bans
      .filter((b) => b.is_active)
      .filter((b) => matchesPerson(request, auth.user, b.user_id))
      .sort(byCreatedDesc);
    const page = paginate(request, items);
    if (page.error) return page.error;
    return json({
      ...page.body,
      results: page.body.results.map((b) => banOut(demoDb, b)),
    });
  }),

  route('post', '/moderation/bans/', async ({ request }) => {
    const auth = authenticate({ needs: 'bans.apply' });
    if (auth.error) return auth.error;
    const actor = auth.user;
    const body = await readBody(request);
    const bag = errorBag();
    const roles: DemoUser['role'][] =
      actor.role === 'dev' ? ['user', 'editor', 'admin'] : ['user', 'editor'];
    const target = userPkField(bag, body, 'user_id', roles);
    if (target && !withinReach(target, actor))
      bag.add(
        'user_id',
        'Você não pode banir este usuário: dev é imune a todos e admin só pode ser banido por um dev.',
      );
    const reason = charField(bag, body, 'reason');
    const trigger = charField(bag, body, 'trigger_message', {
      required: false,
      allowBlank: true,
    });
    if (bag.has()) return bag.response();
    const ban = banUser(
      target!,
      actor,
      reason!,
      trigger ?? '',
      str(body.expires_at) || null,
    );
    return json(banOut(demoDb, ban), 201);
  }),

  route<{ id: string }>('delete', '/moderation/bans/:id/', ({ params }) => {
    const auth = authenticate({ needs: 'bans.apply' });
    if (auth.error) return auth.error;
    const ban = demoDb.state.bans.find(
      (b) => b.id === params.id && b.is_active,
    );
    if (!ban) return detail(MSG.notFound('Ban'), 404);
    const target = demoDb.findUser(ban.user_id);
    if (target && !withinReach(target, auth.user))
      return detail('Hierarquia: apenas um dev pode desbanir um admin.', 403);
    ban.is_active = false;
    ban.unbanned_by_id = auth.user.id;
    ban.unbanned_at = demoDb.nowIso();
    if (target) target.is_banned = false;
    return noContent();
  }),

  route('get', '/moderation/ban-requests/', ({ request }) => {
    const auth = authenticate();
    if (auth.error) return auth.error;
    const reviews = demoDb.can(auth.user, 'bans.review');
    const status = new URL(request.url).searchParams.get('status');
    const items = demoDb.state.banRequests
      .filter((r) =>
        reviews
          ? r.target_id !== auth.user.id
          : r.requested_by_id === auth.user.id,
      )
      .filter((r) => !status || r.status === status)
      .filter((r) => matchesPerson(request, auth.user, r.target_id))
      .sort(byCreatedDesc);
    const page = paginate(request, items);
    if (page.error) return page.error;
    return json({
      ...page.body,
      results: page.body.results.map((r) => banRequestOut(demoDb, r)),
    });
  }),

  route('post', '/moderation/ban-requests/', async ({ request }) => {
    const auth = authenticate({ needs: 'bans.request' });
    if (auth.error) return auth.error;
    const body = await readBody(request);
    const bag = errorBag();
    const target = userPkField(bag, body, 'target_id', ['user', 'editor']);
    if (
      target &&
      demoDb.state.banRequests.some(
        (r) => r.target_id === target.id && r.status === 'pending',
      )
    )
      bag.add('target_id', 'Já existe solicitação pendente para este usuário.');
    const reason = charField(bag, body, 'reason');
    const trigger = charField(bag, body, 'trigger_message', {
      required: false,
      allowBlank: true,
    });
    if (bag.has()) return bag.response();
    const req = {
      id: crypto.randomUUID(),
      target_id: target!.id,
      requested_by_id: auth.user.id,
      reason: reason!,
      trigger_message: trigger ?? '',
      status: 'pending' as const,
      decided_by_id: null,
      decided_at: null,
      decision_note: '',
      created_at: demoDb.nowIso(),
    };
    demoDb.state.banRequests.push(req);
    return json(banRequestOut(demoDb, req), 201);
  }),

  route<{ id: string }>(
    'post',
    '/moderation/ban-requests/:id/decide/',
    async ({ params, request }) => {
      const auth = authenticate({ needs: 'bans.review' });
      if (auth.error) return auth.error;
      const req = demoDb.state.banRequests.find((r) => r.id === params.id);
      if (!req) return detail('Solicitação não encontrada.', 404);
      if (req.status !== 'pending')
        return detail(
          `Solicitação já ${REQUEST_STATUS_LABEL[req.status]}.`,
          400,
        );
      const body = await readBody(request);
      const action = str(body.action);
      if (action !== 'approve' && action !== 'reject')
        return detail("action deve ser 'approve' ou 'reject'.", 400);
      if (req.target_id === auth.user.id)
        return detail(
          'Você não pode decidir um pedido de banimento contra você.',
          403,
        );
      if (action === 'approve') {
        if (
          req.requested_by_id === auth.user.id &&
          !demoDb.can(auth.user, 'bans.apply')
        )
          return detail(
            'Você não pode aprovar o próprio pedido sem a permissão de banir. Outra pessoa precisa aprovar.',
            403,
          );
        const target = demoDb.findUser(req.target_id);
        if (target && !withinReach(target, auth.user))
          return detail(
            'Hierarquia de banimento: dev é imune; admin só pode ser banido por um dev.',
            403,
          );
        if (target)
          banUser(target, auth.user, req.reason, req.trigger_message, null);
      }
      req.status = action === 'approve' ? 'approved' : 'rejected';
      req.decided_by_id = auth.user.id;
      req.decided_at = demoDb.nowIso();
      req.decision_note = str(body.decision_note) ?? '';
      return json(banRequestOut(demoDb, req));
    },
  ),
];
