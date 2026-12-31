import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buttonWidth,
  ensureInitialized,
  googleClientId,
  loadGoogleIdentity,
  setCredentialHandler,
  type GoogleAccountsId,
} from '@/services/googleIdentity';
import { getTheme, onThemeChange } from '@/theme/theme';
import './GoogleSignIn.css';

interface GoogleSignInProps {
  /** Recebe o ID token do Google; quem chama manda para `/auth/google/`. */
  onCredential: (credential: string) => void;
  /** Texto do divisor entre o Google e o formulário de e-mail. */
  divider?: string;
}

/**
 * "Continuar com o Google" (Fatia 3b, ADR-048): o botão oficial do Google,
 * o aviso dos Termos e o divisor, nesta ordem.
 *
 * Sem `VITE_GOOGLE_CLIENT_ID` não desenha nada nem pede o script. Com a
 * variável, o espaço do botão tem altura fixa desde o primeiro quadro: o
 * script chega depois sem empurrar a tela (CLS). Se o script não carregar
 * (rede, bloqueador), o mesmo espaço diz que o e-mail continua valendo.
 */
export function GoogleSignIn({
  onCredential,
  divider = 'ou entre com seu e-mail',
}: GoogleSignInProps) {
  const clientId = googleClientId();
  const slotRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const onCredentialRef = useRef(onCredential);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onCredentialRef.current = onCredential;
  });

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let stopTheme = () => {};
    const release = setCredentialHandler((credential) =>
      onCredentialRef.current(credential),
    );

    loadGoogleIdentity()
      .then((gis: GoogleAccountsId) => {
        if (cancelled) return;
        ensureInitialized(gis, clientId);
        let last = '';
        const draw = () => {
          const slot = slotRef.current;
          const target = targetRef.current;
          if (!slot || !target) return;
          const width = buttonWidth(slot.clientWidth);
          const theme = getTheme() === 'dark' ? 'filled_black' : 'outline';
          if (last === `${theme} ${width}`) return;
          last = `${theme} ${width}`;
          gis.renderButton(target, {
            type: 'standard',
            theme,
            size: 'large',
            shape: 'pill',
            text: 'continue_with',
            logo_alignment: 'left',
            locale: 'pt-BR',
            width,
          });
        };
        draw();
        stopTheme = onThemeChange(draw);
        if (typeof ResizeObserver === 'function' && slotRef.current) {
          observer = new ResizeObserver(draw);
          observer.observe(slotRef.current);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      observer?.disconnect();
      stopTheme();
      release();
    };
  }, [clientId]);

  if (!clientId) return null;

  return (
    <div className="google-signin">
      <div className="google-signin__slot" ref={slotRef}>
        {failed ? (
          <p className="google-signin__fallback">
            O botão do Google não carregou. Entre com seu e-mail abaixo.
          </p>
        ) : (
          <div className="google-signin__button" ref={targetRef} />
        )}
      </div>
      <p className="auth-legal">
        <span className="auth-legal__line">
          Ao continuar com o Google, você aceita os
        </span>{' '}
        <span className="auth-legal__line">
          <Link to="/termos" className="auth-link">
            Termos de uso
          </Link>{' '}
          e a{' '}
          <Link to="/privacidade" className="auth-link">
            Política de privacidade
          </Link>
          .
        </span>
      </p>
      <p className="auth-divider">
        <span>{divider}</span>
      </p>
    </div>
  );
}
