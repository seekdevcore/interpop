import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/contexts/AuthContext';
import articleService, {
  type ApiArticle,
  type ApiCategory,
} from '@/services/articleService';
import { linkedImages, parseArticleBody } from '@/utils/articleBody';
import { readDraftCopy, type DraftCopy } from '@/utils/draftCopy';
import { extractApiError, extractFieldErrors } from '@/utils/extractApiError';
import { focusIsStillOn, moveFocus } from '@/utils/focusMove';
import { formatDateTime } from '@/utils/formatDate';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { BodyErrors } from './BodyErrors';
import { fromServer, limited, type BodyProblems } from './bodyErrors';
import { BodyField } from './BodyField';
import { CoverField } from './CoverField';
import { Done } from './Done';
import { Field } from './Field';
import {
  EMPTY,
  fieldId,
  FIELDS,
  missingFields,
  sameForm,
  withCopy,
  type ArticleForm,
  type FieldErrors,
  type FieldName,
} from './form';
import { Header } from './Header';
import { MediaLibrary } from './MediaLibrary';
import { Preview } from './Preview';
import { goToPosition } from './textarea';
import { articlesIn, useCitedArticles } from './useCitedArticles';
import { useLeaveGuard } from './useLeaveGuard';
import { useLocalCopy } from './useLocalCopy';
import { usePhotos } from './usePhotos';

/** Daqui para baixo não cabem formulário e prévia lado a lado (CreatePost.css). */
const NARROW = '(max-width: 900px)';
const CHECK_DELAY_MS = 500;
const NO_PROBLEMS: BodyProblems = { errors: [], more: 0 };

const DONE_TITLE = 'post-done';
const NOTICE = 'post-notice';
const BODY_ERRORS = 'post-body-errors';
const LACKING = 'post-lacking';

const formOf = (article: ApiArticle): ArticleForm => ({
  title: article.title,
  excerpt: article.excerpt,
  // O `<textarea>` só usa `\n`, e as posições dos erros contam com isso.
  body: (article.body ?? '').replace(/\r\n?/g, '\n'),
  category_id: article.category ? String(article.category.id) : '',
  cover_caption: article.cover_caption ?? '',
  is_featured: article.is_featured,
});

/** O que a oferta de recuperar avisa que a cópia não trouxe. */
function notInCopy({ hadCover, hadPhotos }: DraftCopy): string {
  if (hadCover && hadPhotos)
    return 'A capa e as fotos escolhidas não ficam na cópia.';
  if (hadCover) return 'A imagem de capa escolhida não fica na cópia.';
  return hadPhotos ? 'As fotos novas não ficam na cópia.' : '';
}

const isField = (name: string): name is FieldName =>
  (FIELDS as readonly string[]).includes(name);

interface Cover {
  url: string | null;
  /** Só quando a pessoa escolheu uma imagem nova. */
  file?: File;
}

interface EditorProps {
  /** `null` na matéria nova. */
  article: ApiArticle | null;
  /** Abre com o foco no título ("Nova publicação", depois de publicar). */
  focusTitle: boolean;
  /** A matéria foi salva e este é o endereço dela. */
  onAddress: (slug: string) => void;
  onNew: () => void;
}

export function Editor({ article, focusTitle, onAddress, onNew }: EditorProps) {
  const { can, currentUser } = useAuth();
  // Guardado: quando a sessão expira, a cópia ainda é desta pessoa.
  const [user] = useState(currentUser?.id ?? '');

  const [today] = useState(() => new Date().toISOString());
  const canFeature = can('articles.review');

  // O que está no servidor.
  const [saved, setSaved] = useState(
    article && {
      id: article.id,
      slug: article.slug,
      status: article.status,
      version: article.version,
      hasCover: Boolean(article.cover_image),
    },
  );
  const [base, setBase] = useState(article ? formOf(article) : EMPTY);

  // O que está na tela.
  const [form, setForm] = useState(base);
  const [cover, setCover] = useState<Cover>({
    url: article?.cover_image ?? null,
  });
  const [copy] = useState(() =>
    readDraftCopy<ArticleForm>(user, article?.id ?? null),
  );
  // Quem não marca o destaque não vê a caixa: a marca da cópia não volta.
  const recovered = (kept: Partial<ArticleForm>) => ({
    ...withCopy(base, kept),
    ...(!canFeature && { is_featured: base.is_featured }),
  });
  const [offer, setOffer] = useState(
    copy && !sameForm(recovered(copy.form), base) ? copy : null,
  );
  const [coverLost, setCoverLost] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const narrow = useMediaQuery(NARROW);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverBody, setServerBody] = useState<
    (BodyProblems & { body: string }) | null
  >(null);
  const [notice, setNotice] = useState<string[]>([]);
  const [saving, setSaving] = useState<'draft' | 'publish' | null>(null);
  const busy = useRef(false); // dois cliques antes de a tela mudar
  const [draftSaved, setDraftSaved] = useState(false);
  const [done, setDone] = useState<'published' | 'updated' | null>(null);

  const [categories, setCategories] = useState<ApiCategory[]>(
    article?.category ? [article.category] : [],
  );
  useEffect(() => {
    articleService
      .getCachedCategories()
      .then(setCategories)
      .catch(() => setNotice(['Não foi possível carregar as categorias.']));
  }, []);

  // Pelo endereço: salvar não troca a imagem que está na tela.
  const coverUrl = cover.url;
  useEffect(() => {
    if (!coverUrl?.startsWith('blob:')) return;
    return () => URL.revokeObjectURL(coverUrl);
  }, [coverUrl]);

  const library = usePhotos(article?.photos);
  const [photosLost, setPhotosLost] = useState(false);

  // O foco vai depois da renderização: o destino pode ainda não estar na tela.
  const [target, setTarget] = useState<{ id: string; at?: number } | null>(
    focusTitle ? { id: fieldId('title') } : null,
  );
  useEffect(() => {
    if (!target) return;
    const element = document.getElementById(target.id);
    if (element instanceof HTMLTextAreaElement && target.at !== undefined)
      goToPosition(element, target.at);
    else moveFocus(element, 'center');
  }, [target]);
  const goTo = (name: FieldName, at?: number) =>
    setTarget({ id: fieldId(name), at });

  const onAir = saved?.status === 'published';
  const textChanged = !sameForm(form, base);
  // `undefined`: a capa não mudou; `null`: a do servidor sai.
  const newCover =
    cover.file ?? (saved?.hasCover && !cover.url ? null : undefined);
  const dirty = textChanged || newCover !== undefined || library.changed;

  const { note, store, clear } = useLocalCopy(
    {
      user,
      article: saved?.id ?? null,
      form,
      changed: textChanged,
      hadCover: Boolean(cover.file) || coverLost,
      hadPhotos: library.files.length > 0 || photosLost,
      paused: offer !== null,
    },
    copy !== null,
  );
  const blocker = useLeaveGuard(dirty, store);
  const stay = useRef<HTMLButtonElement>(null);

  const change = <K extends keyof ArticleForm>(
    key: K,
    value: ArticleForm[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };
  const changeCover = (next: Cover) => {
    setCover(next);
    setFieldErrors((current) => ({ ...current, cover_image: undefined }));
  };

  // ── Erros do corpo ────────────────────────────────────────────────────────
  // Com atraso: conferir a cada tecla acusaria o comando pela metade.
  const [checked, setChecked] = useState(form.body);
  useEffect(() => {
    const timer = setTimeout(() => setChecked(form.body), CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [form.body]);
  const missing = useCitedArticles(checked);
  // Como no servidor: no ar, o corpo que não mudou não impede de salvar o
  // resto, a não ser que tenha perdido uma foto.
  const { names: photoNames, lost: lostPhotos } = library;
  const checksBody =
    !onAir ||
    form.body !== base.body ||
    (lostPhotos.length > 0 &&
      lostPhotos.some((name) => linkedImages(form.body).has(name)));
  const checkedErrors = useMemo(
    () =>
      parseArticleBody(checked, articlesIn(checked, missing), photoNames)
        .errors,
    [checked, missing, photoNames],
  );
  const errorsNow = () => {
    if (!checksBody) return [];
    if (form.body === checked) return checkedErrors;
    return parseArticleBody(
      form.body,
      articlesIn(form.body, missing),
      photoNames,
    ).errors;
  };
  const refused = serverBody?.body === form.body ? serverBody : null;
  const problems =
    refused ?? (checksBody ? limited(checkedErrors) : NO_PROBLEMS);
  const problemCount = problems.errors.length + problems.more;
  const problemTitle =
    problemCount > 0
      ? `Corrija ${problemCount} ${problemCount === 1 ? 'erro' : 'erros'} para ${onAir ? 'salvar' : 'publicar'}`
      : '';

  const lacking = missingFields(form, Boolean(cover.url));
  const isLacking = Object.keys(lacking).length > 0;
  const cannotPublish =
    isLacking || (checksBody && !refused && checkedErrors.length > 0);

  // ── Salvar ────────────────────────────────────────────────────────────────
  const refuse = (err: unknown, body: string, fallback: string) => {
    const errors: FieldErrors = {};
    const others: string[] = [];
    let inBody: BodyProblems = NO_PROBLEMS;
    for (const [name, messages] of Object.entries(extractFieldErrors(err))) {
      if (name === 'body') {
        const { problems, general } = fromServer(messages, body);
        inBody = problems;
        if (problems.errors.length) setServerBody({ ...problems, body });
        if (general.length) errors.body = general.join(' ');
      } else if (isField(name)) errors[name] = messages.join(' ');
      else others.push(...messages);
    }
    const first = FIELDS.find(
      (name) => errors[name] || (name === 'body' && inBody.errors.length),
    );
    if (!first && others.length === 0)
      others.push(extractApiError(err, fallback));
    setFieldErrors(errors);
    setNotice(others);
    return () =>
      first
        ? goTo(first, first === 'body' ? inBody.errors[0]?.start : undefined)
        : setTarget({ id: NOTICE });
  };

  const save = async (kind: 'draft' | 'publish', button: HTMLElement) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(kind);
    setDraftSaved(false);
    setNotice([]);
    setFieldErrors({});
    setServerBody(null);
    store(); // a gravação pode falhar
    const publishing = kind === 'publish' && !onAir;
    const payload = {
      title: form.title.trim(),
      excerpt: form.excerpt.trim(),
      body: form.body.trimEnd(),
      category_id: form.category_id ? Number(form.category_id) : null,
      cover_caption: form.cover_caption.trim(),
      // Só quando a pessoa mexeu: outra pode ter mudado o destaque desde então.
      is_featured:
        canFeature && form.is_featured !== base.is_featured
          ? form.is_featured
          : undefined,
      version: saved?.version,
      cover_image: newCover,
      new_photos: library.files,
      removed_photos: library.removed,
      // Quem já está salvo só muda de situação ao publicar.
      ...(publishing && { status: 'published' as const }),
      ...(!saved && !publishing && { status: 'draft' as const }),
    };
    try {
      const { data } = saved
        ? await articleService.update(saved.slug, payload)
        : await articleService.create(payload);
      clear(saved?.id ?? null);
      setSaved({
        id: data.id,
        slug: data.slug,
        status: data.status,
        version: data.version,
        hasCover: Boolean(data.cover_image),
      });
      // O que foi digitado enquanto salvava continua contando como alteração.
      setBase(form);
      setCover((current) => (current === cover ? { url: cover.url } : current));
      library.settle(payload.new_photos, data.photos ?? []);
      setPhotosLost(false);
      if (data.status === 'published') {
        setDone(publishing ? 'published' : 'updated');
        setTarget({ id: DONE_TITLE });
      } else setDraftSaved(true);
      // Publicada direto, a matéria nova já não está no editor.
      if (saved || data.status !== 'published') onAddress(data.slug);
    } catch (err) {
      const showError = refuse(
        err,
        form.body,
        kind === 'draft'
          ? 'Não foi possível salvar. Tente novamente.'
          : 'Não foi possível publicar. Tente novamente.',
      );
      // No rascunho a pessoa pode já ter voltado a escrever.
      if (kind === 'publish' || focusIsStillOn(button)) {
        setPreviewing(false);
        showError();
      }
    } finally {
      busy.current = false;
      setSaving(null);
    }
  };

  const saveDraft = (button: HTMLElement) => {
    const untitled = missingFields(form, true, ['title']);
    if (!untitled.title) return void save('draft', button);
    setFieldErrors((current) => ({ ...current, ...untitled }));
    setPreviewing(false);
    goTo('title');
  };

  const publish = (button: HTMLElement) => {
    const errors = refused ? [] : errorsNow();
    const first = FIELDS.find(
      (name) => lacking[name] || (name === 'body' && errors.length > 0),
    );
    if (!first) return void save('publish', button);
    setChecked(form.body);
    setFieldErrors(lacking);
    setPreviewing(false);
    goTo(first, first === 'body' ? errors[0]?.start : undefined);
  };

  const goToProblem = (index: number) => {
    // O texto pode ter mudado desde que a lista foi feita.
    const errors = refused ? refused.errors : errorsNow();
    goTo('body', (errors[index] ?? errors[0])?.start);
  };

  const answerOffer = (recover: boolean) => {
    if (recover && offer) {
      const next = recovered(offer.form);
      setForm(next);
      setChecked(next.body);
      setCoverLost(offer.hadCover);
      setPhotosLost(offer.hadPhotos);
    } else clear(saved?.id ?? null);
    setOffer(null);
    goTo('title');
  };

  // ── Tela ──────────────────────────────────────────────────────────────────
  const shown = useDeferredValue(form);

  if (done)
    return (
      <Done
        titleId={DONE_TITLE}
        title={form.title}
        coverUrl={cover.url}
        updated={done === 'updated'}
        onNew={onNew}
      />
    );

  const showForm = !narrow || !previewing;
  const canSaveDraft = saved ? !onAir : can('articles.manage_own');
  const publishLabel = onAir
    ? { idle: 'Salvar alterações', busy: 'Salvando…' }
    : { idle: 'Publicar', busy: 'Publicando…' };
  const keptCopy = textChanged && note !== 'failed';

  return (
    <div className="create-post">
      <Header
        title={saved ? 'Editar publicação' : 'Nova publicação'}
        subtitle={
          <p>
            {saved ? 'Editando como ' : 'Criando como '}
            <strong>{currentUser?.full_name}</strong>
          </p>
        }
      >
        <p
          className={`create-post__note ${note && note !== 'failed' ? 'create-post__note--kept' : ''}`}
        >
          <span role="status">
            {note === 'failed'
              ? 'Este navegador não conseguiu guardar uma cópia do texto.'
              : note
                ? 'Salvo neste navegador'
                : draftSaved && !dirty && 'Rascunho salvo'}
          </span>
          {note && note !== 'failed' && (
            <>
              {' às '}
              {new Date(note.at).toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </>
          )}
        </p>
        {narrow && (
          <Button
            variant="ghost"
            size="md"
            onClick={() => setPreviewing(!previewing)}
          >
            {previewing ? (
              <>
                <Pencil size={16} aria-hidden="true" /> Editar
              </>
            ) : (
              <>
                <Eye size={16} aria-hidden="true" /> Prévia
              </>
            )}
          </Button>
        )}
        {!offer && canSaveDraft && (
          <Button
            variant="outline"
            size="md"
            aria-disabled={saving !== null || undefined}
            onClick={(event) => saveDraft(event.currentTarget)}
          >
            {saving === 'draft' ? 'Salvando…' : 'Salvar rascunho'}
          </Button>
        )}
        {!offer && (
          // `aria-disabled` e não `disabled`: recebe foco e, no clique, leva ao
          // que falta. Desligado de verdade, não explicaria o motivo.
          <Button
            variant="primary"
            size="md"
            aria-disabled={cannotPublish || saving !== null || undefined}
            aria-describedby={
              problemTitle ? BODY_ERRORS : isLacking ? LACKING : undefined
            }
            onClick={(event) => publish(event.currentTarget)}
          >
            {saving === 'publish' ? publishLabel.busy : publishLabel.idle}
          </Button>
        )}
        {isLacking && (
          <span id={LACKING} className="create-post__sr">
            Faltam campos obrigatórios.
          </span>
        )}
      </Header>

      {notice.length > 0 && (
        <div
          id={NOTICE}
          role="alert"
          tabIndex={-1}
          className="create-post__alert"
        >
          {notice.length === 1 ? (
            notice[0]
          ) : (
            <ul className="create-post__errors">
              {notice.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {offer && (
        <section className="create-post__offer" aria-label="Cópia não salva">
          <p role="alert">
            Este navegador guardou uma cópia desta matéria em{' '}
            {formatDateTime(offer.savedAt)} que ainda não foi salva no site.
            {notInCopy(offer)}
          </p>
          <div>
            <Button size="sm" onClick={() => answerOffer(true)}>
              Recuperar
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => answerOffer(false)}
            >
              Descartar
            </Button>
          </div>
        </section>
      )}

      <main
        className={`create-post__body ${narrow ? '' : 'create-post__body--beside'}`}
      >
        <form
          className="create-post__form"
          noValidate
          hidden={!showForm}
          // Enquanto publica ou espera a resposta sobre a cópia, nada muda.
          inert={offer !== null || saving === 'publish'}
          onSubmit={(event) => event.preventDefault()}
        >
          <section
            className="create-post__card"
            aria-labelledby="post-content-title"
          >
            <div className="create-post__section">
              <div>
                <span aria-hidden="true">01</span>
                <h2 id="post-content-title">Conteúdo</h2>
              </div>
              <p>Estruture a matéria e prepare o texto para leitura.</p>
            </div>
            <Field
              id={fieldId('title')}
              label="Título da publicação"
              required
              error={fieldErrors.title}
              count={{ text: form.title, max: 120 }}
            >
              {(control) => (
                <input
                  {...control}
                  className="create-post__control"
                  placeholder="Um título claro e chamativo"
                  maxLength={120}
                  value={form.title}
                  onChange={(event) => change('title', event.target.value)}
                />
              )}
            </Field>
            <Field
              id={fieldId('excerpt')}
              label="Resumo"
              required
              error={fieldErrors.excerpt}
              count={{ text: form.excerpt, max: 240 }}
            >
              {(control) => (
                <textarea
                  {...control}
                  className="create-post__control"
                  placeholder="Um parágrafo que resuma a matéria e convide para a leitura"
                  maxLength={240}
                  value={form.excerpt}
                  onChange={(event) => change('excerpt', event.target.value)}
                />
              )}
            </Field>
            <BodyField
              id={fieldId('body')}
              value={form.body}
              onChange={(body) => change('body', body)}
              error={fieldErrors.body}
              invalidBy={problemTitle ? BODY_ERRORS : undefined}
              ownId={saved?.id}
              photos={library.photos}
            >
              <BodyErrors
                {...problems}
                titleId={BODY_ERRORS}
                title={problemTitle}
                canSaveDraft={canSaveDraft}
                onGo={goToProblem}
              />
            </BodyField>
          </section>

          <section
            className="create-post__card"
            aria-labelledby="post-metadata-title"
          >
            <div className="create-post__section">
              <div>
                <span aria-hidden="true">02</span>
                <h2 id="post-metadata-title">Metadados</h2>
              </div>
              <p>Contextualize e prepare a apresentação da matéria.</p>
            </div>
            <div className="create-post__row">
              <div className="create-post__row-grid">
                <Field
                  id={fieldId('category_id')}
                  label="Categoria"
                  required
                  error={fieldErrors.category_id}
                >
                  {(control) => (
                    <select
                      {...control}
                      className="create-post__control"
                      value={form.category_id}
                      onChange={(event) =>
                        change('category_id', event.target.value)
                      }
                    >
                      <option value="">Selecione uma categoria</option>
                      {categories.map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                {canFeature && (
                  <label className="create-post__toggle">
                    <input
                      type="checkbox"
                      aria-labelledby="post-featured-label"
                      aria-describedby="post-featured-hint"
                      checked={form.is_featured}
                      onChange={(event) =>
                        change('is_featured', event.target.checked)
                      }
                    />
                    <span>
                      <strong id="post-featured-label">Destacar na home</strong>
                      <small id="post-featured-hint">
                        Vira a matéria principal.
                      </small>
                    </span>
                  </label>
                )}
              </div>
            </div>
            <CoverField
              id={fieldId('cover_image')}
              url={cover.url}
              fileName={cover.file?.name}
              error={
                fieldErrors.cover_image ??
                (coverLost
                  ? 'A cópia deste navegador não guarda a imagem. Escolha a capa de novo.'
                  : undefined)
              }
              onPick={(file) => {
                changeCover({ url: URL.createObjectURL(file), file });
                setCoverLost(false);
              }}
              onRemove={() => changeCover({ url: null })}
            >
              <Field
                id={fieldId('cover_caption')}
                label="Legenda e crédito da capa"
                required
                error={fieldErrors.cover_caption}
              >
                {(control) => (
                  <input
                    {...control}
                    className="create-post__control"
                    placeholder="Ex.: Cena do filme — Foto: Divulgação"
                    maxLength={300}
                    value={form.cover_caption}
                    onChange={(event) =>
                      change('cover_caption', event.target.value)
                    }
                  />
                )}
              </Field>
            </CoverField>
            <MediaLibrary
              photos={library.photos}
              lost={photosLost && library.files.length === 0}
              onAdd={(files) => {
                setServerBody(null);
                return library.add(files);
              }}
              onRemove={(photo) => {
                setServerBody(null);
                library.remove(photo);
              }}
            />
          </section>
        </form>

        {(!narrow || previewing) && (
          <Preview
            title={shown.title}
            excerpt={shown.excerpt}
            body={shown.body}
            category={
              categories.find(({ id }) => String(id) === shown.category_id)
                ?.name
            }
            coverUrl={cover.url}
            caption={shown.cover_caption}
            author={article?.author ?? currentUser ?? undefined}
            date={article?.published_at ?? today}
            missing={missing}
            photos={library.photos}
            beside={!narrow}
          />
        )}
      </main>

      <Modal
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Sair sem salvar?"
        size="sm"
        initialFocusRef={stay}
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              onClick={() => blocker.proceed?.()}
            >
              Sair sem salvar
            </Button>
            <Button ref={stay} size="md" onClick={() => blocker.reset?.()}>
              Continuar editando
            </Button>
          </>
        }
      >
        {textChanged && (
          <p>
            {keptCopy
              ? 'As alterações ainda não foram salvas no site. Uma cópia do texto fica guardada neste navegador, e você pode recuperá-la quando voltar.'
              : 'As alterações ainda não foram salvas, e este navegador não conseguiu guardar uma cópia. Se sair, elas vão se perder.'}
          </p>
        )}
        {newCover !== undefined && (keptCopy || !textChanged) && (
          <p>A troca da capa ainda não foi salva e vai se perder.</p>
        )}
        {library.changed && (keptCopy || !textChanged) && (
          <p>As mudanças nas fotos ainda não foram salvas e vão se perder.</p>
        )}
      </Modal>
    </div>
  );
}
