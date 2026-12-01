import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GoogleSignIn } from '@/components/auth/GoogleSignIn';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { LegalContent } from '@/pages/Legal/LegalContent';
import { useAuth } from '@/contexts/AuthContext';
import type { FeedbackPhase } from '@/motion/feedback';
import {
  authService,
  isGoogleLinkRequired,
  isMfaChallenge,
} from '@/services/authService';
import { extractApiError } from '@/utils/extractApiError';
import { PasswordChecklist } from '@/components/ui/PasswordChecklist';
import { isPasswordStrong } from '@/utils/passwordRules';
import './Auth.css';

interface RegisterForm {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
  confirm: string;
}

type Field = keyof RegisterForm;
type FieldErrors = Partial<Record<Field, string>>;
type Step = 1 | 2 | 3;

/** Qual documento legal está aberto no modal — `null` significa fechado. */
type OpenDoc = null | 'termos' | 'privacidade';

/**
 * As 3 etapas, cada uma cabendo numa tela de notebook ou de celular sem
 * rolar. `label` é o nome curto do indicador; `title`, o do título da etapa.
 */
const STEPS: ReadonlyArray<{
  label: string;
  title: string;
  fields: readonly Field[];
}> = [
  { label: 'Conta', title: 'Sua conta', fields: ['email'] },
  {
    label: 'Perfil',
    title: 'Seu perfil',
    fields: ['firstName', 'lastName', 'username'],
  },
  { label: 'Senha', title: 'Sua senha', fields: ['password', 'confirm'] },
];

const FIELD_ORDER = STEPS.flatMap((s) => s.fields);
const stepOf = (field: Field) =>
  (STEPS.findIndex((s) => s.fields.includes(field)) + 1) as Step;

/** Chaves de erro do RegisterSerializer → campos deste formulário. */
const API_FIELD: Record<string, Field> = {
  email: 'email',
  first_name: 'firstName',
  last_name: 'lastName',
  username: 'username',
  password: 'password',
  password2: 'confirm',
};

// Mesmas frases do backend (DRF em pt-BR e RegisterSerializer), para o erro
// não mudar de texto entre a checagem da etapa e a do envio.
const BLANK = 'Este campo não pode ser em branco.';
const BAD_EMAIL = 'Insira um endereço de email válido.';
const BAD_USERNAME =
  'Use apenas letras, números, ponto, hífen ou underline (sem espaços).';
const MISMATCH = 'As senhas não coincidem.';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[A-Za-z0-9_.-]+$/;

/** Checagens que não precisam do backend. E-mail e usuário em uso só são
 *  conhecidos no envio final (D3). */
function validateStep(step: Step, form: RegisterForm): FieldErrors {
  const errors: FieldErrors = {};
  if (step === 1) {
    const email = form.email.trim();
    if (!email) errors.email = BLANK;
    else if (!EMAIL_RE.test(email)) errors.email = BAD_EMAIL;
  } else if (step === 2) {
    if (!form.firstName.trim()) errors.firstName = BLANK;
    if (!form.lastName.trim()) errors.lastName = BLANK;
    const username = form.username.trim();
    if (!username) errors.username = BLANK;
    else if (!USERNAME_RE.test(username)) errors.username = BAD_USERNAME;
  }
  return errors;
}

/** Erros por campo de um 400 do cadastro (`{campo: [mensagens]}`). */
function fieldErrorsFrom(err: unknown): FieldErrors {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const errors: FieldErrors = {};
  for (const [key, value] of Object.entries(data)) {
    const field = API_FIELD[key];
    if (!field) continue;
    const messages = Array.isArray(value)
      ? value.map(String)
      : typeof value === 'string'
        ? [value]
        : [];
    if (messages.length > 0) errors[field] = messages.join(' ');
  }
  return errors;
}

const NARROW = '(max-width: 480px)';

/**
 * Tela estreita: Continuar fica em cima de Voltar. A ordem no DOM troca
 * junto, para o Tab e o leitor de tela seguirem a tela (WCAG 1.3.2 e
 * 2.4.3); só com CSS a ordem do teclado ficaria invertida. Mover o botão no
 * DOM tira o foco dele, então quem estava focado o recebe de volta.
 */
function useNarrowNav(): boolean {
  const [mql] = useState(() =>
    typeof window.matchMedia === 'function' ? window.matchMedia(NARROW) : null,
  );
  const [narrow, setNarrow] = useState(() => mql?.matches ?? false);
  const refocus = useRef<Element | null>(null);

  useEffect(() => {
    if (!mql) return;
    const onChange = () => {
      refocus.current = document.activeElement;
      setNarrow(mql.matches);
    };
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [mql]);

  useLayoutEffect(() => {
    const el = refocus.current;
    refocus.current = null;
    if (
      el instanceof HTMLElement &&
      el.isConnected &&
      document.activeElement !== el
    ) {
      el.focus({ preventScroll: true });
    }
  }, [narrow]);

  return narrow;
}

export function Register() {
  const navigate = useNavigate();
  const { refreshUser, completeLogin } = useAuth();
  const [form, setForm] = useState<RegisterForm>({
    firstName: '',
    lastName: '',
    username: '',
    email: '',
    password: '',
    confirm: '',
  });
  const [step, setStep] = useState<Step>(1);
  // Sentido da última troca de etapa: só escolhe de que lado a etapa entra.
  const [dir, setDir] = useState<'next' | 'prev' | undefined>(undefined);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [agreed, setAgreed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [openDoc, setOpenDoc] = useState<OpenDoc>(null);
  const [error, setError] = useState('');
  // idle → busy (criando) → done (✓ no botão) → início
  const [phase, setPhase] = useState<FeedbackPhase>('idle');
  const submitting = phase !== 'idle';
  const narrow = useNarrowNav();
  // Uma credencial do Google por vez (o botão pode responder de novo).
  const googleBusy = useRef(false);

  const titleRef = useRef<HTMLHeadingElement>(null);
  // Para onde o foco vai depois da próxima renderização: o título da etapa
  // nova (o leitor de tela anuncia "Etapa n de 3") ou o campo com erro.
  const pendingFocus = useRef<'title' | Field | null>(null);
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === 'title') titleRef.current?.focus();
    else document.getElementById(target)?.focus();
  });

  const set = (field: Field) => (e: ChangeEvent<HTMLInputElement>) => {
    const { value } = e.target;
    setForm((f) => ({ ...f, [field]: value }));
    // Editar o campo apaga o erro dele (inclusive o que veio do backend).
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const passwordMismatch =
    form.confirm !== '' && form.confirm !== form.password;
  const canCreate =
    agreed && isPasswordStrong(form.password) && form.confirm === form.password;

  const goTo = (next: Step, focus: 'title' | Field = 'title') => {
    pendingFocus.current = focus;
    setError('');
    if (next !== step) {
      setDir(next > step ? 'next' : 'prev');
      setStep(next);
    }
  };

  // Um <form> só, com um botão de envio cujo rótulo muda: Enter avança em
  // qualquer etapa. Os campos das etapas escondidas continuam no DOM, então
  // Voltar não perde nada e o gerenciador de senhas vê o e-mail no envio.
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (step < 3) {
      // Erro do backend num campo que não mudou continua valendo: avançar
      // com ele só levaria ao mesmo erro no fim.
      const found = validateStep(step, form);
      const stepErrors: FieldErrors = {};
      for (const f of STEPS[step - 1].fields) {
        const msg = found[f] ?? errors[f];
        if (msg) stepErrors[f] = msg;
      }
      const first = STEPS[step - 1].fields.find((f) => stepErrors[f]);
      if (first) {
        setErrors((prev) => ({ ...prev, ...stepErrors }));
        pendingFocus.current = first;
        return;
      }
      goTo((step + 1) as Step);
      return;
    }

    if (!canCreate) return;
    setError('');
    setPhase('busy');
    try {
      await authService.register({
        email: form.email.trim(),
        username: form.username.trim(),
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        password: form.password,
        password2: form.confirm,
      });
      await refreshUser();
      setPhase('done');
    } catch (err: unknown) {
      // D3: erro de campo leva à primeira etapa que tem erro, com o foco
      // no campo. Erro sem campo (limite de tentativas, rede) fica aqui.
      const fieldErrors = fieldErrorsFrom(err);
      const first = FIELD_ORDER.find((f) => fieldErrors[f]);
      if (first) {
        setErrors(fieldErrors);
        goTo(stepOf(first), first);
      } else {
        setError(extractApiError(err, 'Não foi possível criar a conta.'));
      }
      setPhase('idle');
    }
  };

  /** Continuar com o Google (ADR-048): conta nova entra direto; a ligação
   *  e o 2FA acontecem em Entrar, que já tem essas etapas. */
  async function handleGoogle(credential: string) {
    if (googleBusy.current) return;
    googleBusy.current = true;
    setError('');
    try {
      const { data } = await authService.googleLogin(credential);
      if (isGoogleLinkRequired(data)) {
        navigate('/login', {
          state: {
            googleLink: { email: data.email, link_token: data.link_token },
          },
        });
      } else if (isMfaChallenge(data)) {
        navigate('/login', { state: { mfaChallenge: data } });
      } else {
        completeLogin(data);
        navigate('/');
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response
        ?.status;
      setError(
        status === 404
          ? 'Entrar com o Google não está disponível agora. Crie a conta com seu e-mail.'
          : extractApiError(
              err,
              'Não foi possível entrar com o Google. Tente de novo.',
            ),
      );
    } finally {
      googleBusy.current = false;
    }
  }

  const confirmError =
    errors.confirm ?? (passwordMismatch ? MISMATCH : undefined);

  const backButton =
    step > 1 ? (
      <Button
        key="back"
        type="button"
        variant="outline"
        size="lg"
        fullWidth
        className="auth-steps-back"
        aria-label={`Voltar para a etapa ${step - 1}`}
        disabled={submitting}
        onClick={() => goTo((step - 1) as Step)}
      >
        Voltar
      </Button>
    ) : null;
  const nextButton = (
    <Button
      key="next"
      type="submit"
      variant="primary"
      size="lg"
      fullWidth
      spring
      feedback={phase}
      onFeedbackEnd={() => navigate('/')}
      disabled={submitting || (step === 3 && !canCreate)}
    >
      {step < 3 ? 'Continuar' : submitting ? 'Criando conta…' : 'Criar conta'}
    </Button>
  );

  const stepProps = (n: Step) => ({
    className: 'auth-step',
    hidden: step !== n,
    'data-enter': dir,
  });

  return (
    <AuthLayout
      heading="Criar conta"
      subheading="Junte-se à Interpop e leia sem limites."
      variant="steps"
    >
      {/* D4: "Etapa n de 3" em texto e uma barra em 3 partes, que só reforça
          o texto (por isso a trilha cinza não precisa de contraste 3:1). */}
      <div className="auth-steps">
        <h2 className="auth-steps__title" tabIndex={-1} ref={titleRef}>
          <span className="auth-steps__count">Etapa {step} de 3</span>
          <span aria-hidden="true"> · </span>
          {STEPS[step - 1].title}
        </h2>
        <ol className="auth-steps__list" aria-label="Etapas do cadastro">
          {STEPS.map((s, i) => {
            const n = i + 1;
            const done = n < step;
            return (
              <li
                key={s.label}
                className={done ? 'is-done' : undefined}
                aria-current={n === step ? 'step' : undefined}
              >
                <span className="auth-sr">
                  {s.label}
                  {done ? ', concluída' : ''}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Fatia 3b (ADR-048): no topo da etapa 1; sem VITE_GOOGLE_CLIENT_ID,
          nada aparece. */}
      {step === 1 && (
        <GoogleSignIn
          divider="ou crie a conta com seu e-mail"
          onCredential={handleGoogle}
        />
      )}

      <form
        onSubmit={handleSubmit}
        className="auth-form auth-form--steps"
        noValidate
      >
        <div {...stepProps(1)}>
          <Input
            id="email"
            type="email"
            label="E-mail"
            placeholder="seu@email.com"
            value={form.email}
            onChange={set('email')}
            error={errors.email}
            autoComplete="email"
            maxLength={254}
            required
          />
        </div>

        <div {...stepProps(2)}>
          <div className="auth-form__row auth-form__row--cols">
            <Input
              id="firstName"
              type="text"
              label="Nome"
              placeholder="João"
              value={form.firstName}
              onChange={set('firstName')}
              error={errors.firstName}
              autoComplete="given-name"
              maxLength={150}
              required
            />
            <Input
              id="lastName"
              type="text"
              label="Sobrenome"
              placeholder="Silva"
              value={form.lastName}
              onChange={set('lastName')}
              error={errors.lastName}
              autoComplete="family-name"
              maxLength={150}
              required
            />
          </div>
          {/* "nickname", não "username": quem entra é o e-mail. Com
              "username" o gerenciador de senhas guardava o apelido como
              login e não preenchia a tela de Entrar. */}
          <Input
            id="username"
            type="text"
            label="Nome de usuário"
            placeholder="joaosilva"
            value={form.username}
            onChange={set('username')}
            error={errors.username}
            autoComplete="nickname"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={150}
            required
          />
        </div>

        <div {...stepProps(3)}>
          <div className="auth-password-field">
            {/* O erro da senha fica fora do Input: o botão Mostrar é
                posicionado no pé do campo e cobriria a mensagem. */}
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              label="Senha"
              placeholder="Crie uma senha forte"
              value={form.password}
              onChange={set('password')}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'password-error' : undefined}
              autoComplete="new-password"
              required
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              aria-controls="password confirm"
            >
              {showPassword ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
          {errors.password && (
            <span id="password-error" className="input-error auth-field-error">
              {errors.password}
            </span>
          )}
          <PasswordChecklist value={form.password} />
          <Input
            id="confirm"
            type={showPassword ? 'text' : 'password'}
            label="Confirmar senha"
            placeholder="Repita a senha"
            value={form.confirm}
            onChange={set('confirm')}
            error={confirmError}
            autoComplete="new-password"
            required
          />

          <label className="auth-checkbox">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              required
            />
            <span>
              Aceito os{' '}
              <button
                type="button"
                className="auth-link auth-link--btn"
                onClick={() => setOpenDoc('termos')}
              >
                Termos de uso
              </button>{' '}
              {/* "e a" vai junto da Política: sem isto o "e a" sobrava
                  sozinho no fim da linha no celular. */}
              <span className="auth-nowrap">
                e a{' '}
                <button
                  type="button"
                  className="auth-link auth-link--btn"
                  onClick={() => setOpenDoc('privacidade')}
                >
                  Política de privacidade
                </button>
              </span>
            </span>
          </label>
        </div>

        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}

        <div className="auth-steps-nav">
          {narrow ? [nextButton, backButton] : [backButton, nextButton]}
        </div>
      </form>

      {step === 1 && (
        <p className="auth-switch">
          Já tem uma conta?{' '}
          <Link to="/login" className="auth-link auth-link--strong">
            Entrar
          </Link>
        </p>
      )}

      {/* Modais de documento legal — leitura rápida sem sair do fluxo de
          cadastro. As páginas dedicadas /termos e /privacidade (linkadas no
          footer) renderizam o mesmo conteúdo para SEO/compartilhamento. */}
      <Modal
        open={openDoc === 'termos'}
        onClose={() => setOpenDoc(null)}
        title="Termos de uso"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpenDoc(null)}>
              Fechar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setAgreed(true);
                setOpenDoc(null);
              }}
            >
              Li e aceito
            </Button>
          </>
        }
      >
        <LegalContent type="termos" />
      </Modal>

      <Modal
        open={openDoc === 'privacidade'}
        onClose={() => setOpenDoc(null)}
        title="Política de privacidade"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpenDoc(null)}>
              Fechar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setAgreed(true);
                setOpenDoc(null);
              }}
            >
              Li e aceito
            </Button>
          </>
        }
      >
        <LegalContent type="privacidade" />
      </Modal>
    </AuthLayout>
  );
}
