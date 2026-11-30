/**
 * Utilidades do 2FA (ADR-049): o campo do código aceita colar com espaço ou
 * hífen (WCAG 3.3.8), a chave aparece em grupos de 4 e o QR vira data URI
 * para ir num <img>, nunca injetado no DOM.
 */
import { describe, it, expect } from 'vitest';
import {
  groupSecret,
  isTotpCode,
  normalizeCode,
  recoveryCodesText,
  safeOtpauthUri,
  svgDataUri,
} from '../mfaCode';

describe('normalizeCode', () => {
  it.each([
    ['123 456', '123456'],
    ['123-456', '123456'],
    [' 123456 ', '123456'],
    ['12 34 56', '123456'],
    ['ABCD-efgh', 'abcdefgh'],
    ['abcd efgh\n', 'abcdefgh'],
  ])('"%s" → "%s"', (raw, expected) => {
    expect(normalizeCode(raw)).toBe(expected);
  });
});

describe('isTotpCode', () => {
  it('aceita só 6 dígitos depois de normalizar', () => {
    expect(isTotpCode('123456')).toBe(true);
    expect(isTotpCode('123 456')).toBe(true);
    expect(isTotpCode('12345')).toBe(false);
    expect(isTotpCode('1234567')).toBe(false);
    expect(isTotpCode('12345a')).toBe(false);
    expect(isTotpCode('')).toBe(false);
  });
});

describe('groupSecret', () => {
  it('agrupa de 4 em 4, em maiúsculas', () => {
    expect(groupSecret('jbswy3dpehpk3pxp')).toBe('JBSW Y3DP EHPK 3PXP');
  });

  it('ignora espaços que já vierem e deixa o resto no último grupo', () => {
    expect(groupSecret('JBSW Y3DP EH')).toBe('JBSW Y3DP EH');
  });
});

describe('svgDataUri', () => {
  it('codifica o SVG numa data URI de imagem', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';
    const uri = svgDataUri(svg);
    expect(uri.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(uri.split(',')[1])).toBe(svg);
    expect(uri).not.toContain('<');
  });
});

describe('safeOtpauthUri', () => {
  it('aceita só o esquema otpauth://', () => {
    const ok =
      'otpauth://totp/Interpop:ana%40example.com?secret=JBSW&issuer=Interpop';
    expect(safeOtpauthUri(ok)).toBe(ok);
    expect(safeOtpauthUri('OTPAUTH://totp/x')).toBe('OTPAUTH://totp/x');
    expect(safeOtpauthUri('javascript:alert(1)')).toBeNull();
    expect(safeOtpauthUri('https://evil.example/otpauth://')).toBeNull();
    expect(safeOtpauthUri('')).toBeNull();
  });
});

describe('recoveryCodesText', () => {
  it('põe um código por linha e explica o uso', () => {
    const text = recoveryCodesText(['aaaa1111', 'bbbb2222']);
    const lines = text.split('\n');
    expect(lines).toContain('aaaa1111');
    expect(lines).toContain('bbbb2222');
    expect(text).toMatch(/Interpop/);
    expect(text).toMatch(/uma vez/);
  });
});
