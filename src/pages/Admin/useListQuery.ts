/**
 * Lugar da pessoa numa lista do Painel, guardado no endereço:
 * `?pagina=2&busca=lia&cargo=user&lista=pedidos` em Usuários e
 * `?pagina=2&busca=funk&categoria=musica&status=rascunhos` em Publicações.
 * Recarregar e Voltar mantêm o lugar, e busca, filtro ou lista nova começa na
 * página 1.
 */
import { useSearchParams } from 'react-router-dom';
import { ROLE_META, type Role } from '@/components/ui/roleMeta';

/** Status no endereço, em português, e o valor que a API espera. */
const STATUS_IN_URL = { publicadas: 'published', rascunhos: 'draft' } as const;
export type PostStatus = (typeof STATUS_IN_URL)[keyof typeof STATUS_IN_URL];

function parseStatus(value: string): PostStatus | '' {
  return Object.hasOwn(STATUS_IN_URL, value)
    ? STATUS_IN_URL[value as keyof typeof STATUS_IN_URL]
    : '';
}

/** Só inteiro positivo; qualquer outro texto abre a primeira página. */
function parsePage(value: string | null) {
  const page = /^[1-9]\d*$/.test(value ?? '') ? Number(value) : 1;
  return Number.isSafeInteger(page) ? page : 1;
}

export function useListQuery() {
  const [params, setParams] = useSearchParams();
  const search = params.get('busca')?.trim() ?? '';
  const role = params.get('cargo') ?? '';

  /** Valor vazio tira o parâmetro do endereço. */
  function update(changes: Record<string, string>, replace = false) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes))
          if (value) next.set(key, value);
          else next.delete(key);
        return next;
      },
      { replace, state: { keepScroll: true } },
    );
  }

  return {
    page: parsePage(params.get('pagina')),
    search,
    role: Object.hasOwn(ROLE_META, role) ? (role as Role) : '',
    showRequests: params.get('lista') === 'pedidos',
    category: params.get('categoria') ?? '',
    status: parseStatus(params.get('status') ?? ''),

    setPage: (page: number, replace = false) =>
      update({ pagina: page > 1 ? String(page) : '' }, replace),
    // Refinar ou apagar a busca não cria uma entrada nova no histórico.
    setSearch: (term: string) =>
      update({ busca: term, pagina: '' }, search !== ''),
    setRole: (value: string) => update({ cargo: value, pagina: '' }),
    setShowRequests: (show: boolean) =>
      update({ lista: show ? 'pedidos' : '', pagina: '' }),
    setCategory: (slug: string) => update({ categoria: slug, pagina: '' }),
    setStatus: (status: PostStatus | '') => {
      const [text = ''] =
        Object.entries(STATUS_IN_URL).find(([, value]) => value === status) ??
        [];
      update({ status: text, pagina: '' });
    },
    clearFilters: () =>
      update({ busca: '', categoria: '', status: '', pagina: '' }),
  };
}

export type ListQuery = ReturnType<typeof useListQuery>;

/**
 * Busca do endereço como a API espera. O `@` do começo sai porque ela procura
 * no nome de usuário, que é guardado sem ele.
 */
export function searchParam(search: string): Record<string, string> {
  const term = search.replace(/(^|\s)@+/g, '$1').trim();
  return term ? { search: term } : {};
}
