/**
 * Demo: verificação em duas etapas (ADR-049, "Contrato da API (fixado pelo
 * front)"). Responde no formato do contrato, para o front rodar inteiro
 * antes da Fatia A (backend).
 *
 * Desvios conscientes do backend, só no demo:
 * - qualquer código de 6 dígitos vale, menos 000000 (o designer não precisa
 *   de app autenticador); 000000 serve para ver a mensagem de erro;
 * - o QR é um desenho com cara de QR, marcado "DEMO", e não abre nada no
 *   celular; a chave e o link otpauth:// também são de mentira;
 * - os `mfa_token` do login ficam só na memória da aba: recarregar a página
 *   no meio da segunda etapa volta para a senha, como um token vencido;
 * - o painel do demo troca de conta sem passar pelo 2FA (atalho de designer).
 */
import { demoDb } from '@/mocks/demo/db';
import type { DemoUser } from '@/mocks/demo/fixtures';
import {
  authenticate,
  charField,
  detail,
  errorBag,
  fieldErrors,
  json,
  noContent,
  readBody,
  route,
  type Body,
} from '@/mocks/demo/http';
import { meUser, mfaRequired } from '@/mocks/demo/serializers';

const TOKEN_TTL_MS = 5 * 60 * 1000;
const MAX_FAILURES = 5;
const RECOVERY_COUNT = 10;
const BAD_CODE = { code: ['Código inválido.'] };
const MSG_TOKEN =
  'O código expirou ou houve tentativas demais. Entre com a senha de novo.';
const MSG_JA_ATIVA = 'A verificação em duas etapas já está ativada.';
const MSG_DESATIVADA = 'A verificação em duas etapas não está ativada.';
const MSG_SEM_QR = 'Comece a ativação de novo: o QR não foi gerado.';
const MSG_OBRIGATORIA =
  'A verificação em duas etapas é obrigatória para o seu cargo.';

/** `verify`: já tem app, falta o código. `setup`: equipe sem app. */
type Kind = 'verify' | 'setup';
interface Pending {
  userId: string;
  kind: Kind;
  expires: number;
  failures: number;
}
const pending = new Map<string, Pending>();

/** O login passou da senha: grava o "cookie" e marca o último acesso. */
export function openSession(user: DemoUser) {
  user.last_login = demoDb.nowIso();
  demoDb.setSession(user.id);
}

/**
 * Depois da senha certa: devolve o desafio do 2FA (sem sessão) ou `null`,
 * quando a conta entra direto.
 */
export function loginChallenge(user: DemoUser): Response | null {
  const kind: Kind | null = user.mfa_confirmed_at
    ? 'verify'
    : mfaRequired(user)
      ? 'setup'
      : null;
  if (!kind) return null;
  const mfa_token = crypto.randomUUID();
  pending.set(mfa_token, {
    userId: user.id,
    kind,
    expires: demoDb.now() + TOKEN_TTL_MS,
    failures: 0,
  });
  return json(
    kind === 'verify'
      ? { mfa_required: true, mfa_token }
      : { mfa_setup_required: true, mfa_token },
  );
}

type Who =
  | { error: Response }
  | { error?: undefined; user: DemoUser; token?: string };

/** O `mfa_token` do corpo, se ainda vale para esta etapa. */
function fromToken(raw: unknown, kind: Kind): Who {
  const token = typeof raw === 'string' ? raw : '';
  const entry = pending.get(token);
  const user = entry ? demoDb.findUser(entry.userId) : null;
  const ok =
    entry &&
    entry.kind === kind &&
    entry.expires > demoDb.now() &&
    user?.is_active &&
    !user.is_banned;
  if (!ok || !user) {
    pending.delete(token);
    return { error: detail(MSG_TOKEN, 401) };
  }
  return { user, token };
}

/** Ativação: pelo token do cadastro forçado ou pela sessão do /perfil. */
function whoActivates(body: Body): Who {
  return body.mfa_token !== undefined
    ? fromToken(body.mfa_token, 'setup')
    : authenticate();
}

/** 400 de código errado; com token, o 5º erro já é 401 e mata o token. */
function badCode(token?: string) {
  const entry = token ? pending.get(token) : undefined;
  if (!token || !entry) return fieldErrors(BAD_CODE);
  entry.failures += 1;
  if (entry.failures < MAX_FAILURES) return fieldErrors(BAD_CODE);
  pending.delete(token);
  return detail(MSG_TOKEN, 401);
}

const normalize = (raw: unknown) =>
  String(raw ?? '')
    .replace(/[\s-]+/g, '')
    .toLowerCase();

const isTotp = (code: string) => /^\d{6}$/.test(code) && code !== '000000';

/** TOTP ou código de recuperação; o de recuperação é gasto ao entrar. */
function acceptCode(user: DemoUser, code: string) {
  if (isTotp(code)) return true;
  const codes = user.mfa_recovery_codes ?? [];
  const i = codes.indexOf(code);
  if (i === -1) return false;
  codes.splice(i, 1);
  return true;
}

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
function randomBase32(length: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => BASE32[b % 32]).join('');
}

function newRecoveryCodes(user: DemoUser) {
  const codes = Array.from({ length: RECOVERY_COUNT }, () => randomBase32(8));
  user.mfa_recovery_codes = [...codes];
  return codes;
}

/**
 * Desenho de 25×25 módulos com os três "olhos" de um QR e o miolo marcado
 * "DEMO". Não é um QR de verdade: o demo não tem segredo para guardar.
 */
function demoQrSvg(seed: string) {
  const n = 25;
  const q = 4;
  const size = n + 2 * q;
  let h = 1;
  for (const c of seed) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  const next = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    return h;
  };
  const inEye = (x: number, y: number) =>
    (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
  const inLabel = (x: number, y: number) =>
    x >= 7 && x <= 17 && y >= 10 && y <= 14;

  const eye = (x: number, y: number) =>
    `M${x + q} ${y + q}h7v7h-7z` +
    `M${x + q + 1} ${y + q + 1}h5v5h-5z` +
    `M${x + q + 2} ${y + q + 2}h3v3h-3z`;
  let d = eye(0, 0) + eye(n - 7, 0) + eye(0, n - 7);
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      if (inEye(x, y) || inLabel(x, y)) continue;
      if (next() % 2) d += `M${x + q} ${y + q}h1v1h-1z`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="#fff"/>` +
    `<path fill="#111" fill-rule="evenodd" d="${d}"/>` +
    `<text x="${size / 2}" y="${q + 13.7}" font-family="sans-serif" font-size="3.4" font-weight="700" text-anchor="middle" fill="#111">DEMO</text>` +
    `</svg>`
  );
}

export const mfaHandlers = [
  route('post', '/auth/login/2fa/', async ({ request }) => {
    const body = await readBody(request);
    const who = fromToken(body.mfa_token, 'verify');
    if (who.error) return who.error;
    if (!acceptCode(who.user, normalize(body.code))) return badCode(who.token);
    pending.delete(who.token!);
    openSession(who.user);
    return json(meUser(demoDb, who.user));
  }),

  route('post', '/auth/2fa/setup/', async ({ request }) => {
    const body = await readBody(request);
    const who = whoActivates(body);
    if (who.error) return who.error;
    if (!who.token) {
      const bag = errorBag();
      charField(bag, body, 'current_password');
      if (bag.has()) return bag.response();
    }
    const { user } = who;
    if (user.mfa_confirmed_at) return detail(MSG_JA_ATIVA, 400);
    // Recomeçar no meio troca o QR que ainda não foi confirmado.
    const secret = randomBase32(32).toUpperCase();
    user.mfa_pending_secret = secret;
    // Formato do contrato: emissor, dois-pontos literal e a conta codificada.
    const label = `Interpop:${encodeURIComponent(user.email)}`;
    return json({
      otpauth_uri: `otpauth://totp/${label}?secret=${secret}&issuer=Interpop`,
      qr_svg: demoQrSvg(secret),
      secret,
    });
  }),

  route('post', '/auth/2fa/confirm/', async ({ request }) => {
    const body = await readBody(request);
    const who = whoActivates(body);
    if (who.error) return who.error;
    const { user, token } = who;
    if (!user.mfa_pending_secret) return detail(MSG_SEM_QR, 400);
    // Só TOTP: o código de recuperação não prova que o app leu o QR.
    if (!isTotp(normalize(body.code))) return badCode(token);

    user.mfa_confirmed_at = demoDb.nowIso();
    user.mfa_pending_secret = null;
    const recovery_codes = newRecoveryCodes(user);
    if (!token) return json({ recovery_codes });
    pending.delete(token);
    openSession(user);
    return json({ recovery_codes, user: meUser(demoDb, user) });
  }),

  route('post', '/auth/2fa/recovery/regenerate/', async ({ request }) => {
    const auth = authenticate();
    if (auth.error) return auth.error;
    const body = await readBody(request);
    const bag = errorBag();
    charField(bag, body, 'current_password');
    charField(bag, body, 'code');
    if (bag.has()) return bag.response();
    if (!auth.user.mfa_confirmed_at) return detail(MSG_DESATIVADA, 400);
    if (!acceptCode(auth.user, normalize(body.code))) return badCode();
    return json({ recovery_codes: newRecoveryCodes(auth.user) });
  }),

  route('post', '/auth/2fa/disable/', async ({ request }) => {
    const auth = authenticate();
    if (auth.error) return auth.error;
    const { user } = auth;
    if (mfaRequired(user)) return detail(MSG_OBRIGATORIA, 403);
    const body = await readBody(request);
    const bag = errorBag();
    charField(bag, body, 'current_password');
    charField(bag, body, 'code');
    if (bag.has()) return bag.response();
    if (!user.mfa_confirmed_at) return detail(MSG_DESATIVADA, 400);
    if (!acceptCode(user, normalize(body.code))) return badCode();
    user.mfa_confirmed_at = null;
    user.mfa_pending_secret = null;
    user.mfa_recovery_codes = [];
    return noContent();
  }),
];
