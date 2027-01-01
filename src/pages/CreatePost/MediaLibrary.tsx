import { useEffect, useRef, useState, type DragEvent } from 'react';
import { File as FileIcon, Plus, X } from 'lucide-react';
import { MAX_PHOTOS, PHOTO_TYPES, type LibraryPhoto } from './usePhotos';

interface MediaLibraryProps {
  photos: LibraryPhoto[];
  /** A cópia recuperada tinha fotos novas, que ela não guarda. */
  lost: boolean;
  /** Devolve o que dizer das que não entraram. */
  onAdd: (files: File[]) => string[];
  onRemove: (photo: LibraryPhoto) => void;
}

/** As fotos que o `\image{}` do corpo encontra pelo nome (P6, ADR-062). */
export function MediaLibrary({
  photos,
  lost,
  onAdd,
  onRemove,
}: MediaLibraryProps) {
  const group = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const full = photos.length >= MAX_PHOTOS;

  // O botão que tinha o foco sai da tela: sem isso ele volta ao começo.
  const keepFocus = () => group.current?.focus({ preventScroll: true });
  const wasFull = useRef(full);
  useEffect(() => {
    if (full && !wasFull.current) keepFocus();
    wasFull.current = full;
  }, [full]);

  const add = (files: File[]) => {
    if (files.length === 0) return;
    setProblems(onAdd(files));
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    add([...event.dataTransfer.files]);
  };

  return (
    <div
      ref={group}
      className="create-post__cover media-library"
      role="group"
      aria-labelledby="media-library-title"
      tabIndex={-1}
    >
      <div className="create-post__cover-head">
        <span aria-hidden="true">
          <FileIcon size={16} />
        </span>
        <div>
          <strong id="media-library-title">Biblioteca de mídia</strong>
          <small>Arquivos disponíveis para inserir no corpo do artigo.</small>
        </div>
        <b className="media-library__count">
          {photos.length} {photos.length === 1 ? 'arquivo' : 'arquivos'}
        </b>
      </div>

      <ul className="media-library__grid">
        {photos.map((photo, index) => (
          <li key={photo.url} className="media-library__photo">
            {/* O nome do arquivo, logo abaixo, já diz qual é. */}
            <img src={photo.url} alt="" />
            <span className="media-library__number" aria-hidden="true">
              {index + 1}
            </span>
            <code title={photo.name}>{photo.name}</code>
            <button
              type="button"
              aria-label={`Remover ${photo.name}`}
              title={`Remover ${photo.name}`}
              onClick={() => {
                onRemove(photo);
                setProblems([]);
                keepFocus();
              }}
            >
              <X size={14} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </li>
        ))}
        {!full && (
          <li>
            <button
              type="button"
              className={
                dragging
                  ? 'media-library__add media-library__add--active'
                  : 'media-library__add'
              }
              onClick={() => fileInput.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={drop}
            >
              <Plus size={18} aria-hidden="true" />
              <strong>Adicionar fotos</strong>{' '}
              <small>
                {photos.length}/{MAX_PHOTOS} adicionadas
              </small>
            </button>
          </li>
        )}
      </ul>
      <input
        ref={fileInput}
        type="file"
        multiple
        tabIndex={-1} // invisível: quem usa o Tab abre pelo botão
        accept={PHOTO_TYPES.join()}
        className="create-post__file-input"
        aria-label="Selecionar fotos do dispositivo"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // Sem isso, escolher o mesmo arquivo de novo não dispara o `change`.
          event.target.value = '';
          add(files);
        }}
      />

      {problems.length > 0 && (
        <div className="media-library__problems input-error" role="alert">
          {problems.map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
        </div>
      )}
      {lost && (
        <p className="media-library__problems input-error">
          A cópia deste navegador não guarda as fotos. Adicione as fotos novas
          de novo.
        </p>
      )}
      <p className="media-library__note">
        Pesquise pelo <strong>nome do arquivo</strong> dentro de{' '}
        <code>\image{'{}'}</code>. A capa não conta no limite.
      </p>
    </div>
  );
}
