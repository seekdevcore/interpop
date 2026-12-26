/**
 * Lugar da pessoa numa lista do Painel, guardado no endereço:
 * `?pagina=2&busca=lia&cargo=user&lista=pedidos`. Recarregar e Voltar mantêm
 * o lugar, e busca, cargo ou lista nova começa na página 1.
 */
import { useSearchParams } from 'react-router-dom';
import { ROLE_META, type Role } from '@/components/ui/roleMeta';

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

    setPage: (page: number, replace = false) =>
      update({ pagina: page > 1 ? String(page) : '' }, replace),
    // Refinar ou apagar a busca não cria uma entrada nova no histórico.
    setSearch: (term: string) =>
      update({ busca: term, pagina: '' }, search !== ''),
    setRole: (value: string) => update({ cargo: value, pagina: '' }),
    setShowRequests: (show: boolean) =>
      update({ lista: show ? 'pedidos' : '', pagina: '' }),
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
