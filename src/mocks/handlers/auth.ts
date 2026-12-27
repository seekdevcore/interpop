/**
 * Demo: `/api/v1/auth/*` (backend/apps/users/{views,serializers}.py).
 *
 * Desvios conscientes do backend, só no demo:
 * - qualquer senha entra em qualquer conta (o designer não precisa decorar);
 * - troca de senha aceita qualquer senha atual não vazia;
 * - redefinição aceita qualquer UUID como token (não há e-mail para receber).
 *
 * A equipe (dev, admin, editor) tem 2FA obrigatória (ADR-049): depois da
 * senha, o login devolve o desafio em vez da sessão. As rotas do 2FA e os
 * desvios do demo nelas estão em `mfa.ts`.
 *
 * Entrar com Google (ADR-048, Fatia 3b), com mais três desvios:
 * - o demo não fala com o Google: lê o payload do ID token sem verificar a
 *   assinatura, o `aud` nem a validade (o backend verifica tudo com
 *   google-auth). Exige `sub`, `email` e `email_verified: true`;
 * - o `link_token` é JSON em base64, sem assinatura (o backend assina com
 *   `django.core.signing`); vale 10 minutos, como lá;
 * - ligar aceita qualquer senha não vazia, como o login do demo.
 */
import { demoDb } from '@/mocks/demo/db';
import type { DemoUser } from '@/mocks/demo/fixtures';
import {
  authenticate,
  bool,
  charField,
  detail,
  emailField,
  errorBag,
  fieldErrors,
  fileUrl,
  json,
  matchesSearch,
  MSG,
  paginate,
  passwordErrors,
  readBody,
  route,
  uuidField,
  type ErrorBag,
} from '@/mocks/demo/http';
import {
  cellFor,
  cellKey,
  changeRefusal,
  isPermission,
  isRole,
  permissionTable,
} from '@/mocks/demo/permissions';
import { meUser, panelUser } from '@/mocks/demo/serializers';
import { loginChallenge, openSession } from './mfa';

const USERNAME_RE = /^[A-Za-z0-9_.-]+$/;

// Mesmas frases de backend/apps/users/google_signin.py.
const GOOGLE_NEUTRAL = 'Não foi possível entrar com o Google. Tente de novo.';
const LINK_NEUTRAL =
  'Não foi possível ligar a conta. Entre com o Google de novo.';
const LINK_EXPIRED = {
  code: 'link_expired',
  detail: 'O tempo para ligar a conta acabou. Entre com o Google de novo.',
};
const LINK_TTL_MS = 10 * 60 * 1000;

interface GoogleIdentity {
  sub: string;
  email: string;
  given: string;
  family: string;
  name: string;
}

function base64UrlJson(part: string): unknown {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** O payload do ID token, sem verificar (ver o cabeçalho). */
function readGoogleCredential(credential: unknown): GoogleIdentity | null {
  if (typeof credential !== 'string') return null;
  const parts = credential.split('.');
  if (parts.length !== 3) return null;
  let claims: Record<string, unknown>;
  try {
    claims = base64UrlJson(parts[1]) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!claims || typeof claims !== 'object') return null;
  if (claims.email_verified !== true) return null;
  const sub = text(claims.sub);
  const email = text(claims.email).toLowerCase();
  if (!sub || !email.includes('@')) return null;
  return {
    sub,
    email,
    given: text(claims.given_name),
    family: text(claims.family_name),
    name: text(claims.name),
  };
}

/** `generate_username`: nome em ASCII + sufixo aleatório, nunca o e-mail. */
function googleUsername(identity: GoogleIdentity): string {
  const full = `${identity.given} ${identity.family}`.trim() || identity.name;
  const base =
    full
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/'/g, '')
      .replace(/[^a-z0-9_]+/g, '.')
      .replace(/\.{2,}/g, '.')
      .replace(/^\.|\.$/g, '')
      .slice(0, 30)
      .replace(/\.$/, '') || 'leitor';
  const taken = (name: string) =>
    demoDb.state.users.some((u) => u.username.toLowerCase() === name);
  for (;;) {
    const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 4);
    const candidate = `${base}.${suffix}`;
    if (!taken(candidate)) return candidate;
  }
}

interface LinkPayload {
  uid: string;
  sub: string;
  email: string;
  exp: number;
}

function makeLinkToken(user: DemoUser, identity: GoogleIdentity): string {
  const payload: LinkPayload = {
    uid: user.id,
    sub: identity.sub,
    email: user.email.toLowerCase(),
    exp: demoDb.now() + LINK_TTL_MS,
  };
  return btoa(JSON.stringify(payload));
}

function readLinkToken(token: unknown): LinkPayload | null {
  if (typeof token !== 'string') return null;
  try {
    const p = JSON.parse(atob(token)) as Partial<LinkPayload>;
    if (
      typeof p.uid !== 'string' ||
      typeof p.sub !== 'string' ||
      typeof p.email !== 'string' ||
      typeof p.exp !== 'number' ||
      p.exp < demoDb.now()
    )
      return null;
    return p as LinkPayload;
  } catch {
    return null;
  }
}

const subTaken = (sub: string) =>
  demoDb.state.users.some((u) => u.google_sub === sub);

/** `_validate_username` (roda depois dos validadores de campo). */
function validateUsername(bag: ErrorBag, username: string, selfId?: string) {
  if (!USERNAME_RE.test(username)) {
    bag.add(
      'username',
      'Use apenas letras, números, ponto, hífen ou underline (sem espaços).',
    );
    return;
  }
  const taken = demoDb.state.users.some(
    (u) =>
      u.id !== selfId && u.username.toLowerCase() === username.toLowerCase(),
  );
  if (taken) bag.add('username', 'Este nome de usuário já está em uso.');
}

/** `CharField(min_length=8)` + `validate_password` num campo de senha nova. */
function newPassword(
  bag: ErrorBag,
  body: Record<string, unknown>,
  name: string,
) {
  const value = charField(bag, body, name, { minLength: 8 });
  return value;
}

export const authHandlers = [
  route('post', '/auth/login/', async ({ request }) => {
    const body = await readBody(request);
    const bag = errorBag();
    const email = emailField(bag, body, 'email');
    charField(bag, body, 'password');
    // `remember` ("Lembrar de mim"): o backend escolhe entre cookie de 30
    // dias e cookie de sessão. O demo não tem cookie: aceita e ignora.
    if (bag.has()) return bag.response();
    const user = demoDb.findUserByEmail(email!);
    // authenticate() do Django devolve None para inativo → mesma mensagem
    if (!user || !user.is_active)
      return fieldErrors({ non_field_errors: ['E-mail ou senha inválidos.'] });
    if (user.is_banned)
      return fieldErrors({ non_field_errors: ['Conta suspensa.'] });
    const challenge = loginChallenge(user);
    if (challenge) return challenge;
    openSession(user);
    return json(meUser(demoDb, user));
  }),

  route('post', '/auth/logout/', () => {
    const auth = authenticate({ allowBanned: true });
    if (auth.error) return auth.error;
    demoDb.setSession(null);
    return json({ detail: 'Logout realizado.' });
  }),

  route('post', '/auth/refresh/', () =>
    demoDb.currentUser()
      ? new Response(null, { status: 200 })
      : detail('Token de atualização inválido ou ausente.', 401),
  ),

  route('post', '/auth/register/', async ({ request }) => {
    const body = await readBody(request);
    const bag = errorBag();
    const { users } = demoDb.state;

    const email = emailField(bag, body, 'email');
    if (email !== undefined) {
      // UniqueValidator (exato) antes de validate_email (iexact)
      if (users.some((u) => u.email === email))
        bag.add('email', 'user com este email já existe.');
      else if (users.some((u) => u.email.toLowerCase() === email.toLowerCase()))
        bag.add('email', 'Este e-mail já está em uso.');
    }
    const username = charField(bag, body, 'username', { maxLength: 150 });
    if (username !== undefined) {
      if (users.some((u) => u.username === username))
        bag.add('username', 'user com este username já existe.');
      else validateUsername(bag, username);
    }
    const first_name = charField(bag, body, 'first_name', { maxLength: 150 });
    const last_name = charField(bag, body, 'last_name', { maxLength: 150 });
    const password = newPassword(bag, body, 'password');
    const password2 = charField(bag, body, 'password2');
    if (bag.has()) return bag.response();

    if (password !== password2)
      return fieldErrors({ password2: ['As senhas não coincidem.'] });
    const weak = passwordErrors(password!);
    if (weak.length) return fieldErrors({ password: weak });

    const now = demoDb.nowIso();
    const user: DemoUser = {
      id: crypto.randomUUID(),
      email: email!.toLowerCase(),
      username: username!,
      first_name: first_name!,
      last_name: last_name!,
      role: 'user',
      bio: '',
      avatar: null,
      date_joined: now,
      last_login: now,
      updated_at: now,
      is_active: true,
      is_banned: false,
    };
    users.push(user);
    demoDb.setSession(user.id);
    return json(meUser(demoDb, user), 201);
  }),

  route('post', '/auth/google/', async ({ request }) => {
    const body = await readBody(request);
    const identity = readGoogleCredential(body.credential);
    if (!identity) return detail(GOOGLE_NEUTRAL, 400);
    const { users } = demoDb.state;

    const bySub = users.find((u) => u.google_sub === identity.sub);
    const user = bySub ?? demoDb.findUserByEmail(identity.email);
    if (!user) {
      const now = demoDb.nowIso();
      const created: DemoUser = {
        id: crypto.randomUUID(),
        email: identity.email,
        username: googleUsername(identity),
        first_name: identity.given.slice(0, 150),
        last_name: identity.family.slice(0, 150),
        role: 'user',
        bio: '',
        avatar: null,
        date_joined: now,
        last_login: now,
        updated_at: now,
        is_active: true,
        is_banned: false,
        google_sub: identity.sub,
      };
      users.push(created);
      demoDb.setSession(created.id);
      return json(meUser(demoDb, created), 201);
    }

    if (!user.is_active) return detail(GOOGLE_NEUTRAL, 400);
    if (user.is_banned) return detail('Conta suspensa.', 400);
    if (user.google_sub === identity.sub) {
      const challenge = loginChallenge(user);
      if (challenge) return challenge;
      openSession(user);
      return json(meUser(demoDb, user));
    }
    if (user.google_sub) return detail(GOOGLE_NEUTRAL, 400);
    return json(
      {
        code: 'link_required',
        email: user.email,
        link_token: makeLinkToken(user, identity),
      },
      409,
    );
  }),

  route('post', '/auth/google/link/', async ({ request }) => {
    const body = await readBody(request);
    if (typeof body.password !== 'string' || !body.password)
      return detail('Digite a sua senha.', 400);
    const payload = readLinkToken(body.link_token);
    if (!payload) return json(LINK_EXPIRED, 400);
    const user = demoDb.state.users.find((u) => u.id === payload.uid);
    if (
      !user ||
      user.email.toLowerCase() !== payload.email ||
      user.google_sub ||
      subTaken(payload.sub)
    )
      return detail(LINK_NEUTRAL, 400);
    // O demo aceita qualquer senha (cabeçalho); o authenticate do Django
    // recusa conta inativa com a mesma mensagem da senha errada.
    if (!user.is_active) return detail('Senha incorreta.', 400);
    if (user.is_banned) return detail('Conta suspensa.', 400);
    user.google_sub = payload.sub;
    const challenge = loginChallenge(user);
    if (challenge) return challenge;
    openSession(user);
    return json(meUser(demoDb, user));
  }),

  route('get', '/auth/me/', () => {
    const auth = authenticate({ allowBanned: true });
    if (auth.error) return auth.error;
    return json(meUser(demoDb, auth.user));
  }),

  route('patch', '/auth/me/', async ({ request }) => {
    const auth = authenticate({ allowBanned: true });
    if (auth.error) return auth.error;
    const { user } = auth;
    const body = await readBody(request);
    const bag = errorBag();
    const opt = { required: false, maxLength: 150 };

    const username = charField(bag, body, 'username', opt);
    if (username !== undefined) validateUsername(bag, username, user.id);
    const first_name = charField(bag, body, 'first_name', opt);
    const last_name = charField(bag, body, 'last_name', opt);
    const bio = charField(bag, body, 'bio', {
      required: false,
      allowBlank: true,
    });
    if (bag.has()) return bag.response();

    if (username !== undefined) user.username = username;
    if (first_name !== undefined) user.first_name = first_name;
    if (last_name !== undefined) user.last_name = last_name;
    if (bio !== undefined) user.bio = bio;
    const avatar = fileUrl(body.avatar);
    if (avatar) user.avatar = avatar;
    user.updated_at = demoDb.nowIso();
    return json(meUser(demoDb, user));
  }),

  route('post', '/auth/me/password/', async ({ request }) => {
    const auth = authenticate({ allowBanned: true });
    if (auth.error) return auth.error;
    const body = await readBody(request);
    const bag = errorBag();
    charField(bag, body, 'old_password');
    const next = newPassword(bag, body, 'new_password');
    if (bag.has()) return bag.response();
    const weak = passwordErrors(next!);
    if (weak.length) return fieldErrors({ new_password: weak });
    // backend troca a senha e derruba os cookies: precisa logar de novo
    demoDb.setSession(null);
    return json({ detail: 'Senha alterada com sucesso.' });
  }),

  route('post', '/auth/password-reset/', async ({ request }) => {
    const body = await readBody(request);
    const bag = errorBag();
    emailField(bag, body, 'email');
    if (bag.has()) return bag.response();
    return json({
      detail: 'Se o e-mail existir, você receberá as instruções em instantes.',
    });
  }),

  route('post', '/auth/password-reset/confirm/', async ({ request }) => {
    const body = await readBody(request);
    const bag = errorBag();
    uuidField(bag, body, 'token');
    const next = newPassword(bag, body, 'new_password');
    if (bag.has()) return bag.response();
    const weak = passwordErrors(next!);
    if (weak.length) return fieldErrors({ new_password: weak });
    return json({ detail: 'Senha redefinida com sucesso.' });
  }),

  route('get', '/auth/users/', ({ request }) => {
    const auth = authenticate({ needs: 'users.view' });
    if (auth.error) return auth.error;
    const seesEmail = demoDb.can(auth.user, 'users.view_email');
    const p = new URL(request.url).searchParams;
    const role = p.get('role');
    const flags = (['is_active', 'is_banned'] as const).filter(
      (k) => p.get(k) !== null && p.get(k) !== '',
    );
    const items = demoDb.state.users
      .filter((u) => !role || u.role === role)
      .filter((u) => flags.every((k) => u[k] === bool(p.get(k))))
      .filter((u) =>
        matchesSearch(request, [
          // quem não vê e-mail não busca por ele (U11)
          ...(seesEmail ? [u.email] : []),
          u.username,
          u.first_name,
          u.last_name,
        ]),
      )
      .sort(
        (a, b) =>
          b.date_joined.localeCompare(a.date_joined) ||
          a.id.localeCompare(b.id),
      );
    const page = paginate(request, items);
    if (page.error) return page.error;
    return json({
      ...page.body,
      results: page.body.results.map((u) => panelUser(demoDb, u, auth.user)),
    });
  }),

  // Antes de `/auth/users/:id/`, que também casaria com "summary".
  route('get', '/auth/users/summary/', () => {
    const auth = authenticate({ needs: 'users.view' });
    if (auth.error) return auth.error;
    const { users } = demoDb.state;
    const banned = users.filter((u) => u.is_banned).length;
    return json({
      total: users.length,
      active: users.length - banned,
      staff: users.filter((u) => u.role === 'dev' || u.role === 'admin').length,
      ...(demoDb.can(auth.user, 'bans.apply') && { banned }),
    });
  }),

  route<{ id: string }>('get', '/auth/users/:id/', ({ params }) => {
    const auth = authenticate({ needs: 'users.view' });
    if (auth.error) return auth.error;
    const user = demoDb.findUser(params.id);
    if (!user) return detail(MSG.notFound('User'), 404);
    return json(panelUser(demoDb, user, auth.user));
  }),

  // "Papéis e permissões" (ADR-054).
  route('get', '/auth/permissions/', () => {
    const auth = authenticate({ needs: 'permissions.manage' });
    if (auth.error) return auth.error;
    return json(permissionTable(demoDb.state.role_permissions, auth.user));
  }),

  route('patch', '/auth/permissions/', async ({ request }) => {
    const auth = authenticate({ needs: 'permissions.manage' });
    if (auth.error) return auth.error;
    const body = await readBody(request);
    const { role, permission, allowed } = body;
    const bag = errorBag();
    const check = (name: string, valid: boolean, message: string) => {
      const value = body[name];
      if (value === undefined) bag.add(name, MSG.required);
      else if (value === null) bag.add(name, MSG.null);
      else if (!valid) bag.add(name, message);
    };
    check('role', isRole(role), MSG.invalidChoice(String(role)));
    check(
      'permission',
      isPermission(permission),
      MSG.invalidChoice(String(permission)),
    );
    check('allowed', typeof allowed === 'boolean', MSG.invalidBoolean);
    if (
      bag.has() ||
      !isRole(role) ||
      !isPermission(permission) ||
      typeof allowed !== 'boolean'
    )
      return bag.response();
    const changed = demoDb.state.role_permissions;
    const refusal = changeRefusal(
      changed,
      auth.user,
      role,
      permission,
      allowed,
    );
    if (refusal) return detail(refusal, 403);
    // só guarda o que muda, como o backend
    if (cellFor(changed, auth.user, role, permission).allowed !== allowed)
      changed[cellKey(role, permission)] = allowed;
    return json({
      role,
      permission,
      ...cellFor(changed, auth.user, role, permission),
    });
  }),
];
