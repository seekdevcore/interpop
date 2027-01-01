import type { BodyProblems } from './bodyErrors';

interface BodyErrorsProps extends BodyProblems {
  /** Também descreve o campo e o botão de publicar. */
  titleId: string;
  /** "Corrija 2 erros para publicar". Vazio quando não há erro. */
  title: string;
  /** Com erro ainda dá para salvar o rascunho. */
  canSaveDraft: boolean;
  onGo: (index: number) => void;
}

/** Os erros do corpo, cada um levando o cursor até a linha dele. */
export function BodyErrors({
  errors,
  more,
  titleId,
  title,
  canSaveDraft,
  onGo,
}: BodyErrorsProps) {
  return (
    <>
      {/* Fica sempre na página: região que nasce já com texto não é lida. */}
      <span role="status" className="create-post__sr">
        {title}
      </span>
      {title && (
        <section className="body-errors" aria-labelledby={titleId}>
          <h3 id={titleId}>{title}</h3>
          {canSaveDraft && <p>Enquanto isso, dá para salvar o rascunho.</p>}
          <ul>
            {errors.map(({ line, start, message }, index) => (
              <li key={`${start}:${message}`}>
                <button type="button" onClick={() => onGo(index)}>
                  <b>Linha {line}:</b> <span>{message}</span>
                </button>
              </li>
            ))}
            {more > 0 && (
              <li>
                Há mais {more} {more === 1 ? 'erro' : 'erros'} no corpo.
              </li>
            )}
          </ul>
        </section>
      )}
    </>
  );
}
