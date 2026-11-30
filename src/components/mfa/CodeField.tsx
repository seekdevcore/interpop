import { Input } from '@/components/ui/Input';
import { focusById } from './validacao';

interface CodeFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  recovery?: boolean;
  /** Sem isto não há a troca para o código de recuperação: o primeiro
   *  código da ativação precisa vir do app, para provar que ele leu o QR. */
  onRecoveryChange?: (recovery: boolean) => void;
}

/**
 * Campo único do código (ADR-049). Nada de seis caixinhas: um campo só
 * aceita colar e o preenchimento do iOS/Android (`one-time-code`).
 *
 * Sem `maxLength` e sem filtrar o que se digita: "123 456" e "123-456"
 * entram como vieram e a normalização acontece no envio (WCAG 3.3.8).
 */
export function CodeField({
  id,
  value,
  onChange,
  recovery = false,
  onRecoveryChange,
}: CodeFieldProps) {
  function toggle() {
    onChange('');
    onRecoveryChange?.(!recovery);
    // O <input> é o mesmo elemento nos dois modos (mudam rótulo e
    // atributos), então o foco pode voltar a ele já.
    focusById(id);
  }

  return (
    <div className="mfa-campo">
      <Input
        id={id}
        label={recovery ? 'Código de recuperação' : 'Código de 6 dígitos'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={recovery ? 'text' : 'numeric'}
        autoComplete={recovery ? 'off' : 'one-time-code'}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
      />
      {onRecoveryChange && (
        <button type="button" className="mfa-link" onClick={toggle}>
          {recovery ? 'Usar o código do app' : 'Usar um código de recuperação'}
        </button>
      )}
    </div>
  );
}
