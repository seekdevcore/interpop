/**
 * Movimento do globo do hero (Fatia 7, ADR-051).
 *
 * Chunk separado, pedido só depois do `load` e do ócio (`load.ts`). Sobre
 * a base do pacote de entrada, desenha os arcos dos seis fluxos crescendo
 * a partir da cidade de origem, os pulsos que correm por eles, as
 * etiquetas "Cidade · Fluxo" e o giro. Com `animate: false` (movimento
 * reduzido) desenha um quadro parado e completo, sem laço.
 *
 * Aparelho lento: os primeiros 60 intervalos do giro servem de sondagem.
 * Intervalo acima de 20 ms é um quadro perdido (o tempo do
 * `requestAnimationFrame` anda em degraus do vsync: 16,7 ms ou 33,3 ms a
 * 60 Hz, por isso a mediana não serve). Se um quarto deles se perder (menos
 * de uns 48 quadros por segundo), o canvas está pesando na linha principal
 * (sem aceleração, o raster do canvas roda nela). O giro então assenta no
 * quadro parado e completo, para de vez e avisa por `onSettle`.
 */
import type { GlobeBase } from './base';
import { CITY, COLORS, FLOWS, v3, type Vec3 } from './geo';

export interface GlobeMotion {
  /**
   * Começa o laço (não faz nada parado, assentado, já rodando ou depois do
   * dispose).
   */
  start(): void;
  /** Para o laço; o quadro atual fica na tela. */
  stop(): void;
  /** Redesenha o quadro atual sem avançar o tempo (depois de um resize). */
  redraw(): void;
  /** Para o laço e tira as etiquetas. */
  dispose(): void;
}

/** Pontos de cada arco (49, de 0 a 48). */
const SEGMENTS = 48;
/** Duração do crescimento de cada arco, em segundos. */
const GROW = 1.6;
/** Giro, em radianos por segundo. */
const SPIN = 0.12;
/** Volta do pulso pelo arco, em voltas por segundo. */
const PULSE = 0.32;
/** Intervalos entre quadros medidos antes de decidir se o giro fica. */
const PROBE = 60;
/** Intervalo acima disso (em ms) é um quadro perdido. */
const LOST_MS = 20;
/** Quadros perdidos na sondagem que assentam o giro (um quarto). */
const LOST_MAX = PROBE / 4;

/**
 * Arco entre duas cidades por interpolação esférica, subindo acima da
 * superfície em proporção à distância.
 */
function arcPoints(a: Vec3, b: Vec3): Float32Array {
  const dot = Math.min(
    1,
    Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]),
  );
  const om = Math.acos(dot);
  const so = Math.sin(om);
  const h = 0.03 + 0.2 * (om / Math.PI);
  const pts = new Float32Array((SEGMENTS + 1) * 3);
  for (let k = 0; k <= SEGMENTS; k++) {
    const t = k / SEGMENTS;
    const ka = Math.sin((1 - t) * om) / so;
    const kb = Math.sin(t * om) / so;
    const s = 1.004 + h * Math.sin(Math.PI * t);
    pts[k * 3] = (a[0] * ka + b[0] * kb) * s;
    pts[k * 3 + 1] = (a[1] * ka + b[1] * kb) * s;
    pts[k * 3 + 2] = (a[2] * ka + b[2] * kb) * s;
  }
  return pts;
}

const easeInOut = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

interface Arc {
  pts: Float32Array;
  color: string;
  delay: number;
  /** Posição do pulso no arco, de 0 a 1. */
  t: number;
}

interface Label {
  v: Vec3;
  el: HTMLSpanElement;
  down: boolean;
  w: number;
  h: number;
  transform: string;
  opacity: string;
}

export function createGlobeMotion(
  base: GlobeBase,
  labelsEl: HTMLElement,
  {
    animate,
    onSettle,
  }: {
    animate: boolean;
    /** Chamado uma vez, se o aparelho não aguentar o giro. */
    onSettle?: () => void;
  },
): GlobeMotion {
  const { ctx } = base;
  const arcs: Arc[] = [];
  const labels: Label[] = [];

  FLOWS.forEach((fl, fi) => {
    const a = v3(...CITY[fl.from]);
    const el = document.createElement('span');
    el.className = 'hero-globe__label';
    el.style.setProperty('--c', COLORS[fl.cat]);
    el.textContent = `${fl.from} · ${fl.name}`;
    labelsEl.appendChild(el);
    labels.push({
      v: a,
      el,
      down: Boolean(fl.down),
      w: 0,
      h: 0,
      transform: '',
      opacity: '',
    });
    fl.to.forEach((dst, di) => {
      arcs.push({
        pts: arcPoints(a, v3(...CITY[dst])),
        color: COLORS[fl.cat],
        delay: 0.3 + fi * 0.15 + di * 0.1,
        // pulsos espalhados, sem sorteio (o quadro é o mesmo a cada visita)
        t: (arcs.length * 0.618) % 1,
      });
    });
  });

  let raf = 0;
  let last = 0;
  let elapsed = 0;
  let disposed = false;
  /** Cai para `false` se o aparelho não aguentar o giro. */
  let moving = animate;
  /** Intervalos medidos e perdidos da sondagem; `probed` vira -1 na decisão. */
  let probed = 0;
  let lost = 0;

  function drawArcs(dt: number) {
    const { f, d } = base;
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = (0.011 * f) / d;
    ctx.lineCap = 'round';
    for (const arc of arcs) {
      const g = moving
        ? Math.min(1, Math.max(0, (elapsed - arc.delay) / GROW))
        : 1;
      const upto = Math.floor(easeInOut(g) * SEGMENTS);
      if (upto < 1) continue;
      const p = arc.pts;
      ctx.strokeStyle = arc.color;
      ctx.beginPath();
      let pen = false;
      for (let k = 0; k <= upto; k++) {
        base.project(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
        if (base.visible()) {
          if (pen) ctx.lineTo(base.px, base.py);
          else ctx.moveTo(base.px, base.py);
          pen = true;
        } else {
          pen = false;
        }
      }
      ctx.stroke();
      if (g < 1) continue;

      // ponto de chegada
      const e = SEGMENTS * 3;
      base.project(p[e], p[e + 1], p[e + 2]);
      if (base.visible()) {
        ctx.fillStyle = COLORS.point;
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        ctx.arc(base.px, base.py, (0.009 * f) / d, 0, Math.PI * 2);
        ctx.fill();
      }
      // pulso correndo pelo arco
      if (moving) {
        arc.t = (arc.t + dt * PULSE) % 1;
        const k = arc.t * SEGMENTS;
        const k0 = Math.floor(k);
        const k1 = Math.min(SEGMENTS, k0 + 1);
        const u = k - k0;
        base.project(
          p[k0 * 3] + (p[k1 * 3] - p[k0 * 3]) * u,
          p[k0 * 3 + 1] + (p[k1 * 3 + 1] - p[k0 * 3 + 1]) * u,
          p[k0 * 3 + 2] + (p[k1 * 3 + 2] - p[k0 * 3 + 2]) * u,
        );
        if (base.visible()) {
          ctx.fillStyle = COLORS.point;
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(base.px, base.py, (0.0132 * f) / d, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 0.95;
    }
    ctx.globalAlpha = 1;
  }

  function placeLabels() {
    const { W } = base;
    for (const l of labels) {
      const facing = base.project(
        l.v[0] * 1.004,
        l.v[1] * 1.004,
        l.v[2] * 1.004,
      );
      base.project(l.v[0] * 1.02, l.v[1] * 1.02, l.v[2] * 1.02);
      if (!l.w) {
        l.w = l.el.offsetWidth;
        l.h = l.el.offsetHeight;
      }
      const x = Math.min(Math.max(base.px - l.w / 2, 6), W - l.w - 6);
      const y = l.down ? base.py + 9 : base.py - l.h - 9;
      const transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      const opacity =
        facing > 0.25 ? Math.min(1, (facing - 0.25) * 4).toFixed(2) : '0';
      // só escreve o que mudou (cada escrita invalida o estilo da etiqueta)
      if (transform !== l.transform) {
        l.el.style.transform = transform;
        l.transform = transform;
      }
      if (opacity !== l.opacity) {
        l.el.style.opacity = opacity;
        l.opacity = opacity;
      }
    }
  }

  function draw(dt: number) {
    if (!base.W || !base.H) return;
    base.beginFrame();
    base.drawGlobe();
    drawArcs(dt);
    base.drawOrigins();
    placeLabels();
  }

  function settle() {
    raf = 0;
    moving = false;
    draw(0);
    onSettle?.();
  }

  function frame(now: number) {
    // o primeiro quadro de cada volta não tem intervalo (last = 0)
    if (probed >= 0 && last) {
      if (now - last > LOST_MS) lost++;
      if (++probed === PROBE) {
        probed = -1;
        if (lost >= LOST_MAX) return settle();
      }
    }
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    elapsed += dt;
    base.rot.y += dt * SPIN;
    draw(dt);
  }

  return {
    start() {
      if (disposed || !moving || raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    redraw() {
      if (!disposed) draw(0);
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      disposed = true;
      labels.forEach((l) => l.el.remove());
      labels.length = 0;
    },
  };
}
