/**
 * Leitura das preferências de movimento e de ponteiro (ADR-050).
 *
 * Sem `matchMedia` (jsdom, navegador antigo) vale o caminho seguro:
 * movimento reduzido e sem ponteiro fino.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { stubMotionMedia, unstubMotionMedia } from '@/test/motion';
import { hasFinePointer, prefersReducedMotion } from '../media';

afterEach(() => {
  unstubMotionMedia();
});

describe('prefersReducedMotion', () => {
  it('sem matchMedia, trata como movimento reduzido', () => {
    expect(prefersReducedMotion()).toBe(true);
  });

  it('segue a preferência do sistema', () => {
    stubMotionMedia({ reducedMotion: true });
    expect(prefersReducedMotion()).toBe(true);
    stubMotionMedia({ reducedMotion: false });
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('hasFinePointer', () => {
  it('sem matchMedia, não há ponteiro fino', () => {
    expect(hasFinePointer()).toBe(false);
  });

  it('mouse ou trackpad: sim; só toque: não', () => {
    stubMotionMedia({ finePointer: true });
    expect(hasFinePointer()).toBe(true);
    stubMotionMedia({ finePointer: false });
    expect(hasFinePointer()).toBe(false);
  });
});
