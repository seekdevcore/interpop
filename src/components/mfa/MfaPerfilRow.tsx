import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Info, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import type { MfaStatus } from '@/services/authService';
import { mfaService } from '@/services/mfaService';
import { extractApiError } from '@/utils/extractApiError';
import { formatDateShort } from '@/utils/formatDate';
import { normalizeCode } from '@/utils/mfaCode';
import { CodeField } from './CodeField';
import { MfaActivation } from './MfaActivation';
import { RecoveryCodes } from './RecoveryCodes';
import {
  MSG_SENHA_VAZIA,
  codeError,
  errorClass,
  errorFields,
  focusById,
} from './validacao';
import './mfa.css';

interface MfaPerfilRowProps {
  /** Vem do /me. Sem ele o backend ainda não tem 2FA. */
  mfa?: MfaStatus;
  onChanged: () => Promise<void> | void;
}

/**
 * Linha "Verificação em duas etapas" do /perfil (ADR-049, Fatia B).
 *
 * O gate é o /me: sem o campo `mfa` a linha fica como antes do 2FA
 * ("Desativada", "Em breve" e o botão sem ação). Assim o front pode ir ao
 * ar antes do backend sem oferecer uma proteção que não existe.
 */
export function MfaPerfilRow({ mfa, onChanged }: MfaPerfilRowProps) {
  if (!mfa) return <EmBreveRow />;
  return <MfaRow mfa={mfa} onChanged={onChanged} />;
}

function EmBreveRow() {
  return (
    <div className="perfil-conta__row">
      <span className="perfil-conta__tile" aria-hidden="true">
        <ShieldCheck size={18} />
      </span>
      <div className="perfil-conta__text">
        <h3 className="perfil-conta__label">Verificação em duas etapas</h3>
        <p className="perfil-conta__value">Desativada</p>
        <p id="perfil-2fa-dica" className="perfil-conta__dica">
          Em breve: além da senha, o login vai pedir um código do app
          autenticador.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="perfil-conta__trigger"
        aria-disabled="true"
        aria-describedby="perfil-2fa-dica"
      >
        Ativar
      </Button>
    </div>
  );
}

type Mode = 'idle' | 'ativar' | 'regenerar' | 'desativar';
type FocusTarget = 'ativar' | 'gerar' | 'desativar';

function MfaRow({ mfa, onChanged }: Required<MfaPerfilRowProps>) {
  // A linha muda na hora em que o servidor confirma; o /me recarregado
  // (onChanged) chega depois. Quando ele chega, `mfa` é outro objeto e o
  // valor do servidor volta a valer.
  const [override, setOverride] = useState<{
    base: MfaStatus;
    value: MfaStatus;
  } | null>(null);
  const status = override?.base === mfa ? override.value : mfa;

  const [mode, setMode] = useState<Mode>('idle');
  const [message, setMessage] = useState('');
  const [newCodes, setNewCodes] = useState<string[] | null>(null);

  const ativarRef = useRef<HTMLButtonElement>(null);
  const gerarRef = useRef<HTMLButtonElement>(null);
  const desativarRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<FocusTarget | null>(null);
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    ({ ativar: ativarRef, gerar: gerarRef, desativar: desativarRef })[
      target
    ].current?.focus();
  });

  function open(next: Mode) {
    setMessage('');
    setNewCodes(null);
    setMode(next);
  }

  function close(focus: FocusTarget, msg = '') {
    pendingFocus.current = focus;
    setNewCodes(null);
    setMode('idle');
    setMessage(msg);
  }

  const valueText = status.enabled
    ? status.confirmed_at
      ? `Ativada desde ${formatDateShort(status.confirmed_at)}`
      : 'Ativada'
    : 'Desativada';

  const dica = status.enabled
    ? status.required
      ? 'Obrigatória para o seu cargo, por isso não dá para desativar.'
      : 'O login pede a senha e um código do app autenticador.'
    : status.required
      ? 'Obrigatória para o seu cargo: no próximo login, o site vai pedir a ativação.'
      : 'Além da senha, o login passa a pedir um código do app autenticador.';

  return (
    <>
      <div className="perfil-conta__row">
        <span className="perfil-conta__tile" aria-hidden="true">
          <ShieldCheck size={18} />
        </span>
        <div className="perfil-conta__text">
          <h3 className="perfil-conta__label">Verificação em duas etapas</h3>
          <p className="perfil-conta__value">{valueText}</p>
          <p id="perfil-2fa-dica" className="perfil-conta__dica">
            {dica}
          </p>
          <p className="mfa-status mfa-status--linha" role="status">
            {message}
          </p>
        </div>

        {mode === 'idle' &&
          (status.enabled ? (
            <div className="perfil-conta__acoes">
              <Button
                ref={gerarRef}
                type="button"
                variant="outline"
                size="sm"
                className="perfil-conta__trigger"
                onClick={() => open('regenerar')}
              >
                Gerar novos códigos
              </Button>
              {!status.required && (
                <Button
                  ref={desativarRef}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="perfil-conta__trigger"
                  onClick={() => open('desativar')}
                >
                  Desativar
                </Button>
              )}
            </div>
          ) : (
            <Button
              ref={ativarRef}
              type="button"
              variant="outline"
              size="sm"
              className="perfil-conta__trigger"
              aria-describedby="perfil-2fa-dica"
              onClick={() => open('ativar')}
            >
              Ativar
            </Button>
          ))}
      </div>

      {mode === 'ativar' && (
        <MfaActivation
          headingLevel={4}
          idPrefix="perfil-2fa"
          layout="perfil"
          className="perfil-senha"
          onCancel={() => close('ativar')}
          onConfirmed={() => {
            setOverride({
              base: mfa,
              value: {
                ...mfa,
                enabled: true,
                confirmed_at: new Date().toISOString(),
              },
            });
            void onChanged();
          }}
          onDone={() => close('gerar', 'Verificação em duas etapas ativada.')}
        />
      )}

      {mode === 'regenerar' &&
        (newCodes ? (
          <div className="perfil-senha">
            <RecoveryCodes
              codes={newCodes}
              headingLevel={4}
              idPrefix="perfil-2fa-novos"
              layout="perfil"
              onDone={() =>
                close(
                  'gerar',
                  'Novos códigos gerados. Os antigos deixaram de valer.',
                )
              }
            />
          </div>
        ) : (
          <MfaCheckForm
            idPrefix="perfil-2fa-gerar"
            label="Gerar novos códigos"
            submitLabel="Gerar códigos"
            busyLabel="Gerando…"
            callout={
              <p className="perfil-callout">
                <Info size={16} aria-hidden="true" />
                Os códigos antigos deixam de valer.
              </p>
            }
            onCancel={() => close('gerar')}
            onSubmit={async (password, code) => {
              const { data } = await mfaService.regenerateRecoveryCodes(
                password,
                code,
              );
              setNewCodes(data.recovery_codes);
            }}
          />
        ))}

      {mode === 'desativar' && (
        <MfaCheckForm
          idPrefix="perfil-2fa-desativar"
          label="Desativar a verificação em duas etapas"
          submitLabel="Desativar"
          busyLabel="Desativando…"
          onCancel={() => close('desativar')}
          onSubmit={async (password, code) => {
            await mfaService.disable(password, code);
            setOverride({
              base: mfa,
              value: { ...mfa, enabled: false, confirmed_at: null },
            });
            close('ativar', 'Verificação em duas etapas desativada.');
            void onChanged();
          }}
        />
      )}
    </>
  );
}

interface MfaCheckFormProps {
  idPrefix: string;
  /** Nome acessível do formulário. */
  label: string;
  submitLabel: string;
  busyLabel: string;
  callout?: ReactNode;
  onCancel: () => void;
  /** Recebe o código já normalizado. Se rejeitar, o erro aparece aqui. */
  onSubmit: (password: string, code: string) => Promise<void>;
}

/** Senha atual + código (do app ou de recuperação): gerar e desativar. */
function MfaCheckForm({
  idPrefix,
  label,
  submitLabel,
  busyLabel,
  callout,
  onCancel,
  onSubmit,
}: MfaCheckFormProps) {
  const pwId = `${idPrefix}-senha`;
  const codeId = `${idPrefix}-codigo`;
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    focusById(pwId);
  }, [pwId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password) {
      setError(MSG_SENHA_VAZIA);
      focusById(pwId);
      return;
    }
    const invalid = codeError(code, recovery);
    if (invalid) {
      setError(invalid);
      focusById(codeId);
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onSubmit(password, normalizeCode(code));
    } catch (err) {
      setError(extractApiError(err, 'Não deu para concluir. Tente de novo.'));
      setBusy(false);
      focusById(errorFields(err).includes('current_password') ? pwId : codeId);
    }
  }

  return (
    <form
      className="perfil-senha"
      aria-label={label}
      onSubmit={handleSubmit}
      noValidate
    >
      {callout}
      <Input
        id={pwId}
        label="Senha atual"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
        required
      />
      <CodeField
        id={codeId}
        value={code}
        onChange={setCode}
        recovery={recovery}
        onRecoveryChange={(next) => {
          setError('');
          setRecovery(next);
        }}
      />
      {error && (
        <p className={errorClass('perfil')} role="alert">
          {error}
        </p>
      )}
      <div className="perfil-senha__acoes">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? busyLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}
