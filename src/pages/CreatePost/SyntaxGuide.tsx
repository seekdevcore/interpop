import { useRef } from 'react';
import photo from '@/assets/sobre/kpop-soft-power-800.webp';
import { ArticleBody } from '@/components/article/ArticleBody';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { GUIDE } from './commands';

/** A do exemplo de `\image{}`. */
const PHOTOS = [{ name: 'arquivo.jpg', url: photo, width: 800, height: 533 }];

interface SyntaxGuideProps {
  open: boolean;
  onClose: () => void;
}

/** Todos os comandos do corpo, com o resultado de cada um. */
export function SyntaxGuide({ open, onClose }: SyntaxGuideProps) {
  const list = useRef<HTMLDivElement>(null);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Guia de sintaxe editorial"
      size="lg"
      initialFocusRef={list}
      footer={
        <Button type="button" size="md" onClick={onClose}>
          Entendi
        </Button>
      }
    >
      <div
        ref={list}
        className="syntax-guide"
        role="group"
        aria-label="Comandos"
        tabIndex={0}
      >
        <p>
          Use estes comandos exclusivamente no campo “Corpo do artigo”. Separe
          os parágrafos com uma linha em branco.
        </p>
        <p className="syntax-guide__note">
          O título, o resumo e a capa possuem campos próprios. A primeira letra
          do artigo será transformada em capitular automaticamente.
        </p>
        {GUIDE.map(({ title, items }) => (
          <section key={title}>
            <h3>{title}</h3>
            {items.map(({ label, use, example }) => (
              <div key={label} className="syntax-guide__item">
                <div>
                  <h4>{label}</h4>
                  <p>{use}</p>
                  <pre>{example}</pre>
                </div>
                <div>
                  <p className="syntax-guide__result">Resultado</p>
                  {/* Só para ver: links e vídeo de exemplo não recebem foco. */}
                  <div className="article-body" inert>
                    <ArticleBody body={example} photos={PHOTOS} preview />
                  </div>
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}
