/**
 * Utilidades do 2FA (ADR-049, "Contrato da API (fixado pelo front)").
 *
 * - O campo do código aceita colar "123 456" ou "123-456" (WCAG 3.3.8): o
 *   front tira espaços e hífens antes de enviar, e o backend faz o mesmo.
 * - A chave aparece em grupos de 4 para ler e digitar no app; "Copiar chave"
 *   copia a chave crua.
 * - O QR chega como SVG cru e vai num <img> com data URI. Num <img> o SVG não
 *   roda script nem mexe na página, então uma resposta adulterada não vira
 *   XSS (dangerouslySetInnerHTML viraria).
 */

/** Tira espaços e hífens e passa para minúsculas. */
export function normalizeCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toLowerCase();
}

/** Código do app autenticador: 6 dígitos depois de normalizar. */
export function isTotpCode(raw: string): boolean {
  return /^\d{6}$/.test(normalizeCode(raw));
}

/** "jbswy3dpehpk3pxp" → "JBSW Y3DP EHPK 3PXP". */
export function groupSecret(secret: string): string {
  const clean = secret.replace(/\s+/g, '').toUpperCase();
  return clean.match(/.{1,4}/g)?.join(' ') ?? '';
}

export function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Só deixa virar link uma URI `otpauth://`; qualquer outra coisa é null. */
export function safeOtpauthUri(uri: string): string | null {
  return /^otpauth:\/\//i.test(uri) ? uri : null;
}

export const RECOVERY_FILENAME = 'interpop-codigos-de-recuperacao.txt';

/** Conteúdo do .txt dos códigos de recuperação. */
export function recoveryCodesText(codes: string[]): string {
  return [
    'Interpop — códigos de recuperação da verificação em duas etapas',
    '',
    'Use um destes códigos para entrar se não tiver o app autenticador.',
    'Cada código vale uma vez. Guarde este arquivo num lugar seguro.',
    '',
    ...codes,
    '',
  ].join('\n');
}
