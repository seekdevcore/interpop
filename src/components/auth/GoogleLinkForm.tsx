import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { authService, type LoginResponse } from '@/services/authService';
import { extractApiError } from '@/utils/extractApiError';

interface GoogleLinkFormProps {
  email: string;
  linkToken: string;
  /** A ligação deu certo: usuário (sessão aberta) ou desafio de 2FA. */
  onSuccess: (data: LoginResponse) => void;
  /** O `link_token` venceu (10 min): volta para Entrar com o aviso. */
  onExpired: (message: string) => void;
  onCancel: () => void;
}

const EMPTY_PASSWORD = 'Digite a sua senha.';
const PASSWORD_ID = 'link-password';

function focusPassword() {
  document.getElementById(PASSWORD_ID)?.focus();
}

/**
 * "Digite sua senha para ligar ao Google" (ADR-048, caso 3).
 *
 * Já existe uma conta com o e-mail do Google, sem Google ligado. O cadastro
 * não confirma o e-mail, então a senha dessa conta prova que ela é de quem
 * está entrando. Erro fica no campo (`aria-describedby`) e o foco volta
 * para ele, onde o leitor de tela lê a mensagem.
 */
export function GoogleLinkForm({
  email,
  linkToken,
  onSuccess,
  onExpired,
  onCancel,
}: GoogleLinkFormProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const focusAfterError = useRef(false);

  useEffect(() => {
    focusPassword();
  }, []);

  useEffect(() => {
    if (!focusAfterError.current) return;
    focusAfterError.current = false;
    focusPassword();
  });

  function showError(message: string) {
    setError(message);
    focusAfterError.current = true;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!password) {
      showError(EMPTY_PASSWORD);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { data } = await authService.googleLink(linkToken, password);
      onSuccess(data);
    } catch (err: unknown) {
      setBusy(false);
      const data = (err as { response?: { data?: { code?: unknown } } })
        ?.response?.data;
      const message = extractApiError(
        err,
        'Não foi possível ligar a conta. Tente de novo.',
      );
      if (data?.code === 'link_expired') {
        onExpired(message);
        return;
      }
      setPassword('');
      showError(message);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="auth-form" noValidate>
      <Input
        id="link-email"
        type="email"
        label="E-mail"
        value={email}
        readOnly
        autoComplete="username"
      />
      <Input
        id={PASSWORD_ID}
        type="password"
        label="Senha"
        placeholder="••••••••"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          if (error) setError('');
        }}
        autoComplete="current-password"
        error={error || undefined}
        required
      />
      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        disabled={busy}
      >
        {busy ? 'Ligando…' : 'Ligar e entrar'}
      </Button>
      <div className="auth-form__row">
        <Link to="/recuperar-senha" className="auth-link">
          Esqueceu a senha?
        </Link>
        <button
          type="button"
          className="auth-link auth-link--btn"
          onClick={onCancel}
          disabled={busy}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
