import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { ApiUser } from '@/services/authService';
import { mfaService } from '@/services/mfaService';
import { extractApiError } from '@/utils/extractApiError';
import { normalizeCode } from '@/utils/mfaCode';
import { CodeField } from './CodeField';
import {
  MSG_TOKEN_VENCIDO,
  codeError,
  focusById,
  httpStatus,
} from './validacao';
import './mfa.css';

const CODE_ID = 'login-mfa-codigo';

interface MfaLoginCodeProps {
  mfaToken: string;
  /** Fica no pai porque o título da tela (h1) muda junto. */
  recovery: boolean;
  onRecoveryChange: (recovery: boolean) => void;
  onSuccess: (user: ApiUser) => void;
  /** 401: o token venceu (5 min) ou houve 5 códigos errados. */
  onExpired: (message: string) => void;
  onBack: () => void;
}

/** Segunda etapa do login: código do app ou código de recuperação. */
export function MfaLoginCode({
  mfaToken,
  recovery,
  onRecoveryChange,
  onSuccess,
  onExpired,
  onBack,
}: MfaLoginCodeProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    focusById(CODE_ID);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = codeError(code, recovery);
    if (invalid) {
      setError(invalid);
      focusById(CODE_ID);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { data } = await mfaService.verifyLogin(
        mfaToken,
        normalizeCode(code),
      );
      onSuccess(data);
    } catch (err) {
      if (httpStatus(err) === 401) {
        onExpired(MSG_TOKEN_VENCIDO);
        return;
      }
      setError(extractApiError(err, 'Não deu para conferir o código.'));
      setBusy(false);
      focusById(CODE_ID);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="auth-form" noValidate>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}

      <CodeField
        id={CODE_ID}
        value={code}
        onChange={setCode}
        recovery={recovery}
        onRecoveryChange={(next) => {
          setError('');
          onRecoveryChange(next);
        }}
      />

      <Button type="submit" size="lg" fullWidth disabled={busy}>
        {busy ? 'Conferindo…' : 'Confirmar'}
      </Button>

      <p className="mfa-voltar">
        <button
          type="button"
          className="auth-link auth-link--btn"
          onClick={onBack}
        >
          Voltar para a senha
        </button>
      </p>
    </form>
  );
}
