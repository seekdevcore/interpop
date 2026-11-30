import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
  mfaService,
  type MfaConfirmResult,
  type MfaSetup,
} from '@/services/mfaService';
import { extractApiError } from '@/utils/extractApiError';
import { normalizeCode } from '@/utils/mfaCode';
import { CodeField } from './CodeField';
import { RecoveryCodes } from './RecoveryCodes';
import { SetupQr } from './SetupQr';
import { StepHeading, type HeadingLevel } from './StepHeading';
import {
  MSG_SENHA_VAZIA,
  MSG_TOKEN_VENCIDO,
  codeError,
  errorClass,
  focusById,
  httpStatus,
  type MfaLayout,
} from './validacao';
import './mfa.css';

type Step = 'senha' | 'preparando' | 'qr' | 'codigos';

interface MfaActivationProps {
  /** Com token: cadastro forçado no login (sem senha, o token prova quem é).
   *  Sem token: ativação pelo /perfil, que começa pela senha atual. */
  mfaToken?: string;
  headingLevel: HeadingLevel;
  idPrefix: string;
  layout: MfaLayout;
  className?: string;
  cancelLabel?: string;
  onCancel: () => void;
  /** O servidor já ativou: chamado antes de mostrar os códigos. */
  onConfirmed?: (result: MfaConfirmResult) => void;
  /** "Concluir" depois de "Guardei os códigos". */
  onDone: (result: MfaConfirmResult) => void;
  /** Só com token: o token venceu ou o setup falhou; recomeçar pela senha. */
  onExpired?: (message: string) => void;
}

/**
 * Ativação do 2FA (ADR-049): senha atual → QR e primeiro código → códigos
 * de recuperação. No cadastro forçado do login o primeiro passo não existe:
 * o `mfa_token` do login já provou a senha.
 *
 * O primeiro código precisa vir do app (sem a troca para código de
 * recuperação): é ele que prova que o app leu o QR.
 */
export function MfaActivation({
  mfaToken,
  headingLevel,
  idPrefix,
  layout,
  className,
  cancelLabel = 'Cancelar',
  onCancel,
  onConfirmed,
  onDone,
  onExpired,
}: MfaActivationProps) {
  const pwId = `${idPrefix}-senha`;
  const codeId = `${idPrefix}-codigo`;
  const counterId = `${idPrefix}-passo`;
  const total = mfaToken ? 2 : 3;

  const [step, setStep] = useState<Step>(mfaToken ? 'preparando' : 'senha');
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<MfaConfirmResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Foco quando o passo troca: o elemento novo só existe depois do render.
  const qrHeadingRef = useRef<HTMLHeadingElement>(null);
  const pendingFocus = useRef<'senha' | 'qr' | null>(mfaToken ? null : 'senha');
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === 'senha') focusById(pwId);
    else qrHeadingRef.current?.focus();
  });

  // Cadastro forçado: pede o QR assim que monta. O callback vai por ref
  // para o efeito não rodar de novo quando o pai renderiza.
  const onExpiredRef = useRef(onExpired);
  useEffect(() => {
    onExpiredRef.current = onExpired;
  });
  useEffect(() => {
    if (!mfaToken) return;
    let ignore = false;
    mfaService.setup({ mfa_token: mfaToken }).then(
      ({ data }) => {
        if (ignore) return;
        pendingFocus.current = 'qr';
        setSetup(data);
        setStep('qr');
      },
      (err: unknown) => {
        if (ignore) return;
        onExpiredRef.current?.(
          httpStatus(err) === 401
            ? MSG_TOKEN_VENCIDO
            : extractApiError(
                err,
                'Não deu para preparar o QR. Entre com a senha de novo.',
              ),
        );
      },
    );
    return () => {
      ignore = true;
    };
  }, [mfaToken]);

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!password) {
      setError(MSG_SENHA_VAZIA);
      focusById(pwId);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { data } = await mfaService.setup({ current_password: password });
      pendingFocus.current = 'qr';
      setPassword('');
      setSetup(data);
      setStep('qr');
    } catch (err) {
      setError(extractApiError(err, 'Não deu para começar a ativação.'));
      focusById(pwId);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    const invalid = codeError(code, false);
    if (invalid) {
      setError(invalid);
      focusById(codeId);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const totp = normalizeCode(code);
      const { data } = mfaToken
        ? await mfaService.confirm(totp, mfaToken)
        : await mfaService.confirm(totp);
      setResult(data);
      setStep('codigos');
      setBusy(false);
      onConfirmed?.(data);
    } catch (err) {
      if (mfaToken && httpStatus(err) === 401) {
        onExpired?.(MSG_TOKEN_VENCIDO);
        return;
      }
      setError(extractApiError(err, 'Não deu para confirmar o código.'));
      setBusy(false);
      focusById(codeId);
    }
  }

  const counter = (n: number) => (
    <p id={counterId} className="mfa-passo__contador">
      Passo {n} de {total}
    </p>
  );

  const errorMsg = error && (
    <p className={errorClass(layout)} role="alert">
      {error}
    </p>
  );

  // Perfil: "Cancelar" ao lado do envio, como no painel da senha. Login:
  // envio largo e, abaixo, a volta para a senha como link.
  const actions = (submit: string, submitBusy: string) =>
    layout === 'perfil' ? (
      <div className="perfil-senha__acoes">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? submitBusy : submit}
        </Button>
      </div>
    ) : (
      <>
        <Button type="submit" size="lg" fullWidth disabled={busy}>
          {busy ? submitBusy : submit}
        </Button>
        <BackLink label={cancelLabel} onClick={onCancel} />
      </>
    );

  if (step === 'codigos' && result) {
    return (
      <div className={className}>
        {counter(total)}
        <RecoveryCodes
          codes={result.recovery_codes}
          headingLevel={headingLevel}
          idPrefix={idPrefix}
          layout={layout}
          describedBy={counterId}
          onDone={() => onDone(result)}
        />
      </div>
    );
  }

  if (step === 'senha') {
    return (
      <form
        className={className}
        aria-label="Ativar a verificação em duas etapas"
        onSubmit={submitPassword}
        noValidate
      >
        {counter(1)}
        <StepHeading level={headingLevel} describedBy={counterId}>
          Confirme a sua senha
        </StepHeading>
        <p className="mfa-texto">
          Antes de ligar a verificação, confirme que é você.
        </p>
        <Input
          id={pwId}
          label="Senha atual"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        {errorMsg}
        {actions('Continuar', 'Conferindo…')}
      </form>
    );
  }

  if (step === 'preparando' || !setup) {
    return (
      <div className={className}>
        {counter(1)}
        <p className="mfa-texto" role="status">
          Preparando o QR…
        </p>
        {layout === 'auth' && (
          <BackLink label={cancelLabel} onClick={onCancel} />
        )}
      </div>
    );
  }

  return (
    <form
      className={className}
      aria-label="Ligar o app autenticador"
      onSubmit={submitCode}
      noValidate
    >
      {counter(mfaToken ? 1 : 2)}
      <StepHeading
        level={headingLevel}
        ref={qrHeadingRef}
        describedBy={counterId}
      >
        Escaneie o QR com o app autenticador
      </StepHeading>
      <p className="mfa-texto">
        No celular, abra um app autenticador (Google Authenticator, Microsoft
        Authenticator ou outro), adicione uma conta e aponte a câmera para o QR.
        Depois digite o código que o app mostrar.
      </p>
      <SetupQr setup={setup} />
      <CodeField id={codeId} value={code} onChange={setCode} />
      {errorMsg}
      {actions('Ativar', 'Ativando…')}
    </form>
  );
}

function BackLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <p className="mfa-voltar">
      <button
        type="button"
        className="auth-link auth-link--btn"
        onClick={onClick}
      >
        {label}
      </button>
    </p>
  );
}
