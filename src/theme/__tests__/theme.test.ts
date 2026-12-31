/**
 * Tema claro e escuro (F1, ADR-057 §6): sem escolha, o site segue o
 * aparelho, também com a página aberta; depois do clique, vale a escolha.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addThemeColorMeta,
  blockStorage,
  resetTheme,
  stubDevice,
} from '@/test/theme';
import {
  THEME_KEY,
  getTheme,
  initTheme,
  onThemeChange,
  setTheme,
} from '../theme';

let stop: () => void = () => {};
let meta: HTMLMetaElement;

beforeEach(() => {
  meta = addThemeColorMeta();
});

afterEach(() => {
  stop();
  stop = () => {};
  resetTheme();
});

const isDark = () => document.documentElement.classList.contains('dark');

describe('tema sem escolha guardada', () => {
  it.each([
    [true, 'dark'],
    [false, 'light'],
  ])('aparelho escuro = %s: abre em %s', (device, theme) => {
    stubDevice(device);
    stop = initTheme();
    expect(getTheme()).toBe(theme);
    expect(isDark()).toBe(device);
    // seguir o aparelho não é uma escolha: nada é guardado
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('acompanha o aparelho com a página aberta e avisa quem assina', () => {
    const device = stubDevice(false);
    stop = initTheme();
    const seen = vi.fn();
    const off = onThemeChange(seen);
    device.change(true);
    expect(isDark()).toBe(true);
    expect(meta.content).toBe('cor-escura');
    expect(seen).toHaveBeenCalledTimes(1);
    device.change(false);
    expect(isDark()).toBe(false);
    expect(meta.content).toBe('cor-clara');
    off();
    device.change(true);
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it('valor estranho no armazenamento não conta como escolha', () => {
    localStorage.setItem(THEME_KEY, 'roxo');
    stubDevice(true);
    stop = initTheme();
    expect(getTheme()).toBe('dark');
  });

  it('navegador sem matchMedia abre no claro', () => {
    stop = initTheme();
    expect(getTheme()).toBe('light');
  });
});

describe('tema escolhido', () => {
  it('a escolha é guardada e vence o aparelho, inclusive se ele mudar', () => {
    const device = stubDevice(true);
    stop = initTheme();
    setTheme('light');
    expect(isDark()).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
    device.change(false);
    device.change(true);
    expect(getTheme()).toBe('light');
  });

  it('a escolha guardada vale na visita seguinte', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    stubDevice(false);
    stop = initTheme();
    expect(getTheme()).toBe('dark');
    expect(meta.content).toBe('cor-escura');
  });

  it('escolher o tema que já está na tela guarda e não avisa ninguém', () => {
    stubDevice(false);
    stop = initTheme();
    const seen = vi.fn();
    const off = onThemeChange(seen);
    setTheme('light');
    off();
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
    expect(seen).not.toHaveBeenCalled();
  });

  it('outra aba trocou o tema: esta acompanha', () => {
    stubDevice(false);
    stop = initTheme();
    localStorage.setItem(THEME_KEY, 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY }));
    expect(getTheme()).toBe('dark');
    // outra aba limpou os dados do site: volta a seguir o aparelho
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(getTheme()).toBe('light');
  });
});

describe('localStorage bloqueado ou cheio', () => {
  it('segue o aparelho, e a escolha vale enquanto a página estiver aberta', () => {
    const device = stubDevice(true);
    blockStorage();
    stop = initTheme();
    expect(getTheme()).toBe('dark');
    expect(() => setTheme('light')).not.toThrow();
    expect(getTheme()).toBe('light');
    device.change(false);
    device.change(true);
    expect(getTheme()).toBe('light');
  });

  it('cheio: a leitura funciona, a gravação não, e a escolha nova vale', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    const device = stubDevice(true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    stop = initTheme();
    setTheme('light');
    device.change(false);
    device.change(true);
    expect(getTheme()).toBe('light');
  });
});

it('parar solta o aparelho', () => {
  const device = stubDevice(false);
  initTheme()();
  expect(device.listeners.size).toBe(0);
});
