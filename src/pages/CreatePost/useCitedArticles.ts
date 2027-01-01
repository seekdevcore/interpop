import { useEffect, useRef, useState } from 'react';
import articleService from '@/services/articleService';

const citedIn = (body: string) =>
  new Set(
    Array.from(
      body.matchAll(/\\artigo\{([\p{L}\p{N}_-]+)\}/gu),
      ([, slug]) => slug,
    ),
  );

/** `undefined` quando o servidor não respondeu: não dá para acusar o endereço. */
const isOnAir = (slug: string): Promise<boolean | undefined> =>
  articleService.get(slug).then(
    ({ data }) => data.status === 'published',
    (error) => (error?.response?.status === 404 ? false : undefined),
  );

/**
 * Os endereços citados em `\artigo` que o servidor diz não estarem no ar. Pede
 * um a um: a lista de matérias vem de 20 em 20 e, incompleta, acusaria um
 * endereço que existe.
 */
export function useCitedArticles(body: string): ReadonlySet<string> {
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  const asked = useRef(new Set<string>());

  useEffect(() => {
    for (const slug of citedIn(body)) {
      if (asked.current.has(slug)) continue;
      asked.current.add(slug);
      void isOnAir(slug).then((onAir) => {
        if (onAir === undefined) asked.current.delete(slug);
        if (onAir === false) setMissing((all) => new Set(all).add(slug));
      });
    }
  }, [body]);

  // A pessoa pode ter publicado a matéria citada em outra aba.
  useEffect(() => {
    const recheck = () => {
      for (const slug of missing)
        void isOnAir(slug).then((onAir) => {
          if (onAir)
            setMissing(
              (all) => new Set([...all].filter((other) => other !== slug)),
            );
        });
    };
    window.addEventListener('focus', recheck);
    return () => window.removeEventListener('focus', recheck);
  }, [missing]);

  return missing;
}

/** A lista que o parser aceita: tudo que o texto cita, menos o que falta. */
export function articlesIn(body: string, missing: ReadonlySet<string>) {
  if (missing.size === 0) return undefined;
  return [...citedIn(body)].filter((slug) => !missing.has(slug));
}
