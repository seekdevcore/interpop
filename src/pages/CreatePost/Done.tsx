import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';

interface DoneProps {
  /** Id do título, que recebe o foco. */
  titleId: string;
  title: string;
  coverUrl: string | null;
  /** A matéria já estava no ar e só foi alterada. */
  updated: boolean;
  onNew: () => void;
}

/** O que aparece no lugar do editor depois de publicar. */
export function Done({ titleId, title, coverUrl, updated, onNew }: DoneProps) {
  const navigate = useNavigate();
  const { can } = useAuth();
  return (
    <main className="create-post__success">
      <div className="create-post__success-card">
        <div className="create-post__success-icon" aria-hidden="true">
          ✓
        </div>
        <h1 id={titleId} tabIndex={-1}>
          {updated ? 'Alterações salvas!' : 'Publicação enviada!'}
        </h1>
        <p>
          "<strong>{title}</strong>"
          {updated
            ? ' já aparece atualizada para os leitores da Interpop.'
            : ' foi publicada com sucesso e já está disponível para os leitores da Interpop.'}
        </p>
        {coverUrl && (
          <img
            src={coverUrl}
            alt="Capa da publicação"
            className="create-post__success-thumb"
          />
        )}
        <div className="create-post__success-actions">
          <Button variant="primary" size="lg" onClick={() => navigate('/')}>
            Ver no site
          </Button>
          {can('articles.create') && (
            <Button variant="outline" size="lg" onClick={onNew}>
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
