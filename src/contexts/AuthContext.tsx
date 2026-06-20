/**
 * AuthContext — real API-backed authentication.
 *
 * Strategy:
 *  - On mount, calls GET /api/auth/me/ to restore session from the httpOnly JWT cookie.
 *  - login() posts credentials → sets cookie server-side → stores user in state.
 *  - logout() calls the backend to blacklist the refresh token, then clears state.
 *  - The axios interceptor (api.ts) silently refreshes expired access tokens.
 *  - When refresh fails the 'auth:logout' CustomEvent is fired and we clear state.
 */
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import { authService, type ApiUser } from '../services/authService';

interface AuthContextValue {
  currentUser: ApiUser | null;
  /** True para roles `admin` E `dev` — dev é admin++. */
  isAdmin: boolean;
  /** True apenas para role `dev` (dono/criador, imune a ban). */
  isDev: boolean;
  /** Dev OU admin OU editor — pode publicar artigos e acessar /admin (UI adapta). */
  canPublish: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Re-busca o usuário no backend e atualiza o estado.
   *  Usar após mudanças no perfil (avatar, nome, bio) para refletir no
   *  Navbar e outros consumers sem precisar de reload. Silencioso em falha
   *  de rede — mantém o estado atual. */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Dica de sessão (cookie não-httpOnly `has_session`, setado pelo backend no
 * login). O JWT vive em cookie httpOnly — ilegível por JS — então sem este
 * sinal o frontend teria de sondar /auth/me/ em TODA carga; para o visitante
 * anônimo isso são 2 requests natimortos (/me 401 → /refresh 401). A dica nos
 * deixa pular a sondagem quando não há sessão alguma.
 */
function hasSessionHint(): boolean {
  return document.cookie.split('; ').some((c) => c.startsWith('has_session='));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<ApiUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore session on mount — só sonda /me se houver dica de sessão.
  // Visitante anônimo (sem `has_session`) NÃO faz request: elimina os 2× 401
  // natimortos (/me → /refresh) que ocorriam em toda carga pública. Com a dica
  // (access pode estar expirado, mas refresh válido), o /me 401 ainda aciona o
  // interceptor de refresh e restaura a sessão — comportamento preservado.
  useEffect(() => {
    if (!hasSessionHint()) {
      setIsLoading(false);
      return;
    }
    authService
      .me()
      .then((r) => setCurrentUser(r.data))
      .catch(() => setCurrentUser(null))
      .finally(() => setIsLoading(false));
  }, []);

  // Listen for forced-logout events from the axios interceptor
  useEffect(() => {
    const handler = () => setCurrentUser(null);
    window.addEventListener('auth:logout', handler);
    return () => window.removeEventListener('auth:logout', handler);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await authService.login({ email, password });
    setCurrentUser(data);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      /* ignore network errors */
    }
    setCurrentUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await authService.me();
      setCurrentUser(data);
    } catch {
      // Falha silenciosa — não deslogamos o usuário aqui. Se for 401 real,
      // o axios interceptor já dispara 'auth:logout' separadamente.
    }
  }, []);

  // Dev é admin++ (mesmos privilégios + imune a ban). Em qualquer lugar que
  // checa `isAdmin`, dev passa também. `isDev` é exposto separadamente para
  // casos específicos (badge, futura gestão hierárquica de admins).
  const isDev = currentUser?.role === 'dev';
  const isAdmin = isDev || currentUser?.role === 'admin';
  const canPublish = isAdmin || currentUser?.role === 'editor';

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAdmin,
        isDev,
        canPublish,
        isLoading,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
