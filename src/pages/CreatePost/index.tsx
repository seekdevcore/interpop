import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import articleService, { type ApiArticle } from '@/services/articleService';
import { articleAccess } from '@/utils/contentAccess';
import { Editor } from './Editor';
import { Header } from './Header';
import './CreatePost.css';

interface Session {
  /** Muda quando é outra matéria, e o editor começa do zero. */
  key: number;
  /** A matéria que o editor busca ao abrir; `null` na nova. */
  loads: string | null;
  url: string | null;
  /** O endereço que a matéria aberta ganhou ao ser salva. */
  adopted: string | null;
}

/** `/criar-publicacao` e `/editar-publicacao/:slug`. */
export function CreatePost() {
  const navigate = useNavigate();
  const { slug: url = null } = useParams();
  const [session, setSession] = useState<Session>({
    key: 0,
    loads: url,
    url,
    adopted: null,
  });

  const restart = (loads: string | null) =>
    setSession({ key: session.key + 1, loads, url: loads, adopted: null });

  if (url !== session.url) {
    // Salvar troca o endereço sem remontar: a pessoa continua onde estava.
    if (url && url === session.adopted) setSession({ ...session, url });
    else restart(url);
  }

  return (
    <Loader
      key={session.key}
      slug={session.loads}
      focusTitle={session.key > 0 && !session.loads}
      onAddress={(slug) => {
        if (slug === url) return;
        setSession({ ...session, adopted: slug });
        void navigate(`/editar-publicacao/${slug}`, {
          replace: true,
          state: { sameScreen: true },
        });
      }}
      onNew={() => (url ? void navigate('/criar-publicacao') : restart(null))}
    />
  );
}

interface LoaderProps {
  slug: string | null;
  focusTitle: boolean;
  onAddress: (slug: string) => void;
  onNew: () => void;
}

/** O editor só abre com a matéria em mãos: a cópia local é comparada com ela. */
function Loader({ slug, ...editor }: LoaderProps) {
  const { can, currentUser } = useAuth();
  const [article, setArticle] = useState<ApiArticle | 'failed' | null>(null);

  useEffect(() => {
    if (!slug) return;
    let current = true;
    articleService.get(slug).then(
      ({ data }) => current && setArticle(data),
      () => current && setArticle('failed'),
    );
    return () => {
      current = false;
    };
  }, [slug]);

  if (!slug) return <Editor article={null} {...editor} />;

  const subtitle =
    article === null ? (
      <p role="status">Carregando…</p>
    ) : article === 'failed' ? (
      <p role="alert">Não foi possível carregar a publicação para edição.</p>
    ) : (
      // O servidor recusaria ao salvar: avisa antes de a pessoa escrever.
      !articleAccess(can, currentUser, article).canEdit && (
        <p role="alert">Você não pode editar esta publicação.</p>
      )
    );
  if (subtitle)
    return (
      <main className="create-post">
        <Header title="Editar publicação" subtitle={subtitle} />
      </main>
    );
  return <Editor article={article as ApiArticle} {...editor} />;
}
