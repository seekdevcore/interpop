/** Apoio dos testes do Painel: contas, sessão, listas da API, rota e tela. */
import { useSyncExternalStore } from 'react';
import { vi } from 'vitest';
import { act, render } from '@testing-library/react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import type { ApiUser } from '@/services/authService';
import type { PermissionCode } from '@/services/permissionService';
import { useAuth } from '@/contexts/AuthContext';
import { fakeAuth, initialPermissions } from '@/test/auth';
import { Admin } from '../index';

export type Role = ApiUser['role'];

// O jsdom não rola a tela.
Element.prototype.scrollIntoView ??= () => {};

export function makeUser(id: string, role: Role, fullName: string): ApiUser {
  const [first, last] = fullName.split(' ');
  return {
    id,
    username: first.toLowerCase(),
    full_name: fullName,
    first_name: first,
    last_name: last,
    email: `${first.toLowerCase()}@example.com`,
    role,
    bio: '',
    avatar: null,
    avatar_initial: first[0],
    date_joined: '2026-01-01T00:00:00Z',
    is_banned: false,
  };
}

export const USERS = [
  makeUser('10', 'dev', 'Diego Lima'),
  makeUser('11', 'admin', 'Bruna Reis'),
  makeUser('12', 'editor', 'Caio Melo'),
  makeUser('13', 'user', 'Lia Prado'),
];

/** Resposta paginada da API. `count` é o total, não o tamanho da página. */
export const page = <T,>(results: T[], count = results.length) =>
  Promise.resolve({ data: { results, count } }) as never;

/** Quantos registros por página: o `PAGE_SIZE` do backend. */
const PAGE_SIZE = 20;

type Params = Record<string, string>;

/** Faz as vezes da API: corta em páginas de 20 e dá 404 além da última. */
export function serve<T>(
  items: T[],
  matches: (item: T, params: Params) => boolean = () => true,
) {
  return (params: Params = {}) => {
    const number = Number(params.page ?? 1);
    const found = items.filter((item) => matches(item, params));
    if (number > Math.max(1, Math.ceil(found.length / PAGE_SIZE)))
      return Promise.reject(
        Object.assign(new Error('404'), {
          response: { status: 404, data: { detail: 'Página inválida.' } },
        }),
      ) as never;
    const start = (number - 1) * PAGE_SIZE;
    return page(found.slice(start, start + PAGE_SIZE), found.length);
  };
}

/** `n` leitores: "Pessoa01 Silva", "Pessoa02 Silva"… */
export const crowd = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    makeUser(
      String(100 + i),
      'user',
      `Pessoa${String(i + 1).padStart(2, '0')} Silva`,
    ),
  );

/** Resposta do resumo; sem `banned` é a que o editor recebe. */
export const summary = (data: {
  total: number;
  active: number;
  staff: number;
  banned?: number;
}) => Promise.resolve({ data }) as never;

/** Entra como Ana Souza. Sem lista, valem as permissões iniciais do cargo. */
export function mockAuth(role: Role, permissions?: PermissionCode[]) {
  const auth = fakeAuth({
    user: makeUser('1', role, 'Ana Souza'),
    permissions,
  });
  vi.mocked(useAuth).mockReturnValue(auth);
  return auth;
}

/**
 * Sessão que perde permissões com o Painel aberto: ao ser buscada de novo
 * (`refreshUser`), volta só com as `left`.
 */
export function mockAuthLosing(role: Role, left: PermissionCode[]) {
  const user = makeUser('1', role, 'Ana Souza');
  const listeners = new Set<() => void>();
  let auth = fakeAuth({ user });
  auth.refreshUser = async () => {
    // A função continua a mesma, como no AuthContext.
    const { refreshUser } = auth;
    auth = { ...fakeAuth({ user, permissions: left }), refreshUser };
    act(() => listeners.forEach((notify) => notify()));
  };
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  };
  vi.mocked(useAuth).mockImplementation(function useLosingAuth() {
    return useSyncExternalStore(subscribe, () => auth);
  });
}

/** As permissões iniciais do cargo, com algumas a mais ou a menos. */
export const permissionsOf = (
  role: Role,
  {
    plus = [],
    minus = [],
  }: { plus?: PermissionCode[]; minus?: PermissionCode[] },
) =>
  [...initialPermissions(role), ...plus].filter(
    (code) => !minus.includes(code),
  );

/** Recusa da API com o motivo, como o DRF manda. */
export const refusal = (detail: string, status = 403) =>
  Object.assign(new Error(String(status)), {
    response: { status, data: { detail } },
  });

/** Mostra o endereço atual e faz as vezes do botão Voltar do navegador. */
function BrowserBar() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <output data-testid="endereco">{pathname}</output>
      <output data-testid="consulta">{search}</output>
      <button type="button" onClick={() => navigate(-1)}>
        Voltar do navegador
      </button>
    </div>
  );
}

export function renderAdmin(...history: string[]) {
  return render(
    <MemoryRouter initialEntries={history.length ? history : ['/admin']}>
      <BrowserBar />
      <Routes>
        <Route path="/admin/*" element={<Admin />} />
        <Route path="*" element={<p>Fora do Painel</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/**
 * Largura de tela falsa: o jsdom não tem `matchMedia`, e sem ele o Painel
 * mostra a versão de desktop. Responde a `min-width` e `max-width`; o resto
 * fica no caminho seguro (movimento reduzido).
 */
export function stubViewport(initial: number) {
  let width = initial;
  const lists = new Set<{ media: string; notify: () => void }>();

  const matches = (media: string) => {
    const limit = /\((min|max)-width: (\d+)px\)/.exec(media);
    if (!limit) return media.includes('prefers-reduced-motion: reduce');
    return limit[1] === 'min' ? width >= +limit[2] : width <= +limit[2];
  };

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (media: string) => {
      const target = new EventTarget();
      lists.add({
        media,
        notify: () => target.dispatchEvent(new Event('change')),
      });
      return Object.defineProperties(target, {
        media: { value: media },
        matches: { get: () => matches(media) },
      });
    },
  });

  return {
    /** Muda a largura e avisa só quem trocou de resposta, como o navegador. */
    resize(next: number) {
      const before = [...lists].map((list) => matches(list.media));
      width = next;
      act(() => {
        [...lists].forEach((list, i) => {
          if (matches(list.media) !== before[i]) list.notify();
        });
      });
    },
  };
}

export function unstubViewport() {
  delete (window as { matchMedia?: unknown }).matchMedia;
}
