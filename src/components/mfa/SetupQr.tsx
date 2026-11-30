import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { MfaSetup } from '@/services/mfaService';
import { groupSecret, safeOtpauthUri, svgDataUri } from '@/utils/mfaCode';

/**
 * QR e chave do app autenticador.
 *
 * O SVG do servidor vai num <img> com data URI. Num <img> o navegador não
 * roda script nem carrega nada de fora; injetar a marcação no DOM
 * (`dangerouslySetInnerHTML`) abriria espaço para XSS se a resposta viesse
 * adulterada.
 *
 * "Abrir no app autenticador" serve a quem está no próprio celular e não
 * tem como escanear a tela. Só vira link se a URI for `otpauth://`.
 */
export function SetupQr({ setup }: { setup: MfaSetup }) {
  const [status, setStatus] = useState('');
  const uri = safeOtpauthUri(setup.otpauth_uri);

  async function copy() {
    try {
      await navigator.clipboard.writeText(setup.secret);
      setStatus('Chave copiada.');
    } catch {
      setStatus('Não deu para copiar. Selecione a chave e copie.');
    }
  }

  return (
    <div className="mfa-qr">
      <img
        className="mfa-qr__img"
        src={svgDataUri(setup.qr_svg)}
        alt="QR para o app autenticador"
        width={176}
        height={176}
      />
      <div className="mfa-qr__chave">
        <p className="mfa-texto">Sem câmera? Digite esta chave no app:</p>
        <code className="mfa-chave">{groupSecret(setup.secret)}</code>
        <div className="mfa-linha-acoes">
          <Button type="button" variant="outline" size="sm" onClick={copy}>
            Copiar chave
          </Button>
          {uri && (
            <a className="mfa-link" href={uri}>
              Abrir no app autenticador
            </a>
          )}
        </div>
        <p className="mfa-status" role="status">
          {status}
        </p>
      </div>
    </div>
  );
}
