import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Button } from '../components/ui/Button';
import { useCascade } from '../motion/useCascade';
import { useLineReveal } from '../motion/useLineReveal';
import articleService, { type ApiArticle } from '../services/articleService';
import newsletterService from '../services/newsletterService';
import { extractApiError } from '../utils/extractApiError';
import { moveFocus } from '../utils/focusMove';
import '../styles/rise-title.css';
import './Newsletter.css';

/** Só o que o e-mail de sexta cumpre (ADR-059). */
const ITEMS = [
  {
    name: 'As análises da semana',
    text: 'Título, resumo e link de cada artigo publicado nos últimos 7 dias.',
  },
  {
    name: 'Direto ao ponto',
    text: 'Uma edição semanal, sem promoções, clickbait ou excesso de notificações.',
  },
];

const SAMPLE_SIZE = 3;

/** O navegador pode quebrar a linha no hífen: "e-" em cima, "mail" embaixo. */
const EMail = () => <span className="newsletter-page__nowrap">e-mail</span>;

/** O número é enfeite: a ordem já está na lista. */
const Index = ({ i }: { i: number }) => (
  <span className="newsletter-page__index" aria-hidden="true">
    0{i + 1}
  </span>
);

/**
 * Os três artigos publicados mais recentes. Não são os dos últimos 7 dias:
 * em semana sem artigo novo a seção ficaria vazia, e a página fica no ar.
 *
 * Enquanto a lista carrega, a seção ocupa o lugar sem aparecer. Sem artigo,
 * ou se a busca falhar, ela sai da página.
 */
function EditionSample() {
  const [articles, setArticles] = useState<ApiArticle[] | null>(null);

  useEffect(() => {
    let ignore = false;
    articleService
      // Sem o filtro, a equipe logada veria os próprios rascunhos aqui.
      .list({ status: 'published' })
      .then(({ data }) => {
        if (!ignore) setArticles(data.results.slice(0, SAMPLE_SIZE));
      })
      .catch(() => {
        if (!ignore) setArticles([]);
      });
    return () => {
      ignore = true;
    };
  }, []);

  if (articles?.length === 0) return null;

  return (
    <section
      className="newsletter-page__preview"
      aria-labelledby="newsletter-preview-title"
      style={articles ? undefined : { visibility: 'hidden' }}
    >
      <div>
        <p className="newsletter-page__eyebrow">Exemplo de edição</p>
        <h2 id="newsletter-preview-title">As análises da semana</h2>
        <p className="newsletter-page__preview-text">
          Só o que publicamos nos últimos 7 dias, com link para ler cada artigo
          no site.
        </p>
      </div>
      <div>
        <p
          id="newsletter-preview-note"
          className="newsletter-page__preview-note"
        >
          Os artigos mais recentes do site
        </p>
        <ol
          className="newsletter-page__preview-list"
          aria-labelledby="newsletter-preview-note"
        >
          {articles
            ? articles.map((article, i) => (
                <li key={article.id}>
                  <Index i={i} />
                  <Link to={`/noticia/${article.slug}`}>{article.title}</Link>
                </li>
              ))
            : Array.from({ length: SAMPLE_SIZE }, (_, i) => <li key={i} />)}
        </ol>
      </div>
    </section>
  );
}

export function Newsletter() {
  const [email, setEmail] = useState('');
  // loading → done (✓ no botão) → success (o cartão de confirmação)
  const [status, setStatus] = useState<
    'idle' | 'loading' | 'done' | 'success' | 'error'
  >('idle');
  const [message, setMessage] = useState('');
  const sending = status === 'loading' || status === 'done';
  // Ímã do "Assinar": age no formulário e nunca cobre o campo.
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const successRef = useRef<HTMLHeadingElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useLineReveal(titleRef, 'newsletter', { duration: 0.9, stagger: 0.1 });
  const itemsRef = useCascade<HTMLUListElement>();

  // O "Assinar" some com o formulário: o foco vai para a confirmação. O
  // leitor de tela a lê por isso, então o cartão não é `role="status"`.
  useEffect(() => {
    if (status === 'success') moveFocus(successRef.current);
  }, [status]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus('loading');
    setMessage('');
    try {
      const { data } = await newsletterService.subscribe(email.trim());
      setMessage(data.detail);
      setStatus('done');
    } catch (err: unknown) {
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
    <PageLayout invite={false}>
      <article className="newsletter-page">
        <div className="container newsletter-page__container">
          <section className="newsletter-page__hero">
            <header className="newsletter-page__header">
              <p className="newsletter-page__eyebrow">Newsletter semanal</p>
              <h1 ref={titleRef} className="newsletter-page__title">
                Cultura, poder e contexto <em>na sua caixa de entrada.</em>
              </h1>
              <p className="newsletter-page__lede">
                Uma vez por semana, as análises que publicamos sobre o que a
                cultura pop revela de política, economia e relações
                internacionais.
              </p>
              <ul
                className="newsletter-page__rhythm"
                aria-label="Como funciona"
              >
                <li>1 edição por semana</li>
                <li>Cancele quando quiser</li>
              </ul>
            </header>

            <div className="newsletter-page__signup">
              <p className="newsletter-page__signup-kicker">
                Entre para a lista
              </p>
              <h2 className="newsletter-page__signup-title">
                Receba a próxima edição.
              </h2>
              <p className="newsletter-page__signup-lede">
                Sai às sextas, com os artigos dos últimos 7 dias. Em semana sem
                artigo novo, nenhum <EMail /> sai.
              </p>

              {status === 'success' ? (
                <div className="newsletter-page__success">
                  <div
                    className="newsletter-page__success-icon"
                    aria-hidden="true"
                  >
                    ✓
                  </div>
                  <h2
                    ref={successRef}
                    tabIndex={-1}
                    className="rise-title"
                    aria-describedby="newsletter-success-next"
                  >
                    {message || 'Inscrição confirmada.'}
                  </h2>
                  <p id="newsletter-success-next">
                    Você receberá um <EMail /> de boas-vindas em instantes. Se
                    não chegar, confira a pasta de spam e marque como "não é
                    spam" para garantir as próximas edições.
                  </p>
                </div>
              ) : (
                <form
                  ref={formRef}
                  className="newsletter-page__form"
                  onSubmit={handleSubmit}
                  noValidate
                >
                  <label
                    htmlFor="newsletter-email"
                    className="newsletter-page__label"
                  >
                    Seu e-mail
                  </label>
                  <div className="newsletter-page__field">
                    <input
                      ref={inputRef}
                      id="newsletter-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu@email.com"
                      aria-describedby={
                        status === 'error' ? 'newsletter-error' : undefined
                      }
                      required
                      disabled={sending}
                    />
                    <Button
                      type="submit"
                      variant="inverse"
                      size="lg"
                      magnet={{ zone: formRef, guard: inputRef, max: 18 }}
                      feedback={
                        status === 'loading'
                          ? 'busy'
                          : status === 'done'
                            ? 'done'
                            : 'idle'
                      }
                      onFeedbackEnd={() => {
                        setStatus('success');
                        setEmail('');
                      }}
                      disabled={sending}
                    >
                      {sending ? 'Inscrevendo…' : 'Assinar'}
                    </Button>
                  </div>
                  {status === 'error' && (
                    <p
                      id="newsletter-error"
                      className="newsletter-page__error"
                      role="alert"
                    >
                      {message}
                    </p>
                  )}
                  <p className="newsletter-page__privacy">
                    Usamos seu <EMail /> só para enviar a newsletter. Você pode
                    cancelar a qualquer momento — o link de cancelamento vai em
                    cada edição.
                  </p>
                </form>
              )}
            </div>
          </section>

          <section className="newsletter-page__what">
            <div>
              <p className="newsletter-page__eyebrow">O que chega até você</p>
              <h2>
                Menos ruído.
                <br />
                Mais contexto.
              </h2>
            </div>
            <ul ref={itemsRef}>
              {ITEMS.map(({ name, text }, i) => (
                <li key={name}>
                  <Index i={i} />
                  <div>
                    <strong>{name}</strong>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <EditionSample />
        </div>
      </article>
    </PageLayout>
  );
}
