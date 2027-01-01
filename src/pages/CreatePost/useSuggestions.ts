import { useEffect, useMemo, useRef, useState } from 'react';
import type { BodyPhoto } from '@/components/article/ArticleBody';
import { ROLE_META } from '@/components/ui/roleMeta';
import { useDebouncedValue } from '@/pages/Buscar/hooks/useDebouncedValue';
import articleService, { type ApiArticle } from '@/services/articleService';
import type { OpenCommand } from './commands';

export interface Suggestion {
  /** O que entra no texto: endereço da matéria, nome de quem assina ou da foto. */
  value: string;
  label: string;
  detail: string;
  /** A miniatura da foto. */
  image?: string;
}

const SEARCH_DELAY_MS = 250;

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Opções para o comando aberto no corpo: as fotos da biblioteca, matérias
 * publicadas (menos a própria) ou quem as assina. Nas duas últimas, junta as
 * mais recentes com o que a busca do servidor acha, porque a lista da API vem
 * de 20 em 20.
 */
export function useSuggestions(
  command: OpenCommand | null,
  photos: BodyPhoto[],
  ownId?: string,
) {
  // Por termo buscado; o vazio é a lista das mais recentes.
  const [found, setFound] = useState<Record<string, ApiArticle[]>>({});
  const asked = useRef(new Set<string>());

  // As fotos já estão na tela: não há o que buscar.
  const onServer = command !== null && command.name !== 'image';
  // No endereço o hífen separa palavras; no título, não.
  const term = (command?.typed ?? '').replace(/[-_\s]+/g, ' ').trim();
  const search = useDebouncedValue(term, SEARCH_DELAY_MS);

  useEffect(() => {
    if (!onServer) return;
    for (const wanted of new Set(['', search])) {
      if (asked.current.has(wanted)) continue;
      asked.current.add(wanted);
      articleService
        .list({ status: 'published', ...(wanted && { search: wanted }) })
        .then(({ data }) => data.results)
        .catch(() => {
          // Sem rede a pessoa escreve à mão; a próxima abertura tenta de novo.
          asked.current.delete(wanted);
          return [];
        })
        .then((results) =>
          setFound((current) => ({ ...current, [wanted]: results })),
        );
    }
  }, [onServer, search]);

  const name = command?.name;
  const typed = command?.typed.trim() ?? '';
  const options = useMemo(() => {
    const articles = Object.values(found)
      .flat()
      .filter(({ status }) => status === 'published');
    const all = new Map<string, Suggestion>();
    if (name === 'image') {
      for (const { name: file, url } of photos)
        all.set(file, {
          value: file,
          label: file,
          detail: `\\image{${file}}`,
          image: url,
        });
    } else if (name === 'artigo') {
      for (const { id, slug, title, category } of articles)
        if (id !== ownId)
          all.set(slug, {
            value: slug,
            label: title,
            detail: category?.name ?? '',
          });
    } else if (name === 'quote') {
      for (const { author } of articles)
        if (author.full_name)
          all.set(author.full_name, {
            value: author.full_name,
            label: author.full_name,
            detail: ROLE_META[author.role]?.label ?? '',
          });
    }
    return [...all.values()].filter(({ value, label }) =>
      plain(`${label}\n${value}`).includes(plain(typed)),
    );
  }, [found, photos, name, typed, ownId]);

  return {
    options,
    loading: onServer && (search !== term || !(search in found)),
  };
}
