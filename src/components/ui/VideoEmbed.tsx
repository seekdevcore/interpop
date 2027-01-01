import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Play } from 'lucide-react';
import { Button } from './Button';
import { moveFocus } from '@/utils/focusMove';
import './VideoEmbed.css';

interface VideoEmbedProps {
  /** Endereço do player, montado pelo código. Nunca o texto que alguém digitou. */
  src: string;
  /** Nome do player para o leitor de tela. */
  title: string;
  /** `id` do texto que descreve o vídeo, quando há um. */
  describedBy?: string;
  /** O que a capa diz, acima do botão. */
  children: ReactNode;
}

/**
 * Vídeo que só carrega depois do clique. Quem só lê a página não manda nada ao
 * YouTube nem ao Vimeo; por isso a capa é feita aqui, sem a miniatura deles.
 */
export function VideoEmbed({
  src,
  title,
  describedBy,
  children,
}: VideoEmbedProps) {
  const [playing, setPlaying] = useState(false);
  const playerRef = useRef<HTMLIFrameElement>(null);

  // O botão com o foco some no clique.
  useEffect(() => {
    if (playing) moveFocus(playerRef.current);
  }, [playing]);

  return (
    <div className="video-embed">
      {playing ? (
        <iframe
          ref={playerRef}
          src={src}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          // Sem o endereço do site, o YouTube recusa o vídeo (erro 153).
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <div className="video-embed__cover">
          {children}
          <Button
            variant="inverse"
            aria-describedby={describedBy}
            onClick={() => setPlaying(true)}
          >
            <Play size={16} strokeWidth={2.5} aria-hidden="true" />
            Assistir ao vídeo
          </Button>
        </div>
      )}
    </div>
  );
}
