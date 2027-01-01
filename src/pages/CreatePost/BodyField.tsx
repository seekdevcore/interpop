import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ChevronRight, FileText, Plus, Search } from 'lucide-react';
import type { BodyPhoto } from '@/components/article/ArticleBody';
import { Avatar } from '@/components/ui/Avatar';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
  chooseOption,
  commandAt,
  insertCommand,
  TOOLS,
  wrapSelection,
  type Edit,
  type OpenCommand,
} from './commands';
import { Field } from './Field';
import { MoreCommands } from './MoreCommands';
import { SyntaxGuide } from './SyntaxGuide';
import { applyEdit, caretBottom } from './textarea';
import { useSuggestions } from './useSuggestions';

interface BodyFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** Id do título da lista de erros, quando há erros no texto. */
  invalidBy?: string;
  /** A matéria aberta, que não aparece nas sugestões de `\artigo`. */
  ownId?: string;
  /** As da biblioteca, para o `\image`. */
  photos: BodyPhoto[];
  /** Vai logo embaixo do campo: a lista de erros. */
  children?: ReactNode;
}

/**
 * Até onde a linha do cursor tem de descer para a lista de sugestões caber
 * acima dela: a altura máxima da lista (CreatePost.css) mais uma linha.
 */
const LIST_ROOM = 328;
const LIST_ROOM_ON_PHONE = 243;

const LIST_TITLE: Record<OpenCommand['name'], string> = {
  artigo: 'Matérias do site',
  quote: 'Autores disponíveis',
  image: 'Imagens disponíveis',
};

/** O corpo da matéria, com a barra, as sugestões e o guia (ADR-061). */
export function BodyField({
  id,
  value,
  onChange,
  error,
  invalidBy,
  ownId,
  photos,
  children,
}: BodyFieldProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [guideOpen, setGuideOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState(0);
  const [listTop, setListTop] = useState(0);
  const onPhone = useMediaQuery('(max-width: 768px)');
  const followCaret = (area: HTMLTextAreaElement) => {
    setCaret(area.selectionStart);
    if (!commandAt(area.value, area.selectionStart)) return;
    // No alto do campo, como no desenho, a lista cobriria a linha do cursor
    // enquanto o texto é curto. Nesse caso ela desce para logo depois dela.
    const bottom = caretBottom(area);
    const room = onPhone ? LIST_ROOM_ON_PHONE : LIST_ROOM;
    setListTop(bottom > room ? 0 : bottom);
  };

  // A lista muda com o que é digitado: o Esc e a opção ativa valem só para ele.
  const command = focused ? commandAt(value, caret) : null;
  const key = command && `${command.name}:${command.from}:${command.typed}`;
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ key: string | null; index: number }>();
  const shown = key !== closedAt ? command : null;
  const { options, loading } = useSuggestions(shown, photos, ownId);
  const active =
    picked?.key === key ? Math.min(picked.index, options.length - 1) : 0;
  const listed = shown !== null && options.length > 0;

  const edit = (change: (area: HTMLTextAreaElement) => Edit) => {
    if (!area.current) return;
    applyEdit(area.current, change(area.current), onChange);
    followCaret(area.current);
  };

  const choose = (option: string) =>
    shown && edit(({ value }) => chooseOption(value, caret, shown, option));

  const move = (step: number) => {
    const index = (active + step + options.length) % options.length;
    setPicked({ key, index });
    document
      .getElementById(`${listId}-${index}`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!shown || event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') setClosedAt(key);
    else if (!listed) return;
    else if (event.key === 'ArrowDown') move(1);
    else if (event.key === 'ArrowUp') move(-1);
    else if (event.key === 'Enter') choose(options[active].value);
    else return;
    event.preventDefault();
  };

  return (
    <div className="create-post__body-field">
      <Field
        id={id}
        label="Corpo do artigo"
        required
        count={{ text: value }}
        error={error}
        invalidBy={invalidBy}
      >
        {(control) => (
          <div className="editor-box">
            <div
              className="editor-toolbar"
              role="group"
              aria-label="Formatação do texto"
            >
              {TOOLS.map((tool) => (
                <button
                  key={tool.label}
                  type="button"
                  className="editor-toolbar__tool"
                  aria-label={tool.label}
                  title={tool.label}
                  onClick={() =>
                    edit(({ value, selectionStart, selectionEnd }) =>
                      wrapSelection(value, selectionStart, selectionEnd, tool),
                    )
                  }
                >
                  <tool.icon size={17} aria-hidden="true" />
                </button>
              ))}
              <MoreCommands
                onGuide={() => setGuideOpen(true)}
                onPick={(command) =>
                  edit(({ value, selectionStart, selectionEnd }) =>
                    insertCommand(value, selectionStart, selectionEnd, command),
                  )
                }
              />
            </div>

            <div className="editor-box__text">
              {shown && (
                <div
                  className="editor-suggestions"
                  style={{ top: listTop + 4 }}
                  // O clique na lista não pode tirar o foco do texto.
                  onMouseDown={(event) => event.preventDefault()}
                >
                  <div className="editor-suggestions__head">
                    <strong id={`${listId}-title`}>
                      {LIST_TITLE[shown.name]}
                    </strong>
                    <span role="status">
                      {shown.typed
                        ? `Filtrando por “${shown.typed}”`
                        : 'Digite para filtrar'}
                    </span>
                  </div>
                  {listed ? (
                    <ul
                      id={listId}
                      role="listbox"
                      aria-labelledby={`${listId}-title`}
                    >
                      {options.map(({ value, label, detail, image }, index) => (
                        <li
                          key={value}
                          id={`${listId}-${index}`}
                          role="option"
                          aria-selected={index === active}
                          onClick={() => choose(value)}
                        >
                          {image ? (
                            <img src={image} alt="" />
                          ) : shown.name === 'artigo' ? (
                            <span
                              className="editor-suggestions__icon"
                              aria-hidden="true"
                            >
                              <FileText size={16} />
                            </span>
                          ) : (
                            <Avatar
                              src={null}
                              initial={label.charAt(0)}
                              className="editor-suggestions__avatar"
                            />
                          )}
                          <span>
                            <strong>{label}</strong> <small>{detail}</small>
                          </span>
                          <Plus size={13} aria-hidden="true" />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="editor-suggestions__empty">
                      <Search size={17} aria-hidden="true" />
                      {loading ? (
                        'Buscando…'
                      ) : (
                        <p>
                          <strong>
                            {shown.typed
                              ? 'Nenhuma opção corresponde à busca'
                              : 'Nenhuma opção disponível'}
                          </strong>{' '}
                          <small>
                            {shown.name === 'image'
                              ? 'Adicione o arquivo na seção de metadados.'
                              : 'Revise o texto digitado entre os delimitadores.'}
                          </small>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <textarea
                {...control}
                ref={area}
                placeholder="Comece a escrever seu artigo aqui…"
                value={value}
                aria-autocomplete="list"
                aria-haspopup="listbox"
                aria-controls={listed ? listId : undefined}
                aria-activedescendant={
                  listed ? `${listId}-${active}` : undefined
                }
                onChange={(event) => {
                  followCaret(event.target);
                  onChange(event.target.value);
                }}
                onSelect={(event) => followCaret(event.currentTarget)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onKeyDown={onKeyDown}
              />
            </div>
          </div>
        )}
      </Field>

      {children}

      <button
        type="button"
        className="create-post__guide-toggle"
        onClick={() => setGuideOpen(true)}
      >
        <span>
          <strong>Guia de sintaxe editorial</strong>{' '}
          <small>Consulte os comandos, com um exemplo de cada um</small>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
      <SyntaxGuide open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
