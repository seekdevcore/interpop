/**
 * Verificação em duas etapas (ADR-049, "Contrato da API (fixado pelo front)").
 *
 * Duas formas de provar quem é:
 *  - sessão normal (cookie) mais a senha atual: ativar, desativar e gerar
 *    códigos pelo /perfil;
 *  - `mfa_token` do login: a segunda etapa e o cadastro forçado da equipe.
 *
 * As chamadas com `mfa_token` não têm sessão. Um 401 nelas quer dizer que o
 * token venceu (5 min) ou que houve 5 códigos errados, e não que o access
 * token expirou. Por isso pulam o refresh automático do api.ts
 * (`skipAuthRefresh`): tentar renovar uma sessão que não existe só gera um
 * POST inútil e um `auth:logout`.
 */
import api from './api';
import type { ApiUser } from './authService';

export interface MfaSetup {
  /** `otpauth://totp/Interpop:<email>?secret=…&issuer=Interpop`. */
  otpauth_uri: string;
  /** QR da URI em SVG (marcação crua, gerada no servidor com segno). O front
   *  mostra num `<img>` com data URI, nunca injetado no DOM. */
  qr_svg: string;
  /** Chave em base32, sem espaços. O front agrupa de 4 em 4 para ler. */
  secret: string;
}

export interface MfaRecoveryCodes {
  /** 10 códigos de uso único. O servidor só os mostra nesta resposta. */
  recovery_codes: string[];
}

/** No cadastro forçado o confirm também abre a sessão (grava os cookies). */
export interface MfaConfirmResult extends MfaRecoveryCodes {
  user?: ApiUser;
}

/** Quem prova a identidade ao começar a ativação. */
export type MfaSetupCredential =
  | { current_password: string }
  | { mfa_token: string };

const NO_REFRESH = { skipAuthRefresh: true } as const;

export const mfaService = {
  /** Segunda etapa do login: TOTP ou código de recuperação. */
  verifyLogin: (mfa_token: string, code: string) =>
    api.post<ApiUser>(
      '/api/v1/auth/login/2fa/',
      { mfa_token, code },
      NO_REFRESH,
    ),

  setup: (credential: MfaSetupCredential) =>
    api.post<MfaSetup>(
      '/api/v1/auth/2fa/setup/',
      credential,
      'mfa_token' in credential ? NO_REFRESH : undefined,
    ),

  /** Só TOTP: confirmar com código de recuperação não prova que o app lê o QR. */
  confirm: (code: string, mfa_token?: string) =>
    api.post<MfaConfirmResult>(
      '/api/v1/auth/2fa/confirm/',
      mfa_token ? { code, mfa_token } : { code },
      mfa_token ? NO_REFRESH : undefined,
    ),

  regenerateRecoveryCodes: (current_password: string, code: string) =>
    api.post<MfaRecoveryCodes>('/api/v1/auth/2fa/recovery/regenerate/', {
      current_password,
      code,
    }),

  disable: (current_password: string, code: string) =>
    api.post<void>('/api/v1/auth/2fa/disable/', { current_password, code }),
};
