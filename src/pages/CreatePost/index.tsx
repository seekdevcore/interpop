import { useState, useRef, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Eye, ImagePlus, Pencil, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ArticleBody } from '@/components/article/ArticleBody';
import { ArrowLink } from '@/components/ui/ArrowLink';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import articleService, {
  type ApiArticle,
  type ApiCategory,
} from '@/services/articleService';
import { articleAccess } from '@/utils/contentAccess';
import { extractApiErrors } from '@/utils/extractApiError';
import { readingTime } from '@/utils/readingTime';
import './CreatePost.css';

interface CreatePostProps {
  /** Quando passado, vira modo "Editar publicação" (carrega artigo, PATCH em vez de POST). */
  editingSlug?: string;
}

/** Wrapper de rota /editar-publicacao/:slug — extrai slug e delega ao CreatePost. */
export function EditPost() {
  const { slug } = useParams<{ slug: string }>();
  return <CreatePost editingSlug={slug} />;
}

interface FormState {
  title: string;
  excerpt: string;
  body: string;
  category: string; // holds the selected category id as a string (form-native)
  cover_caption: string; // G1-style "Descrição — Foto: Agência"
  is_featured: boolean; // marca como destaque do hero da home
}

const EMPTY: FormState = {
  title: '',
  excerpt: '',
  body: '',
  category: '',
  cover_caption: '',
  is_featured: false,
};

/** A dica embaixo do corpo: cada comando e o que ele faz (ADR-061). */
const SYNTAX: [command: string, effect: string][] = [
  [
    String.raw`\section{Título}`,
    'título de seção, sozinho entre linhas em branco',
  ],
  [String.raw`\subsection{Título}`, 'título menor, dentro de uma seção'],
  [String.raw`\textbf{texto}`, 'negrito'],
  [String.raw`\textit{texto}`, 'itálico'],
  [
    String.raw`\begin{quote}[Autoria] texto \end{quote}`,
    'citação em destaque; sem [Autoria], ninguém assina',
  ],
  [
    String.raw`\tag{categoria}{texto}`,
    'link para uma categoria, pelo endereço dela',
  ],
  [
    String.raw`\artigo{endereço}{texto}`,
    'link para outra matéria já publicada',
  ],
  [String.raw`\href{https://…}{texto}`, 'link para outro site'],
  [
    String.raw`\begin{video} \url{https://…} \caption{Legenda} \end{video}`,
    'vídeo do YouTube ou do Vimeo; a legenda é opcional',
  ],
];

export function CreatePost({ editingSlug }: CreatePostProps = {}) {
  const navigate = useNavigate();
  const { currentUser, can } = useAuth();
  const isEditing = !!editingSlug;

  const [form, setForm] = useState<FormState>(EMPTY);
  const [authorId, setAuthorId] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string>('');
  const [preview, setPreview] = useState(false);
  /** Situação da matéria depois de salvar; `null` com o formulário aberto. */
  const [saved, setSaved] = useState<ApiArticle['status'] | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [isPublishing, setIsPublishing] = useState(false);
  const [apiErrors, setApiErrors] = useState<string[]>([]);

  // Modo edição: carrega artigo existente e popula form. O cover_image é
  // OPCIONAL na PATCH — só envia se o usuário trocar (coverFile != null).
  useEffect(() => {
    if (!editingSlug) return;
    articleService
      .get(editingSlug)
      .then((r) => {
        const a = r.data;
        setAuthorId(a.author.id);
        setForm({
          title: a.title,
          excerpt: a.excerpt,
          body: a.body ?? '',
          category: a.category ? String(a.category.id) : '',
          cover_caption: a.cover_caption ?? '',
          is_featured: a.is_featured ?? false,
        });
        // Preview da capa atual (URL absoluta vinda do backend).
        if (a.cover_image) setCoverPreview(a.cover_image);
      })
      .catch(() =>
        setApiErrors(['Não foi possível carregar a publicação para edição.']),
      );
  }, [editingSlug]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedHeadingRef = useRef<HTMLHeadingElement>(null);
  const errorsRef = useRef<HTMLDivElement>(null);

  // O botão de salvar sai da página com o foco nele.
  useEffect(() => {
    if (saved) savedHeadingRef.current?.focus();
  }, [saved]);

  // O botão acompanha a rolagem, e os erros ficam no começo da página.
  useEffect(() => {
    if (!isPublishing) errorsRef.current?.focus();
  }, [isPublishing]);

  // Revoke object URL when it changes or component unmounts
  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    };
  }, [coverPreview]);

  // Load categories from the API so the dropdown is always in sync with what
  // the backend will accept as category_id.
  useEffect(() => {
    // Cache em memória — reusa o array carregado pela primeira página.
    articleService
      .getCachedCategories()
      .then(setCategories)
      .catch(() => setApiErrors(['Não foi possível carregar as categorias.']));
  }, []);

  const set =
    (field: keyof FormState) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) =>
      setForm((f) => ({ ...f, [field]: e.target.value }));

  function applyFile(file: File | undefined) {
    if (!file || !file.type.startsWith('image/')) return;
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    applyFile(e.target.files?.[0]);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    applyFile(e.dataTransfer.files?.[0]);
  }

  function removeCover() {
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(null);
    setCoverPreview('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  const isValid =
    form.title.trim() &&
    form.excerpt.trim() &&
    form.body.trim() &&
    form.category &&
    form.cover_caption.trim() && // legenda obrigatória
    // imagem obrigatória: no create precisa de coverFile; no edit basta já
    // ter uma capa (coverPreview vem do artigo carregado).
    (coverFile || (isEditing && coverPreview));

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid || isPublishing) return;
    setIsPublishing(true);
    setApiErrors([]);
    try {
      // Payload base — em modo edit não enviamos cover_image se o usuário
      // não trocou (coverFile=null) pra não apagar a capa atual.
      const payload = {
        title: form.title.trim(),
        excerpt: form.excerpt.trim(),
        // As linhas de cima ficam: o servidor aponta os erros pelo número da linha.
        body: form.body.trimEnd(),
        category_id: Number(form.category),
        cover_caption: form.cover_caption.trim(),
        is_featured: form.is_featured,
        ...(coverFile ? { cover_image: coverFile } : {}),
      };

      if (isEditing && editingSlug) {
        // Editar não publica rascunho: vale a situação que o servidor devolve.
        const { data } = await articleService.update(editingSlug, payload);
        setSaved(data.status);
      } else {
        await articleService.create({
          ...payload,
          status: 'published',
        });
        setSaved('published');
      }
    } catch (err: unknown) {
      // Surfa todos os field errors OU DRF detail OU rede offline — nunca
      // fallback silencioso.
      setApiErrors(
        extractApiErrors(err, 'Não foi possível publicar. Tente novamente.'),
      );
    } finally {
      setIsPublishing(false);
    }
  }

  const backLink = can('panel.access') ? (
    <ArrowLink to="/admin" direction="back">
      Painel
    </ArrowLink>
  ) : (
    <ArrowLink to="/" direction="back">
      Início
    </ArrowLink>
  );

  // A rota abre com qualquer das duas permissões de editar; só com a matéria
  // carregada dá para saber qual delas vale. O servidor confere de novo.
  const refused =
    authorId !== null &&
    !articleAccess(can, currentUser, { author: { id: authorId } }).canEdit;

  if (refused && !saved) {
    return (
      <main className="create-post">
        <header className="create-post__header">
          <div className="create-post__header-left">
            {backLink}
            <div>
              <h1>Editar publicação</h1>
              <p role="alert">Você não pode editar esta publicação.</p>
            </div>
          </div>
        </header>
      </main>
    );
  }

  function startAnother() {
    // Outra rota: a página monta de novo e esquece a matéria editada.
    if (isEditing) {
      navigate('/criar-publicacao');
      return;
    }
    setForm(EMPTY);
    removeCover();
    setSaved(null);
  }

  if (saved) {
    const title = (
      <>
        "<strong>{form.title}</strong>"
      </>
    );
    return (
      <main className="create-post__success">
        <div className="create-post__success-card">
          <div className="create-post__success-icon" aria-hidden="true">
            ✓
          </div>
          <h1 ref={savedHeadingRef} tabIndex={-1}>
            {isEditing ? 'Alterações salvas!' : 'Publicação enviada!'}
          </h1>
          {!isEditing ? (
            <p>
              {title} foi publicada com sucesso e já está disponível para os
              leitores da Interpop.
            </p>
          ) : saved === 'published' ? (
            <p>{title} já aparece atualizada para os leitores da Interpop.</p>
          ) : (
            <p>
              {title} continua como rascunho: os leitores da Interpop ainda não
              veem esta matéria.
            </p>
          )}
          {coverPreview && (
            <img
              className="create-post__success-thumb"
              src={coverPreview}
              alt="Capa da publicação"
            />
          )}
          <div className="create-post__success-actions">
            <Button variant="primary" size="lg" onClick={() => navigate('/')}>
              {saved === 'published' ? 'Ver no site' : 'Ir para o início'}
            </Button>
            {can('articles.create') && (
              <Button variant="outline" size="lg" onClick={startAnother}>
                Nova publicação
              </Button>
            )}
            {can('panel.access') && (
              <Button
                variant="ghost"
                size="lg"
                onClick={() => navigate('/admin')}
              >
                Voltar ao painel
              </Button>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="create-post">
      {/* ── Header ── */}
      <header className="create-post__header">
        <div className="create-post__header-left">
          {backLink}
          <div>
            <h1>{isEditing ? 'Editar publicação' : 'Nova publicação'}</h1>
            <p>
              {isEditing ? 'Editando como ' : 'Criando como '}
              <strong>{currentUser?.full_name}</strong>
            </p>
          </div>
        </div>
        <div className="create-post__header-actions">
          <Button
            variant="ghost"
            size="md"
            type="button"
            onClick={() => setPreview((v) => !v)}
          >
            {preview ? (
              <>
                <Pencil size={16} />
                Editar
              </>
            ) : (
              <>
                <Eye size={16} />
                Prévia
              </>
            )}
          </Button>
          <Button
            variant="primary"
            size="md"
            type="submit"
            form="create-post-form"
            disabled={!isValid || isPublishing}
          >
            {isPublishing
              ? isEditing
                ? 'Salvando…'
                : 'Publicando…'
              : isEditing
                ? 'Salvar alterações'
                : 'Publicar'}
          </Button>
        </div>
      </header>

      {apiErrors.length > 0 && (
        <div
          ref={errorsRef}
          role="alert"
          tabIndex={-1}
          style={{
            // A altura do cabeçalho preso no topo, para ele não cobrir os erros.
            scrollMarginTop: 'calc(var(--sp-20) * 2)',
            margin: '0 var(--sp-6) var(--sp-4)',
            padding: 'var(--sp-3) var(--sp-4)',
            borderRadius: 'var(--radius-md)',
            background: 'var(--clr-error-soft)',
            color: 'var(--clr-error-text-strong)',
            fontSize: 'var(--text-sm)',
            fontWeight: 500,
            overflowWrap: 'anywhere',
          }}
        >
          {apiErrors.length === 1 ? (
            apiErrors[0]
          ) : (
            <ul className="create-post__errors">
              {apiErrors.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <main className="create-post__body">
        {/* ── Form ── */}
        <form
          id="create-post-form"
          className="create-post__form"
          onSubmit={handlePublish}
          noValidate
        >
          <div className="create-post__card">
            <h2>Conteúdo</h2>

            <Input
              id="post-title"
              label="Título da publicação *"
              placeholder="Um título claro e chamativo..."
              value={form.title}
              onChange={set('title')}
              maxLength={120}
              required
            />

            <div className="input-field">
              <label htmlFor="post-excerpt" className="input-label">
                Resumo *
              </label>
              <textarea
                id="post-excerpt"
                className="create-post__textarea create-post__textarea--sm"
                placeholder="Um parágrafo que resume a matéria (aparece na listagem)..."
                value={form.excerpt}
                onChange={set('excerpt')}
                rows={3}
                maxLength={240}
                required
              />
            </div>

            <div className="input-field">
              <label htmlFor="post-body" className="input-label">
                Corpo do artigo *
              </label>
              <textarea
                id="post-body"
                className="create-post__textarea create-post__textarea--lg"
                placeholder="Escreva o conteúdo completo do artigo aqui..."
                value={form.body}
                onChange={set('body')}
                rows={16}
                aria-describedby="post-body-hint"
                required
              />
              <div className="create-post__hint">
                <p id="post-body-hint">
                  <strong>Sintaxe de formatação:</strong> separe parágrafos com
                  uma linha em branco. A primeira letra do artigo vira capitular
                  automaticamente. Os comandos estão na lista abaixo.
                </p>
                <ul>
                  {SYNTAX.map(([command, effect]) => (
                    <li key={command}>
                      <code>{command}</code> {effect}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="create-post__card">
            <h2>Metadados</h2>

            <div className="input-field">
              <label htmlFor="post-category" className="input-label">
                Categoria *
              </label>
              <select
                id="post-category"
                className="create-post__select"
                value={form.category}
                onChange={set('category')}
                required
              >
                <option value="">Selecione uma categoria</option>
                {categories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* ── Image upload ── */}
            <div className="input-field">
              {/* htmlFor associa o rótulo ao input file (id post-cover-file) —
                  sem isso o WAVE marca "Orphaned form label". */}
              <label className="input-label" htmlFor="post-cover-file">
                Imagem de capa *
                <span className="admin__label-optional">
                  {' '}
                  (1920 × 1080 px · 16:9 — também é o máximo)
                </span>
              </label>

              {coverPreview ? (
                <div className="create-post__img-preview">
                  <img src={coverPreview} alt="Pré-visualização da capa" />
                  <div className="create-post__img-overlay">
                    <button
                      type="button"
                      className="create-post__img-change"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Trocar imagem
                    </button>
                    <button
                      type="button"
                      className="create-post__img-remove"
                      onClick={removeCover}
                      aria-label="Remover imagem de capa"
                    >
                      <X size={16} strokeWidth={2.5} />
                    </button>
                  </div>
                  <span className="create-post__img-filename">
                    {coverFile?.name}
                  </span>
                </div>
              ) : (
                <div
                  className={`create-post__dropzone ${dragOver ? 'create-post__dropzone--active' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  role="button"
                  tabIndex={0}
                  aria-label="Clique ou arraste uma imagem para fazer upload da capa"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ')
                      fileInputRef.current?.click();
                  }}
                >
                  <ImagePlus
                    className="create-post__dropzone-icon"
                    size={40}
                    strokeWidth={1.5}
                  />
                  <p className="create-post__dropzone-text">
                    Clique para selecionar ou arraste uma imagem aqui
                  </p>
                  <p className="create-post__dropzone-hint">
                    PNG, JPG, WEBP · até 10 MB
                  </p>
                  <p className="create-post__dropzone-hint">
                    Dimensão ideal (e máxima): <strong>1920 × 1080 px</strong> ·
                    proporção 16:9
                  </p>
                </div>
              )}

              {/* Hidden native file input */}
              <input
                ref={fileInputRef}
                id="post-cover-file"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="create-post__file-input"
                onChange={handleFileInput}
                aria-label="Selecionar imagem de capa do dispositivo"
              />
            </div>

            {/* Legenda da capa — padrão G1 "Descrição — Foto: Agência" */}
            <div className="input-field">
              <label htmlFor="post-cover-caption" className="input-label">
                Legenda da capa *
              </label>
              <input
                id="post-cover-caption"
                type="text"
                className="create-post__caption-input"
                placeholder="Ex.: Ator na cerimônia de abertura — Foto: REUTERS/Fotógrafo"
                value={form.cover_caption}
                onChange={set('cover_caption')}
                maxLength={300}
                required
              />
            </div>

            {/* Destaque na home — só 1 artigo pode ser o hero (backend garante
                unicidade ao salvar). Padrão Substack/NYT: curadoria manual. */}
            <div className="input-field">
              <label className="create-post__toggle">
                <input
                  type="checkbox"
                  checked={form.is_featured}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, is_featured: e.target.checked }))
                  }
                />
                <span>
                  Destacar no topo da home
                  <span className="create-post__toggle-hint">
                    Vira a matéria principal (hero). Marcar este desmarca o
                    destaque anterior automaticamente.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </form>

        {/* ── Preview ── */}
        {preview && (
          <aside
            className="create-post__preview"
            aria-label="Pré-visualização do artigo"
          >
            <div className="create-post__preview-header">
              <span>Pré-visualização</span>
            </div>
            <div className="create-post__preview-body">
              {form.category && (
                <span className="create-post__preview-category">
                  {categories.find((c) => String(c.id) === form.category)
                    ?.name ?? ''}
                </span>
              )}
              <h2 className="create-post__preview-title">
                {form.title || (
                  <span className="create-post__placeholder">
                    Título do artigo
                  </span>
                )}
              </h2>
              <p className="create-post__preview-excerpt">
                {form.excerpt || (
                  <span className="create-post__placeholder">
                    O resumo aparecerá aqui...
                  </span>
                )}
              </p>
              <div className="create-post__preview-meta">
                <span>{currentUser?.full_name}</span>
                <span>·</span>
                <span>
                  {new Date().toLocaleDateString('pt-BR', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <span>·</span>
                <span>{readingTime(form.body)} min de leitura</span>
              </div>
              {coverPreview && (
                <img
                  className="create-post__preview-img"
                  src={coverPreview}
                  alt="Capa do artigo"
                />
              )}
              {form.body && (
                <div className="create-post__preview-content article-body">
                  {/* O mesmo componente da matéria, com os erros marcados. */}
                  <ArticleBody body={form.body} preview />
                </div>
              )}
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}
