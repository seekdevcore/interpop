import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import type { FeedbackPhase } from '@/motion/feedback';
import { authService } from '@/services/authService';
import { AuthSuccess } from './AuthSuccess';
import './Auth.css';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  // idle → busy (enviando) → done (✓ no botão) → tela de sucesso
  const [phase, setPhase] = useState<FeedbackPhase>('idle');
  const loading = phase !== 'idle';
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPhase('busy');
    try {
      await authService.requestPasswordReset(email);
      setPhase('done');
    } catch {
      setError('Não foi possível processar a solicitação. Tente novamente.');
      setPhase('idle');
    }
  };

  if (sent) {
    return (
      <AuthLayout
        heading="Verifique seu e-mail"
        subheading="Se o endereço existir, você receberá as instruções em instantes."
      >
        <AuthSuccess
          message="Confira sua caixa de entrada (e a pasta de spam, se necessário)."
          linkLabel="Voltar para o login"
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      heading="Recuperar senha"
      subheading="Informe seu e-mail e enviaremos um link para criar uma nova senha."
    >
      <form onSubmit={handleSubmit} className="auth-form" noValidate>
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}

        <Input
          id="email"
          type="email"
          label="E-mail"
          placeholder="seu@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          spring
          feedback={phase}
          onFeedbackEnd={() => setSent(true)}
          disabled={loading || !email.trim()}
        >
          {loading ? 'Enviando…' : 'Enviar link de recuperação'}
        </Button>
      </form>

      <p className="auth-switch">
        Lembrou a senha?{' '}
        <Link to="/login" className="auth-link auth-link--strong">
          Entrar
        </Link>
      </p>
    </AuthLayout>
  );
}
