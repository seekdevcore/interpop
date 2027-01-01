import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readDraftCopy,
  removeDraftCopiesOf,
  removeDraftCopy,
  writeDraftCopy,
} from '@/utils/draftCopy';

const copy = (title: string) => ({
  form: { title, body: 'Texto com emoji 🎬' },
  savedAt: '2027-01-01T17:32:00.000Z',
  hadCover: false,
  hadPhotos: false,
});

describe('cópia local do editor', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('devolve o que foi guardado', () => {
    expect(writeDraftCopy('ana', '7', copy('Matéria'))).toBe(true);
    expect(readDraftCopy('ana', '7')).toEqual(copy('Matéria'));
  });

  it('guarda uma por pessoa e por matéria', () => {
    writeDraftCopy('ana', '7', copy('Da Ana'));
    writeDraftCopy('ana', null, copy('Nova da Ana'));
    writeDraftCopy('bia', '7', copy('Da Bia'));

    expect(readDraftCopy('ana', '7')).toEqual(copy('Da Ana'));
    expect(readDraftCopy('ana', null)).toEqual(copy('Nova da Ana'));
    expect(readDraftCopy('bia', '7')).toEqual(copy('Da Bia'));
    expect(readDraftCopy('bia', null)).toBeNull();
  });

  it('apaga só a cópia da matéria pedida', () => {
    writeDraftCopy('ana', '7', copy('Fica'));
    writeDraftCopy('ana', null, copy('Sai'));

    removeDraftCopy('ana', null);

    expect(readDraftCopy('ana', null)).toBeNull();
    expect(readDraftCopy('ana', '7')).toEqual(copy('Fica'));
  });

  it('apaga todas as cópias de uma pessoa sem tocar no resto', () => {
    localStorage.setItem('interpop-theme', 'dark');
    writeDraftCopy('1', '7', copy('Sai'));
    writeDraftCopy('1', null, copy('Sai também'));
    writeDraftCopy('12', '7', copy('De outra pessoa'));

    removeDraftCopiesOf('1');

    expect(readDraftCopy('1', '7')).toBeNull();
    expect(readDraftCopy('1', null)).toBeNull();
    expect(readDraftCopy('12', '7')).toEqual(copy('De outra pessoa'));
    expect(localStorage.getItem('interpop-theme')).toBe('dark');
  });

  it('ignora cópia estragada', () => {
    writeDraftCopy('ana', '7', copy('Matéria'));
    const key = localStorage.key(0)!;

    for (const broken of ['{', 'null', '"texto"', '{"form":null}', '{}']) {
      localStorage.setItem(key, broken);
      expect(readDraftCopy('ana', '7')).toBeNull();
    }
  });

  it('avisa quando o navegador não deixa guardar', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    expect(writeDraftCopy('ana', '7', copy('Matéria'))).toBe(false);
  });

  it('não quebra com o armazenamento bloqueado', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('bloqueado', 'SecurityError');
    });
    expect(writeDraftCopy('ana', '7', copy('Matéria'))).toBe(false);
    expect(readDraftCopy('ana', '7')).toBeNull();
    expect(() => removeDraftCopy('ana', '7')).not.toThrow();
    expect(() => removeDraftCopiesOf('ana')).not.toThrow();
  });
});
