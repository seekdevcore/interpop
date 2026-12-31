import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { moveFocus } from '@/utils/focusMove';
import { VIDEO } from './video';

/**
 * Vídeo que só carrega depois do clique. Quem só lê a página não manda nada
 * ao YouTube; por isso a capa é feita aqui, sem a miniatura do servidor dele.
 */
export function VideoPlayer() {
  const [playing, setPlaying] = useState(false);
  const playerRef = useRef<HTMLIFrameElement>(null);

  // O botão com o foco some no clique.
  useEffect(() => {
    if (playing) moveFocus(playerRef.current);
  }, [playing]);

  return (
    <div className="about-video__frame">
      {playing ? (
        <iframe
          ref={playerRef}
          src={`https://www.youtube-nocookie.com/embed/${VIDEO.id}?autoplay=1`}
          title={`Para entender soft power: ${VIDEO.title}, do canal ${VIDEO.channel}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          // Sem o endereço do site, o YouTube recusa o vídeo (erro 153).
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <div className="about-video__cover">
          <p className="about-video__title" lang={VIDEO.lang}>
            {VIDEO.title}
          </p>
          <Button variant="inverse" onClick={() => setPlaying(true)}>
            <Play size={16} strokeWidth={2.5} aria-hidden="true" />
            Assistir ao vídeo
          </Button>
        </div>
      )}
    </div>
  );
}
