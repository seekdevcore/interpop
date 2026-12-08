import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GoogleLinkForm } from '@/components/auth/GoogleLinkForm';
import { GoogleSignIn } from '@/components/auth/GoogleSignIn';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { MfaActivation } from '@/components/mfa/MfaActivation';
import { MfaLoginCode } from '@/components/mfa/MfaLoginCode';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import type { FeedbackPhase } from '@/motion/feedback';
import {
  authService,
  isGoogleLinkRequired,
  isMfaChallenge,
  type ApiUser,
  type MfaChallenge,
} from '@/services/authService';
import { extractApiError } from '@/utils/extractApiError';
import './Auth.css';

/**
 * Login em até duas etapas (ADR-049, Fatia B).
 *
 * A segunda etapa só existe se a resposta do login pedir: `mfa_required`
 * (código do app ou de recuperação) ou `mfa_setup_required` (cargo que
 * exige 2FA e ainda não ativou: o cadastro acontece aqui, com o
 * `mfa_token`). Sem isso o login entra direto, como antes do 2FA.
 *
 * Entrar com Google (ADR-048, Fatia 3b) usa as mesmas etapas: o desafio de
 * 2FA vindo do Google cai no mesmo código ou cadastro. A etapa `ligar` pede
 * a senha da conta que já tem o e-mail do Google, uma vez só.
 */
type Stage =
  | { kind: 'senha' }
  | { kind: 'codigo'; token: string }
  | { kind: 'cadastro'; token: string }
  | { kind: 'ligar'; email: string; linkToken: string };

/** O que Criar conta manda para cá quando o Google precisa de uma etapa. */
interface LoginLocationState {
  notice?: unknown;
  googleLink?: { email?: unknown; link_token?: unknown };
  mfaChallenge?: unknown;
}

const GOOGLE_OFF =
  'Entrar com o Google não está disponível agora. Entre com seu e-mail.';
const GOOGLE_FAILED = 'Não foi possível entrar com o Google. Tente de novo.';

function stageOf(challenge: MfaChallenge): Stage {
  return 'mfa_setup_required' in challenge
    ? { kind: 'cadastro', token: challenge.mfa_token }
    : { kind: 'codigo', token: challenge.mfa_token };
}

/** Etapa inicial: a tela de Criar conta pode mandar a ligação ou o 2FA. */
function initialStage(state: LoginLocationState | null): Stage {
  const link = state?.googleLink;
  if (
    link &&
    typeof link.email === 'string' &&
    typeof link.link_token === 'string'
  ) {
    return { kind: 'ligar', email: link.email, linkToken: link.link_token };
  }
  const challenge = state?.mfaChallenge;
  if (
    challenge &&
    typeof challenge === 'object' &&
    isMfaChallenge(challenge as MfaChallenge)
  ) {
    return stageOf(challenge as MfaChallenge);
  }
  return { kind: 'senha' };
}

const HEADINGS = {
  senha: {
    heading: 'Bem-vindo de volta',
    subheading: 'Entre com sua conta para continuar lendo.',
  },
  codigo: {
    heading: 'Digite o código do app autenticador',
    subheading:
      'Abra o app autenticador no celular e digite o código de 6 dígitos da Interpop.',
  },
  recuperacao: {
    heading: 'Digite um código de recuperação',
    subheading:
      'Use um dos códigos que você guardou ao ativar a verificação. Cada um vale uma vez.',
  },
  cadastro: {
    heading: 'Ative a verificação em duas etapas',
    subheading:
      'O seu cargo exige, além da senha, um código do app autenticador. Leva um minuto.',
  },
  ligar: {
    heading: 'Digite sua senha para ligar ao Google',
  },
};

function linkSubheading(email: string) {
  return `Já existe uma conta Interpop com ${email}. Digite a senha dela uma vez; depois, é só continuar com o Google.`;
}

export function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, completeLogin, refreshUser } = useAuth();
  const locationState = location.state as LoginLocationState | null;
  // Aviso deixado por outra tela (ex.: /perfil depois de trocar a senha).
  const notice =
    typeof locationState?.notice === 'string' ? locationState.notice : '';

  // `remember`: "Lembrar de mim", desmarcado por padrão (plano D2). Fica
  // como estava quando a segunda etapa volta para a senha.
  const [form, setForm] = useState({
    email: '',
    password: '',
    remember: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  // idle → busy (entrando) → done (✓ no botão) → início. Com desafio de
  // 2FA, volta a idle e a tela troca para a segunda etapa.
  const [phase, setPhase] = useState<FeedbackPhase>('idle');
  const loading = phase !== 'idle';
  const [stage, setStage] = useState<Stage>(() => initialStage(locationState));
  const [recovery, setRecovery] = useState(false);
  // Uma credencial do Google por vez: o botão pode responder de novo
  // enquanto a primeira ainda está no servidor.
  const googleBusy = useRef(false);

  // A ligação e o 2FA vindos de Criar conta valem uma vez: o state sai do
  // histórico para o voltar do navegador não reabrir a etapa.
  useEffect(() => {
    if (locationState?.googleLink || locationState?.mfaChallenge) {
      navigate(location.pathname, { replace: true, state: null });
    }
    // Só na montagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ao voltar da segunda etapa o campo da senha só existe depois do render.
  const focusPassword = useRef(false);
  useEffect(() => {
    if (!focusPassword.current) return;
    focusPassword.current = false;
    document.getElementById('password')?.focus();
  });

  const set =
    (field: 'email' | 'password') => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPhase('busy');
    try {
      const challenge = await login(form.email, form.password, form.remember);
      if (!challenge) {
        setPhase('done');
        return;
      }
      setPhase('idle');
      openChallenge(challenge);
    } catch (err: unknown) {
      setError(extractApiError(err, 'Erro inesperado.'));
      setPhase('idle');
    }
  };

  /** Segunda etapa, venha da senha, do Google ou da ligação. */
  function openChallenge(challenge: MfaChallenge) {
    // A senha já cumpriu o papel; o token do desafio vale 5 minutos.
    setForm((f) => ({ ...f, password: '' }));
    setRecovery(false);
    setStage(stageOf(challenge));
  }

  async function handleGoogle(credential: string) {
    if (googleBusy.current) return;
    googleBusy.current = true;
    setError('');
    try {
      const { data } = await authService.googleLogin(credential);
      if (isGoogleLinkRequired(data)) {
        setStage({
          kind: 'ligar',
          email: data.email,
          linkToken: data.link_token,
        });
      } else if (isMfaChallenge(data)) {
        openChallenge(data);
      } else {
        finish(data);
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response
        ?.status;
      setError(
        status === 404 ? GOOGLE_OFF : extractApiError(err, GOOGLE_FAILED),
      );
    } finally {
      googleBusy.current = false;
    }
  }

  /** Recomeça pela senha, com o e-mail preenchido (e um aviso, se houver). */
  function backToPassword(message = '') {
    focusPassword.current = true;
    setForm((f) => ({ ...f, password: '' }));
    setRecovery(false);
    setError(message);
    setStage({ kind: 'senha' });
  }

  function finish(user: ApiUser) {
    completeLogin(user);
    navigate('/');
  }

  if (stage.kind === 'ligar') {
    return (
      <AuthLayout
        heading={HEADINGS.ligar.heading}
        subheading={linkSubheading(stage.email)}
      >
        <GoogleLinkForm
          email={stage.email}
          linkToken={stage.linkToken}
          onSuccess={(data) => {
            if (isMfaChallenge(data)) openChallenge(data);
            else finish(data);
          }}
          onExpired={(message) => backToPassword(message)}
          onCancel={() => backToPassword()}
        />
      </AuthLayout>
    );
  }

  if (stage.kind === 'codigo') {
    const texts = recovery ? HEADINGS.recuperacao : HEADINGS.codigo;
    return (
      <AuthLayout heading={texts.heading} subheading={texts.subheading}>
        <MfaLoginCode
          mfaToken={stage.token}
          recovery={recovery}
          onRecoveryChange={setRecovery}
          onSuccess={finish}
          onExpired={backToPassword}
          onBack={() => backToPassword()}
        />
      </AuthLayout>
    );
  }

  if (stage.kind === 'cadastro') {
    return (
      <AuthLayout {...HEADINGS.cadastro}>
        <MfaActivation
          mfaToken={stage.token}
          headingLevel={2}
          idPrefix="login-mfa"
          layout="auth"
          className="auth-form"
          cancelLabel="Voltar para a senha"
          onCancel={() => backToPassword()}
          onExpired={backToPassword}
          onDone={(result) => {
            // O confirm do cadastro forçado já abriu a sessão (cookies).
            if (result.user) {
              finish(result.user);
              return;
            }
            void refreshUser().then(() => navigate('/'));
          }}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout {...HEADINGS.senha}>
      {/* Fatia 3b (ADR-048): sem VITE_GOOGLE_CLIENT_ID, nada aparece aqui. */}
      <GoogleSignIn onCredential={handleGoogle} />
      <form onSubmit={handleSubmit} className="auth-form" noValidate>
        {notice && !error && (
          <p className="auth-notice" role="status">
            {notice}
          </p>
        )}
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
          value={form.email}
          onChange={set('email')}
          autoComplete="email"
          required
        />

        <div className="auth-password-field">
          <Input
            id="password"
            type={showPassword ? 'text' : 'password'}
            label="Senha"
            placeholder="••••••••"
            value={form.password}
            onChange={set('password')}
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            className="auth-password-toggle"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
          >
            {showPassword ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>

        <div className="auth-form__row auth-form__row--remember">
          <label className="auth-checkbox" htmlFor="login-remember">
            <input
              id="login-remember"
              name="remember"
              type="checkbox"
              checked={form.remember}
              onChange={(e) =>
                setForm((f) => ({ ...f, remember: e.target.checked }))
              }
            />
            <span>Lembrar de mim</span>
          </label>
          <Link to="/recuperar-senha" className="auth-link">
            Esqueceu a senha?
          </Link>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          spring
          feedback={phase}
          onFeedbackEnd={() => navigate('/')}
          disabled={loading}
        >
          {loading ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>

      <p className="auth-switch">
        Não tem uma conta?{' '}
        <Link to="/cadastro" className="auth-link auth-link--strong">
          Criar conta grátis
        </Link>
      </p>
    </AuthLayout>
  );
}
