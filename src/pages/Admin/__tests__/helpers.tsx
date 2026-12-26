/** Apoio dos testes do Painel: contas, sessão, listas da API e rota. */
import { vi } from 'vitest';
import { render } from '@testing-library/react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import type { ApiUser } from '@/services/authService';
import { useAuth } from '@/contexts/AuthContext';
import { Admin } from '../index';

export type Role = ApiUser['role'];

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

export function mockAuth(role: Role) {
  const isDev = role === 'dev';
  const isAdmin = isDev || role === 'admin';
  vi.mocked(useAuth).mockReturnValue({
    currentUser: makeUser('1', role, 'Ana Souza'),
    isDev,
    isAdmin,
    canPublish: isAdmin || role === 'editor',
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    refreshUser: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>);
}

/** Mostra o endereço atual e faz as vezes do botão Voltar do navegador. */
function BrowserBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <output data-testid="endereco">{pathname}</output>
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
