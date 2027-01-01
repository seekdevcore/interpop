import { useEffect, useMemo, useRef, useState } from 'react';
import type { BodyPhoto } from '@/components/article/ArticleBody';

/** Os mesmos limites do servidor (`photos.py`). O formato e o tamanho valem na capa. */
export const MAX_PHOTOS = 5;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_MB = 10;
const MAX_NAME = 100;

export interface LibraryPhoto extends BodyPhoto {
  /** Só a que já está no servidor tem. */
  id?: string;
  /** Só a que ainda não foi salva tem. */
  file?: File;
}

/**
 * O nome que vai dentro do `\image{}`: sem caractere que o servidor recusa,
 * até 100 letras e sem repetir os de `taken`.
 */
export function photoName(given: string, taken: ReadonlySet<string>): string {
  const clean = given
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}_ ().-]/gu, '-')
    .trim();
  const extension = /\.[^.]{1,10}$/.exec(clean)?.[0] ?? '';
  const base = [...clean.slice(0, clean.length - extension.length)];
  const numbered = (suffix: string) =>
    base.slice(0, MAX_NAME - [...suffix, ...extension].length).join('') +
    suffix +
    extension;
  let name = numbered('');
  for (let n = 2; taken.has(name); n += 1) name = numbered(`-${n}`);
  return name;
}

/** O que dizer do arquivo que o servidor recusaria. */
export function problemOf({ name, type, size }: File): string | null {
  if (!PHOTO_TYPES.includes(type))
    return `“${name}”: envie uma imagem JPG, PNG ou WebP.`;
  if (size > MAX_MB * 1024 * 1024)
    return `“${name}”: imagem grande demais. O máximo é ${MAX_MB} MB.`;
  return null;
}

/** A Biblioteca de mídia: o que está na tela contra o que está no servidor. */
export function usePhotos(initial: LibraryPhoto[] = []) {
  const [saved, setSaved] = useState(initial);
  const [photos, setPhotos] = useState(initial);

  // A miniatura continua na tela e na prévia depois de salvar.
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const made = urls.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const names = useMemo(() => photos.map(({ name }) => name), [photos]);
  const files = photos.flatMap(({ file }) => file ?? []);
  const removed = saved.flatMap(({ id }) =>
    id && !photos.some((photo) => photo.id === id) ? [id] : [],
  );

  /** Põe as que o servidor aceitaria; devolve o que dizer das outras. */
  const add = (chosen: File[]): string[] => {
    const problems: string[] = [];
    const left: string[] = [];
    const next = [...photos];
    const taken = new Set(names);
    for (const original of chosen) {
      const problem = problemOf(original);
      if (problem) problems.push(problem);
      else if (next.length >= MAX_PHOTOS) left.push(`“${original.name}”`);
      else {
        const name = photoName(original.name, taken);
        const file = new File([original], name, { type: original.type });
        const url = URL.createObjectURL(file);
        urls.current.add(url);
        taken.add(name);
        next.push({ name, url, file });
      }
    }
    if (left.length)
      problems.push(
        `A matéria aceita até ${MAX_PHOTOS} fotos, sem contar a capa. Ficaram de fora: ${left.join(', ')}.`,
      );
    setPhotos(next);
    return problems;
  };

  const remove = (photo: LibraryPhoto) =>
    setPhotos((current) => current.filter(({ url }) => url !== photo.url));

  /** Depois de salvar: o que mudou durante a gravação continua por salvar. */
  const settle = (sent: File[], stored: LibraryPhoto[]) => {
    setSaved(stored);
    setPhotos((current) =>
      current.map((photo) => {
        if (!photo.file || !sent.includes(photo.file)) return photo;
        const match = stored.find(({ name }) => name === photo.name);
        return match ? { ...match, url: photo.url } : photo;
      }),
    );
  };

  return {
    photos,
    names,
    /** As novas, para enviar. */
    files,
    /** Os ids das que saem do servidor. */
    removed,
    changed: files.length > 0 || removed.length > 0,
    /** Nomes que o servidor tem e a tela não: no corpo, viram erro. */
    lost: saved.map(({ name }) => name).filter((name) => !names.includes(name)),
    add,
    remove,
    settle,
  };
}
