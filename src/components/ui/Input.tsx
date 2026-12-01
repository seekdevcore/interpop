import type { InputHTMLAttributes } from 'react';
import './Input.css';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  id: string;
}

/**
 * Campo com rótulo e erro. Com `error`, o campo fica `aria-invalid` e a
 * mensagem (id `<id>-error`) entra no `aria-describedby`, junto de alguma
 * descrição que já viesse de quem chama: o leitor de tela lê o erro ao
 * focar o campo (WCAG 3.3.1).
 */
export function Input({
  label,
  error,
  id,
  className = '',
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  ...props
}: InputProps) {
  const errorId = `${id}-error`;
  const describedByAll =
    [describedBy, error ? errorId : undefined].filter(Boolean).join(' ') ||
    undefined;

  return (
    <div
      className={`input-field ${error ? 'input-field--error' : ''} ${className}`}
    >
      {label && (
        <label htmlFor={id} className="input-label">
          {label}
        </label>
      )}
      <input
        id={id}
        className="input-control"
        aria-invalid={error ? true : ariaInvalid}
        aria-describedby={describedByAll}
        {...props}
      />
      {error && (
        <span id={errorId} className="input-error">
          {error}
        </span>
      )}
    </div>
  );
}
