/**
 * AuthContext — real API-backed authentication.
 *
 * Strategy:
 *  - On mount, calls GET /api/auth/me/ to restore session from the httpOnly JWT cookie.
 *  - login() posts credentials → sets cookie server-side → stores user in state.
 *    Com 2FA (ADR-049) o backend pode responder um desafio em vez do usuário:
 *    login() devolve o desafio, ninguém fica logado, e a tela do login chama
 *    completeLogin() depois do segundo fator.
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
import {
  authService,
  isMfaChallenge,
  type ApiUser,
  type MfaChallenge,
} from '../services/authService';
import type { PermissionCode } from '../services/permissionService';
import { removeDraftCopiesOf } from '../utils/draftCopy';

interface AuthContextValue {
  currentUser: ApiUser | null;
  /** "Esta pessoa pode fazer isto?" — pela lista que o servidor mandou na
   *  sessão (ADR-054). Sem sessão ou sem a lista, a resposta é não. É para
   *  escolher o que mostrar: quem decide é o endpoint. O cargo
   *  (`currentUser.role`) só serve para o selo, a assinatura da matéria e a
   *  hierarquia de banimento. */
  can: (code: PermissionCode) => boolean;
  isLoading: boolean;
  /** Devolve `null` quando a sessão abriu, ou o desafio do 2FA quando o
   *  backend pede o segundo fator (aí ninguém fica logado ainda). */
  login: (
    email: string,
    password: string,
    remember?: boolean,
  ) => Promise<MfaChallenge | null>;
  /** Marca o usuário depois do segundo fator (o backend já gravou os
   *  cookies na resposta de login/2fa ou do confirm forçado). */
  completeLogin: (user: ApiUser) => void;
  logout: () => Promise<void>;
  /** Re-busca o usuário no backend e atualiza o estado.
   *  Usar após mudanças no perfil (avatar, nome, bio) para refletir no
   *  Navbar e outros consumers sem precisar de reload. Silencioso em falha
   *  de rede — mantém o estado atual. */
  refreshUser: () => Promise<void>;
  /** Limpa o usuário no front sem chamar o backend. Para quando o servidor
   *  já encerrou a sessão (ex.: troca de senha apaga os cookies). Chamar
   *  logout() nesse caso daria 401 e uma tentativa de refresh à toa. */
  endSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<ApiUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore session on mount
  useEffect(() => {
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

  const login = useCallback(
    async (email: string, password: string, remember = false) => {
      const { data } = await authService.login({ email, password, remember });
      if (isMfaChallenge(data)) return data;
      setCurrentUser(data);
      return null;
    },
    [],
  );

  const completeLogin = useCallback(
    (user: ApiUser) => setCurrentUser(user),
    [],
  );

  // Só aqui as cópias locais do editor são apagadas. Sessão expirada
  // ('auth:logout') e endSession() não são sair da conta: a cópia fica.
  const userId = currentUser?.id;
  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      /* ignore network errors */
    }
    if (userId) removeDraftCopiesOf(userId);
    setCurrentUser(null);
  }, [userId]);

  const endSession = useCallback(() => setCurrentUser(null), []);

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await authService.me();
      setCurrentUser(data);
    } catch {
      // Falha silenciosa — não deslogamos o usuário aqui. Se for 401 real,
      // o axios interceptor já dispara 'auth:logout' separadamente.
    }
  }, []);

  const permissions = currentUser?.permissions;
  const can = useCallback(
    (code: PermissionCode) => permissions?.includes(code) ?? false,
    [permissions],
  );

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        can,
        isLoading,
        login,
        completeLogin,
        logout,
        refreshUser,
        endSession,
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
