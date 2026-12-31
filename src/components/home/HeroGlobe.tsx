import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '@/motion/media';
import { afterLoadAndIdle } from '@/motion/idle';
import { onThemeChange } from '@/theme/theme';
import { createGlobeBase } from './globe/base';
import { globeMode, loadGlobeMotion, saveDataOn } from './globe/load';
import type { GlobeMotion } from './globe/globeMotion';
import './HeroGlobe.css';

/**
 * Globo do painel do hero (ADR-051 e ADR-058).
 *
 * Na montagem, desenha o pôster (o globo parado) no canvas: ele vem no
 * pacote de entrada, não disputa o LCP (canvas não é candidato) e ocupa o
 * espaço que o painel já reserva. Depois do `load` e do ócio, o chunk de
 * movimento chega e assume o desenho:
 * - com movimento reduzido, um quadro parado, com um fluxo completo, sem laço;
 * - sem ele, o giro e o ciclo dos fluxos, que para fora da tela, com a aba escondida e na pausa,
 *   e assenta parado (sem o botão de pausa) se o aparelho não o aguentar.
 * Com economia de dados, fica o pôster. Ao sair da home, tudo é liberado.
 *
 * Acessibilidade (WCAG 1.1.1 e 2.2.2): o palco é uma imagem com nome; o
 * canvas e as etiquetas ficam fora da árvore; o botão de pausa tem nome
 * fixo e o estado em `aria-pressed`.
 */

const LABEL_POSTER =
  'Globo terrestre pontilhado, com polos da cultura pop marcados em cores.';
const LABEL_FULL =
  'Globo terrestre pontilhado, com arcos de influência cultural: o K-pop sai de Seul; a moda nigeriana, de Lagos; Bollywood, de Mumbai; o romance japonês, de Tóquio; o reggaeton, de San Juan; e o funk e os memes, do Rio de Janeiro.';

export function HeroGlobe() {
  const panelRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const setPausedRef = useRef<(paused: boolean) => void>(() => {});
  const [full, setFull] = useState(false);
  const [canPause, setCanPause] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const panel = panelRef.current;
    const canvas = canvasRef.current;
    const labels = labelsRef.current;
    if (!panel || !canvas || !labels) return;
    const base = createGlobeBase(canvas);
    // sem canvas 2D, fica o fundo do painel
    if (!base) return;

    const mode = globeMode({
      saveData: saveDataOn(),
      reducedMotion: prefersReducedMotion(),
    });
    let motion: GlobeMotion | null = null;
    let disposed = false;
    // sem IntersectionObserver, o laço só para com a aba escondida e a pausa
    let onScreen = typeof IntersectionObserver === 'undefined';
    let userPaused = false;

    // tamanho e densidade do último ajuste
    let fitted = '';
    /** Ajusta a base ao painel; `false` se não há o que refazer. */
    const fit = () => {
      const { width, height } = panel.getBoundingClientRect();
      if (!width || !height) return false;
      const dpr = window.devicePixelRatio || 1;
      // o ResizeObserver avisa já ao ser ligado, sem nada ter mudado: refazer
      // o pôster aí atrasaria a primeira pintura da home (LCP)
      const size = `${width}x${height}@${dpr}`;
      if (size === fitted) return false;
      fitted = size;
      base.resize(width, height, dpr);
      return true;
    };
    const redraw = () => {
      if (motion) motion.redraw();
      else base.drawPoster();
    };
    const sync = () => {
      if (!motion || mode !== 'motion') return;
      if (onScreen && !document.hidden && !userPaused) motion.start();
      else motion.stop();
    };

    if (fit()) base.drawPoster();

    const ro =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (fit()) redraw();
          });
    ro?.observe(panel);

    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            onScreen = entries[entries.length - 1].isIntersecting;
            sync();
          });
    io?.observe(panel);

    const stopTheme = onThemeChange(() => {
      base.readTheme();
      redraw();
    });

    const onVisibility = () => sync();
    document.addEventListener('visibilitychange', onVisibility);

    setPausedRef.current = (next) => {
      userPaused = next;
      sync();
    };

    const cancelLoad =
      mode === 'static'
        ? () => {}
        : afterLoadAndIdle(() => {
            loadGlobeMotion().then(
              ({ createGlobeMotion }) => {
                if (disposed) return;
                motion = createGlobeMotion(base, labels, {
                  animate: mode === 'motion',
                  // aparelho lento: o giro assenta parado e a pausa sai
                  onSettle: () => setCanPause(false),
                });
                motion.redraw();
                setFull(true);
                if (mode === 'motion') setCanPause(true);
                sync();
              },
              () => {
                // o chunk não veio: o pôster fica
              },
            );
          });

    return () => {
      disposed = true;
      cancelLoad();
      ro?.disconnect();
      io?.disconnect();
      stopTheme();
      document.removeEventListener('visibilitychange', onVisibility);
      setPausedRef.current = () => {};
      motion?.dispose();
      motion = null;
      base.dispose();
    };
  }, []);

  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    setPausedRef.current(next);
  };

  return (
    <div ref={panelRef} className="home-hero__visual has-globe">
      <div
        className="hero-globe"
        role="img"
        aria-label={full ? LABEL_FULL : LABEL_POSTER}
      >
        <canvas
          ref={canvasRef}
          className="hero-globe__canvas"
          aria-hidden="true"
        />
        <div
          ref={labelsRef}
          className="hero-globe__labels"
          aria-hidden="true"
        />
      </div>
      {canPause && (
        <button
          type="button"
          className="hero-globe__pause"
          aria-label="Pausar a animação do globo"
          aria-pressed={paused}
          onClick={togglePause}
        >
          {paused ? (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <rect
                x="3.5"
                y="2.5"
                width="3"
                height="11"
                rx="0.5"
                fill="currentColor"
              />
              <rect
                x="9.5"
                y="2.5"
                width="3"
                height="11"
                rx="0.5"
                fill="currentColor"
              />
            </svg>
          )}
        </button>
      )}
    </div>
  );
}
