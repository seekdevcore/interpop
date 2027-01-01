import type { ReactNode } from 'react';
import '@/components/ui/Input.css';

interface ControlProps {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

interface FieldProps {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  /** Inválido por um motivo que outro elemento explica: os ids dele. */
  invalidBy?: string;
  /** Conta os caracteres de `text`, até `max` quando há limite. */
  count?: { text: string; max?: number };
  children: (control: ControlProps) => ReactNode;
}

/** Rótulo, contador e erro, ligados ao controle. */
export function Field({
  id,
  label,
  required,
  error,
  invalidBy,
  count,
  children,
}: FieldProps) {
  const describedBy = [
    error && `${id}-error`,
    invalidBy,
    count?.max && `${id}-count`,
  ].filter(Boolean);

  return (
    <div className="input-field">
      <div className="create-post__label-row">
        <label className="input-label" htmlFor={id}>
          {label}
          {required && <RequiredMark />}
        </label>
        {count && (
          <span className="create-post__count">
            {count.max ? (
              <>
                <span aria-hidden="true">
                  {count.text.length}/{count.max}
                </span>
                <span id={`${id}-count`} className="create-post__sr">
                  {count.text.length} de {count.max} caracteres
                </span>
              </>
            ) : (
              `${count.text.length.toLocaleString('pt-BR')} ${count.text.length === 1 ? 'caractere' : 'caracteres'}`
            )}
          </span>
        )}
      </div>
      {children({
        id,
        'aria-invalid': error || invalidBy ? true : undefined,
        'aria-describedby': describedBy.join(' ') || undefined,
      })}
      {error && (
        <span id={`${id}-error`} className="input-error">
          {error}
        </span>
      )}
    </div>
  );
}

export function RequiredMark() {
  return (
    <>
      {' '}
      <b className="create-post__required">*</b>
    </>
  );
}
