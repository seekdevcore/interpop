/**
 * Tela de sucesso de Recuperar senha e Redefinir senha: ✓ cortado no
 * círculo, mensagem e botão para o login. O espaço entre eles vem só do
 * `gap` de `.auth-success` (réplica v10, `patch_success_center.py`).
 */
import { ButtonLink } from '@/components/ui/ButtonLink';

interface AuthSuccessProps {
  message: string;
  linkLabel: string;
}

export function AuthSuccess({ message, linkLabel }: AuthSuccessProps) {
  return (
    <div className="auth-success">
      <svg
        width="40"
        height="40"
        viewBox="2.25 2.25 19.5 19.5"
        fill="none"
        stroke="var(--clr-success-icon)"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
      <p>{message}</p>
      <ButtonLink to="/login" spring>
        {linkLabel}
      </ButtonLink>
    </div>
  );
}
