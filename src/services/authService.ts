import api from './api';
import type { PermissionCode } from './permissionService';

export interface ApiUser {
  id: string;
  username: string;
  full_name: string;
  first_name: string;
  last_name: string;
  email?: string;
  /** dev = dono/criador (admin++ imune a ban) · admin = poder total · editor = publica + solicita ban · user = leitor */
  role: 'dev' | 'admin' | 'editor' | 'user';
  bio: string;
  avatar: string | null;
  avatar_initial: string;
  date_joined: string;
  is_banned: boolean;
  /** Quem está vendo já pediu o banimento desta pessoa e o pedido está em
   *  aberto. Só vem na lista de usuários da equipe. */
  ban_requested?: boolean;
  /** Estado do 2FA (ADR-049). Só vem nas respostas ao dono da conta
   *  (`UserMeSerializer`). Ausente = o backend ainda não tem 2FA, e o /perfil
   *  mostra a linha "Em breve", sem ação. */
  mfa?: MfaStatus;
  /** O que a pessoa pode, calculado pelo servidor. Só vem nas respostas ao
   *  dono da conta; vazia para conta suspensa. Pergunte por `can(código)` do
   *  `AuthContext`, não por esta lista nem pelo cargo. */
  permissions?: PermissionCode[];
}

/** ADR-049, "Contrato da API (fixado pelo front)". */
export interface MfaStatus {
  /** Há um aparelho TOTP confirmado. */
  enabled: boolean;
  /** Quando o aparelho foi confirmado (ISO 8601); `null` se desativada. */
  confirmed_at: string | null;
  /** O cargo exige 2FA (`MFA_REQUIRED_ROLES`): não pode desativar. */
  required: boolean;
}

/** Resposta do login quando falta o segundo fator. Nenhum cookie é gravado:
 *  o `mfa_token` (assinado, 5 min) só serve para `/auth/login/2fa/` ou para
 *  o cadastro forçado em `/auth/2fa/setup/` e `/auth/2fa/confirm/`. */
export type MfaChallenge =
  | { mfa_required: true; mfa_token: string }
  | { mfa_setup_required: true; mfa_token: string };

export type LoginResponse = ApiUser | MfaChallenge;

export function isMfaChallenge(data: LoginResponse): data is MfaChallenge {
  return (
    typeof data === 'object' &&
    data !== null &&
    ('mfa_required' in data || 'mfa_setup_required' in data) &&
    typeof (data as { mfa_token?: unknown }).mfa_token === 'string'
  );
}

/**
 * Entrar com Google (ADR-048): já existe conta com esse e-mail e ela ainda
 * não está ligada ao Google. A tela pede a senha uma vez e manda o
 * `link_token` (assinado, 10 min) para `/auth/google/link/`.
 */
export interface GoogleLinkRequired {
  code: 'link_required';
  email: string;
  link_token: string;
}

export type GoogleLoginResponse = LoginResponse | GoogleLinkRequired;

export function isGoogleLinkRequired(
  data: unknown,
): data is GoogleLinkRequired {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as Record<string, unknown>;
  return (
    d.code === 'link_required' &&
    typeof d.email === 'string' &&
    typeof d.link_token === 'string'
  );
}

export interface LoginPayload {
  email: string;
  password: string;
  /**
   * "Lembrar de mim". `true`: os cookies duram (sessão de 30 dias).
   * `false` ou ausente: cookies de sessão do navegador, que somem quando
   * ele fecha. Com 2FA, o servidor guarda a escolha no `mfa_token` e a usa
   * no fim da segunda etapa (ADR-049, contrato).
   */
  remember?: boolean;
}

export interface RegisterPayload {
  email: string;
  username: string;
  first_name: string;
  last_name: string;
  password: string;
  password2: string;
}

export const authService = {
  /** Devolve o usuário (sessão aberta) ou um desafio de 2FA (sem sessão). */
  login: (payload: LoginPayload) =>
    api.post<LoginResponse>('/api/v1/auth/login/', payload),

  /**
   * Entrar com Google: manda o ID token do botão. Respostas: usuário (200
   * já ligado, 201 conta nova), desafio de 2FA, ou 409 `link_required`,
   * que aqui é resposta esperada e não erro. Fora de uma sessão, então sem
   * a renovação do interceptador.
   */
  googleLogin: (credential: string) =>
    api.post<GoogleLoginResponse>(
      '/api/v1/auth/google/',
      { credential },
      {
        skipAuthRefresh: true,
        validateStatus: (s) => (s >= 200 && s < 300) || s === 409,
      },
    ),

  /** Liga a conta existente ao Google com a senha dela, e entra. */
  googleLink: (link_token: string, password: string) =>
    api.post<LoginResponse>(
      '/api/v1/auth/google/link/',
      { link_token, password },
      { skipAuthRefresh: true },
    ),

  logout: () => api.post('/api/v1/auth/logout/'),

  register: (payload: RegisterPayload) =>
    api.post<ApiUser>('/api/v1/auth/register/', payload),

  me: () => api.get<ApiUser>('/api/v1/auth/me/'),

  /** PATCH parcial. Backend aceita: username, first_name, last_name, bio, avatar.
   *  `email` NÃO é editável aqui — exige fluxo separado com confirmação por
   *  email (fora do MVP). */
  updateProfile: (
    payload: Partial<{
      username: string;
      first_name: string;
      last_name: string;
      bio: string;
      avatar: File | null;
    }>,
  ) => {
    // Se há arquivo, precisa ser multipart/form-data
    if (payload.avatar instanceof File) {
      const fd = new FormData();
      Object.entries(payload).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
          fd.append(k, v as string | Blob);
        }
      });
      return api.patch<ApiUser>('/api/v1/auth/me/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }
    return api.patch<ApiUser>('/api/v1/auth/me/', payload);
  },

  changePassword: (old_password: string, new_password: string) =>
    api.post('/api/v1/auth/me/password/', { old_password, new_password }),

  requestPasswordReset: (email: string) =>
    api.post<{ detail: string }>('/api/v1/auth/password-reset/', { email }),

  confirmPasswordReset: (token: string, new_password: string) =>
    api.post<{ detail: string }>('/api/v1/auth/password-reset/confirm/', {
      token,
      new_password,
    }),
};
