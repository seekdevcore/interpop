/**
 * O tema antes da primeira pintura (F1, ADR-057 §6): `public/theme.js` roda
 * no <head>, sem script dentro do HTML (CSP `script-src 'self'`). Aqui roda
 * o arquivo de verdade e o resultado tem de ser o mesmo do módulo.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';
import bootSource from '../../../public/theme.js?raw';
import { colorOf } from '@/test/colors';
import {
  addThemeColorMeta,
  blockStorage,
  resetTheme,
  stubDevice,
} from '@/test/theme';
import { THEME_KEY, getTheme, initTheme } from '../theme';

const boot = () => new Function(bootSource)();

let meta: HTMLMetaElement;
beforeEach(() => {
  meta = addThemeColorMeta();
});
afterEach(resetTheme);

describe('public/theme.js', () => {
  it.each([
    [null, true, 'dark'],
    [null, false, 'light'],
    ['dark', false, 'dark'],
    ['light', true, 'light'],
    ['roxo', true, 'dark'],
  ] as const)(
    'guardado %s, aparelho escuro = %s: abre em %s, igual ao módulo',
    (saved, device, theme) => {
      if (saved) localStorage.setItem(THEME_KEY, saved);
      stubDevice(device);
      boot();
      expect(getTheme()).toBe(theme);
      expect(meta.content).toBe(theme === 'dark' ? 'cor-escura' : 'cor-clara');
      initTheme()();
      expect(getTheme()).toBe(theme);
    },
  );

  it('não quebra com o localStorage bloqueado nem sem matchMedia', () => {
    expect(boot).not.toThrow();
    expect(getTheme()).toBe('light');
    stubDevice(true);
    blockStorage();
    expect(boot).not.toThrow();
    expect(getTheme()).toBe('dark');
  });
});

describe('index.html', () => {
  const doc = new DOMParser().parseFromString(indexHtml, 'text/html');

  it('carrega o theme.js no <head>, sem defer, async ou module, depois da meta', () => {
    const script = doc.head.querySelector('script[src="/theme.js"]')!;
    expect(script).not.toBeNull();
    for (const attr of ['defer', 'async', 'type'])
      expect(script.hasAttribute(attr)).toBe(false);
    const themeColor = doc.head.querySelector('meta[name="theme-color"]')!;
    expect(
      themeColor.compareDocumentPosition(script) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('não tem script de tema dentro do HTML', () => {
    const inline = [...doc.head.querySelectorAll('script:not([src])')].filter(
      (s) => s.getAttribute('type') !== 'application/ld+json',
    );
    expect(inline).toHaveLength(0);
  });

  it('as cores da barra do navegador saem dos tokens', () => {
    const hex = (token: string, theme: 'claro' | 'escuro') =>
      '#' +
      colorOf(token, theme)
        .slice(0, 3)
        .map((n) => Math.round(Number(n)).toString(16).padStart(2, '0'))
        .join('');
    const { dataset, content } = doc.head.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    )!;
    expect(content).toBe(dataset.light);
    expect(dataset.light).toBe(hex('--clr-primary', 'claro'));
    expect(dataset.dark).toBe(hex('--clr-bg', 'escuro'));
  });
});
