import { useEffect, useRef } from 'react';

/**
 * Barra de leitura do artigo (Fatia 6d).
 *
 * O preenchimento cresce com `transform: scaleX(p)` escrito direto no
 * elemento, no máximo uma vez por quadro. Antes, cada evento de rolagem
 * passava por um setState da página inteira e mudava a largura (layout a
 * cada quadro). Agora o quadro de rolagem só lê `scrollY` e escreve um
 * transform, que o navegador compõe sem refazer layout.
 *
 * O motor é este, não o ScrollTrigger: o plugin faria a mesma escrita por
 * quadro, custaria ~17 kB gzip a mais na página do artigo e não percebe
 * sozinho quando o conteúdo cresce (comentários, imagens). Medição e
 * decisão no ADR-050, seção da Fatia 6d.
 *
 * `p` é a fração da página rolada (`scrollY / (scrollHeight - clientHeight)`),
 * a mesma conta de antes. A altura útil é medida de novo quando o corpo muda
 * de tamanho (ResizeObserver) ou a janela muda, nunca no quadro de rolagem.
 *
 * A barra é decorativa (`aria-hidden`): repete a posição de rolagem que o
 * navegador já expõe, e um `progressbar` mudando a cada pixel faz o leitor
 * de tela anunciar sem parar.
 */
export function ReadingProgress() {
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fill = fillRef.current;
    if (!fill) return;
    const root = document.documentElement;
    let max = 0;
    let stale = true;
    let last = -1;
    let frame = 0;

    const paint = () => {
      frame = 0;
      if (stale) {
        max = root.scrollHeight - root.clientHeight;
        stale = false;
      }
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      if (p === last) return;
      last = p;
      fill.style.transform = `scaleX(${p})`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const remeasure = () => {
      stale = true;
      schedule();
    };

    paint();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', remeasure);
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(remeasure);
    observer?.observe(document.body);

    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', remeasure);
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
  }, []);

  return (
    <div className="article-progress" aria-hidden="true">
      <div ref={fillRef} className="article-progress__fill" />
    </div>
  );
}
