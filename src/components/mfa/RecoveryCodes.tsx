import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { RECOVERY_FILENAME, recoveryCodesText } from '@/utils/mfaCode';
import { StepHeading, type HeadingLevel } from './StepHeading';
import { errorClass, focusById, type MfaLayout } from './validacao';

interface RecoveryCodesProps {
  codes: string[];
  headingLevel: HeadingLevel;
  idPrefix: string;
  layout: MfaLayout;
  /** id do contador de passos, quando os códigos fecham a ativação. */
  describedBy?: string;
  onDone: () => void;
}

/**
 * Os 10 códigos de recuperação. O servidor só os mostra nesta resposta,
 * então "Concluir" exige marcar "Guardei os códigos": quem fecha sem
 * guardar e perde o celular fica sem conta.
 *
 * "Concluir" usa aria-disabled (e não disabled) para continuar focável e
 * explicar, ao ser clicado, o que falta (padrão do botão "Ativar" antigo).
 */
export function RecoveryCodes({
  codes,
  headingLevel,
  idPrefix,
  layout,
  describedBy,
  onDone,
}: RecoveryCodesProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const checkId = `${idPrefix}-guardei`;
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setStatus('Códigos copiados.');
    } catch {
      setStatus('Não deu para copiar. Use "Baixar .txt" ou anote os códigos.');
    }
  }

  function download() {
    const blob = new Blob([recoveryCodesText(codes)], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = RECOVERY_FILENAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revogar na hora corta o download em alguns navegadores.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Arquivo ${RECOVERY_FILENAME} gerado.`);
  }

  function finish() {
    if (!saved) {
      setError('Marque “Guardei os códigos” para concluir.');
      focusById(checkId);
      return;
    }
    onDone();
  }

  const concluir = (
    <Button
      type="button"
      size={layout === 'auth' ? 'lg' : 'md'}
      fullWidth={layout === 'auth'}
      aria-disabled={!saved}
      onClick={finish}
    >
      Concluir
    </Button>
  );

  return (
    <>
      <StepHeading
        level={headingLevel}
        ref={headingRef}
        describedBy={describedBy}
      >
        Guarde os códigos de recuperação
      </StepHeading>
      <p className="mfa-texto">
        Se perder o celular, cada código abre a sua conta uma vez. Guarde fora
        do celular, num lugar seguro: eles não vão aparecer de novo.
      </p>

      <ol className="mfa-codes" aria-label="Códigos de recuperação">
        {codes.map((code, i) => (
          <li key={`${i}-${code}`}>
            <code>{code}</code>
          </li>
        ))}
      </ol>

      <div className="mfa-linha-acoes">
        <Button type="button" variant="outline" size="sm" onClick={copy}>
          Copiar
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={download}>
          Baixar .txt
        </Button>
      </div>
      <p className="mfa-status" role="status">
        {status}
      </p>

      <div className="mfa-check">
        <input
          id={checkId}
          type="checkbox"
          checked={saved}
          onChange={(e) => {
            setSaved(e.target.checked);
            if (e.target.checked) setError('');
          }}
        />
        <label htmlFor={checkId}>Guardei os códigos</label>
      </div>

      {error && (
        <p className={errorClass(layout)} role="alert">
          {error}
        </p>
      )}

      {layout === 'auth' ? (
        concluir
      ) : (
        <div className="perfil-senha__acoes">{concluir}</div>
      )}
    </>
  );
}
