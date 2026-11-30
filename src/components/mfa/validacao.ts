/**
 * Mensagens e checagens comuns aos formulários do 2FA (ADR-049).
 *
 * A checagem local só evita uma ida ao servidor com um código que não pode
 * estar certo. Quem decide se o código vale é sempre o backend.
 */
import { isTotpCode, normalizeCode } from '@/utils/mfaCode';

export const MSG_SENHA_VAZIA = 'Digite a sua senha atual.';
export const MSG_CODIGO_CURTO = 'Digite os 6 números do código.';
export const MSG_RECUPERACAO_VAZIA = 'Digite um código de recuperação.';
/** 401 numa chamada com `mfa_token`: venceu (5 min) ou 5 códigos errados. */
export const MSG_TOKEN_VENCIDO =
  'O tempo para digitar o código acabou ou houve tentativas demais. Entre com a senha de novo.';

/** Onde o fluxo aparece: telas de acesso ou painel do /perfil. Cada lugar
 *  já tem o seu estilo de erro e de botões; o 2FA usa o de lá. */
export type MfaLayout = 'auth' | 'perfil';

export function errorClass(layout: MfaLayout): string {
  return layout === 'auth'
    ? 'auth-error'
    : 'perfil-feedback perfil-feedback--error';
}

/** Mensagem de erro do código, ou '' se dá para mandar ao servidor. */
export function codeError(raw: string, recovery: boolean): string {
  if (recovery) return normalizeCode(raw) ? '' : MSG_RECUPERACAO_VAZIA;
  return isTotpCode(raw) ? '' : MSG_CODIGO_CURTO;
}

export function httpStatus(err: unknown): number | undefined {
  return (err as { response?: { status?: number } } | null)?.response?.status;
}

/** Campos com erro numa resposta 400 do DRF (ex.: `current_password`). */
export function errorFields(err: unknown): string[] {
  const data = (err as { response?: { data?: unknown } } | null)?.response
    ?.data;
  return data && typeof data === 'object' ? Object.keys(data) : [];
}

export function focusById(id: string) {
  document.getElementById(id)?.focus();
}
