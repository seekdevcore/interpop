import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Eye, Plus, X } from 'lucide-react';
import { RequiredMark } from './Field';
import { PHOTO_TYPES, problemOf } from './usePhotos';

interface CoverFieldProps {
  id: string;
  url: string | null;
  fileName?: string;
  error?: string;
  onPick: (file: File) => void;
  onRemove: () => void;
  /** Vai dentro do quadro, embaixo da imagem: a legenda. */
  children: ReactNode;
}

export function CoverField({
  id,
  url,
  fileName,
  error,
  onPick,
  onRemove,
  children,
}: CoverFieldProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  /** O arquivo escolhido que não entrou, e por quê. */
  const [refused, setRefused] = useState<string | null>(null);
  const describedBy =
    [refused && `${id}-refused`, error && `${id}-error`]
      .filter(Boolean)
      .join(' ') || undefined;

  const choose = () => fileInput.current?.click();
  const pick = (file?: File) => {
    if (!file) return;
    const problem = problemOf(file);
    setRefused(problem);
    if (!problem) onPick(file);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files[0]);
  };
  const remove = () => {
    setRefused(null);
    onRemove();
  };

  return (
    <div
      className="create-post__cover"
      role="group"
      aria-labelledby={`${id}-title`}
    >
      <div className="create-post__cover-head">
        <span aria-hidden="true">
          <Eye size={15} />
        </span>
        <div>
          <strong id={`${id}-title`}>
            Capa da publicação
            <RequiredMark />
          </strong>
          <small>
            Imagem principal usada na listagem e no topo da matéria.
          </small>
        </div>
      </div>

      {url ? (
        <div className="create-post__img-preview">
          <img src={url} alt="Pré-visualização da capa" />
          {fileName && (
            <span className="create-post__img-filename">{fileName}</span>
          )}
          <button
            id={id}
            type="button"
            className="create-post__img-change"
            aria-describedby={describedBy}
            onClick={choose}
          >
            Trocar imagem
          </button>
          <button
            type="button"
            className="create-post__img-remove"
            onClick={remove}
            aria-label="Remover imagem de capa"
            title="Remover imagem de capa"
          >
            <X size={15} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div
          id={id}
          className={[
            'create-post__dropzone',
            dragging && 'create-post__dropzone--active',
            describedBy && 'create-post__dropzone--error',
          ]
            .filter(Boolean)
            .join(' ')}
          role="button"
          tabIndex={0}
          aria-describedby={describedBy}
          onClick={choose}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault(); // o espaço rolaria a página
            choose();
          }}
        >
          <span className="create-post__dropzone-icon" aria-hidden="true">
            <Plus size={17} />
          </span>
          <strong>Selecione ou arraste uma imagem</strong>{' '}
          <small>
            PNG, JPG ou WEBP, até 10 MB · 1920 × 1080 px é o ideal e o máximo
          </small>
        </div>
      )}
      <input
        ref={fileInput}
        type="file"
        tabIndex={-1} // invisível: quem usa o Tab abre pelo quadro da capa
        accept={PHOTO_TYPES.join(',')}
        className="create-post__file-input"
        aria-label="Selecionar imagem de capa do dispositivo"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Sem isso, escolher o mesmo arquivo de novo não dispara o `change`.
          event.target.value = '';
          pick(file);
        }}
      />
      {refused && (
        <span id={`${id}-refused`} className="input-error" role="alert">
          {refused}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className="input-error">
          {error}
        </span>
      )}
      {children}
    </div>
  );
}
