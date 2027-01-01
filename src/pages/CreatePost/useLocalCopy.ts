import { useCallback, useEffect, useRef, useState } from 'react';
import { removeDraftCopy, writeDraftCopy } from '@/utils/draftCopy';
import type { ArticleForm } from './form';

const DELAY_MS = 500;

interface Draft {
  user: string;
  /** Id da matéria; `null` enquanto ela não foi salva. */
  article: string | null;
  form: ArticleForm;
  /** O texto está diferente do que está no servidor. */
  changed: boolean;
  /** Há capa nova escolhida, que não cabe na cópia. */
  hadCover: boolean;
  /** Há foto nova na biblioteca, que também não cabe. */
  hadPhotos: boolean;
  /** Com a oferta de recuperar aberta, a cópia não pode ser trocada. */
  paused: boolean;
}

/** A hora em que a cópia foi guardada, ou `failed` se o navegador recusou. */
export type CopyNote = { at: string } | 'failed' | null;

/**
 * Guarda o texto neste navegador enquanto a pessoa escreve, e na hora em que a
 * página se esconde ou a sessão expira. `existed`: já havia cópia ao abrir.
 */
export function useLocalCopy(draft: Draft, existed: boolean) {
  const [note, setNote] = useState<CopyNote>(null);
  const latest = useRef(draft);
  // Só apaga a cópia que esta aba conhece: outra pode estar escrevendo a dela.
  const known = useRef(existed);
  useEffect(() => {
    latest.current = draft;
  });

  const clear = useCallback((article: string | null) => {
    removeDraftCopy(latest.current.user, article);
    known.current = false;
    setNote(null);
  }, []);

  const store = useCallback(() => {
    const { user, article, form, changed, hadCover, hadPhotos, paused } =
      latest.current;
    if (paused) return;
    if (!changed) {
      if (known.current) clear(article);
      setNote(null);
      return;
    }
    const savedAt = new Date().toISOString();
    if (writeDraftCopy(user, article, { form, savedAt, hadCover, hadPhotos })) {
      known.current = true;
      setNote({ at: savedAt });
    } else {
      setNote('failed');
    }
  }, [clear]);

  const { article, form, changed, hadCover, hadPhotos, paused } = draft;
  useEffect(() => {
    const timer = setTimeout(store, DELAY_MS);
    return () => clearTimeout(timer);
  }, [store, article, form, changed, hadCover, hadPhotos, paused]);

  useEffect(() => {
    window.addEventListener('pagehide', store);
    window.addEventListener('auth:logout', store);
    return () => {
      window.removeEventListener('pagehide', store);
      window.removeEventListener('auth:logout', store);
    };
  }, [store]);

  return { note, store, clear };
}
