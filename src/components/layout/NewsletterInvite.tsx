import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import newsletterService from '@/services/newsletterService';
import { extractApiError } from '@/utils/extractApiError';
import { moveFocus } from '@/utils/focusMove';
import { Button } from '../ui/Button';
import './NewsletterInvite.css';

/** Convite da newsletter, entre o conteúdo e o rodapé das páginas públicas. */
export function NewsletterInvite() {
  const [email, setEmail] = useState('');
  // loading → done (✓ no botão) → success (a mensagem troca o formulário)
  const [status, setStatus] = useState<
    'idle' | 'invalid' | 'loading' | 'done' | 'success' | 'error'
  >('idle');
  const [message, setMessage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const successRef = useRef<HTMLParagraphElement>(null);
  const sending = status === 'loading' || status === 'done';
  const failed = status === 'invalid' || status === 'error';

  // O campo fica desabilitado no envio e perde o foco: no erro ele volta; no
  // sucesso o campo some, e o foco vai para a mensagem no lugar dele.
  useEffect(() => {
    if (status === 'error') inputRef.current?.focus();
    if (status === 'success') moveFocus(successRef.current);
  }, [status]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputRef.current?.validity.valid) {
      setMessage('Digite um e-mail válido.');
      setStatus('invalid');
      // Aqui, e não no efeito: num segundo envio inválido o status não muda.
      inputRef.current?.focus();
      return;
    }
    setStatus('loading');
    try {
      const { data } = await newsletterService.subscribe(email.trim());
      setMessage(data.detail);
      setStatus('done');
    } catch (err) {
      setMessage(
        extractApiError(
          err,
          'Não foi possível concluir a inscrição. Tente novamente.',
        ),
      );
      setStatus('error');
    }
  };

  return (
    <section className="invite" aria-labelledby="invite-title">
      <div className="container invite__inner">
        <div>
          <p className="invite__eyebrow">Newsletter</p>
          <h2 id="invite-title" className="invite__title">
            O mundo não para.
            <br />
            <em>Nós explicamos.</em>
          </h2>
        </div>

        <div>
          <p className="invite__lede">
            As análises que publicamos sobre cultura, poder e política
            internacional, direto na sua caixa de entrada.
          </p>

          {status === 'success' ? (
            // Sem role="status": o foco já faz o leitor de tela ler o texto.
            <p ref={successRef} className="invite__success" tabIndex={-1}>
              {message}
            </p>
          ) : (
            <form className="invite__form" onSubmit={handleSubmit} noValidate>
              <input
                ref={inputRef}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                aria-label="Endereço de e-mail para newsletter"
                aria-invalid={status === 'invalid' || undefined}
                aria-describedby={failed ? 'invite-error' : undefined}
                autoComplete="email"
                required
                disabled={sending}
              />
              <Button
                type="submit"
                variant="primary"
                size="md"
                spring
                feedback={
                  status === 'loading'
                    ? 'busy'
                    : status === 'done'
                      ? 'done'
                      : 'idle'
                }
                onFeedbackEnd={() => setStatus('success')}
                disabled={sending}
              >
                {sending ? 'Inscrevendo…' : 'Inscreva-se'}
              </Button>
            </form>
          )}

          {failed && (
            <p id="invite-error" className="invite__error" role="alert">
              {message}
            </p>
          )}

          <Link to="/newsletter" className="invite__more">
            Ver o que você recebe <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
