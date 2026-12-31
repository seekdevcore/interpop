/**
 * Movimento do globo do hero (ADR-051 e ADR-058).
 *
 * Chunk separado, pedido só depois do `load` e do ócio (`load.ts`). Sobre
 * a base do pacote de entrada, mostra um fluxo por vez (`flowCycle.ts`): os
 * arcos crescem da cidade de origem, ficam e somem, com a etiqueta
 * "Cidade · Fluxo" e o giro. Com `animate: false` (movimento reduzido)
 * desenha um quadro parado, com um fluxo completo, sem laço.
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
import {
  GROW,
  LABEL_IN,
  FADE,
  STAGGER,
  clamp01,
  cycleTime,
  labelFacing,
  pickFlow,
  stillTime,
  type FlowScore,
} from './flowCycle';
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
  /** Para o laço e tira a etiqueta. */
  dispose(): void;
}

/** Pontos de cada arco (49, de 0 a 48). */
const SEGMENTS = 48;
/** Segmentos por traço: o arco vai de fraco na origem a forte na ponta. */
const STROKE_STEP = 4;
/** Giro, em radianos por segundo. */
const SPIN = 0.12;
/** Onda que se abre na chegada de cada arco, em segundos. */
const RIPPLE = 1.1;
/** Volta do anel na cidade de origem, em segundos. */
const RING = 1.4;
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
  const h = 0.02 + 0.14 * (om / Math.PI);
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

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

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
  const flows = FLOWS.map((fl) => {
    const from = v3(...CITY[fl.from]);
    return {
      from,
      down: Boolean(fl.down),
      text: `${fl.from} · ${fl.name}`,
      color: COLORS[fl.cat],
      arcs: fl.to.map((dst) => arcPoints(from, v3(...CITY[dst]))),
    };
  });
  // pontos do arco em desenho: x e y na tela e se estão à vista; o último
  // lugar é da ponta, que anda entre dois pontos enquanto o arco cresce
  const screen = new Float32Array((SEGMENTS + 2) * 2);
  const seen = new Uint8Array(SEGMENTS + 2);

  const label = document.createElement('span');
  label.className = 'hero-globe__label';
  labelsEl.appendChild(label);
  let labelW = 0;
  let labelH = 0;
  let transform = '';
  let opacity = '';

  /** Fluxo da vez, há quanto tempo está no ar e o último ciclo de cada um. */
  let active = 0;
  let t = 0;
  let cycle = 0;
  const shown = flows.map(() => -1);

  let raf = 0;
  let last = 0;
  let disposed = false;
  /** Cai para `false` se o aparelho não aguentar o giro. */
  let moving = animate;
  /** Intervalos medidos e perdidos da sondagem; `probed` vira -1 na decisão. */
  let probed = 0;
  let lost = 0;

  /** Como o fluxo `i` ficaria se começasse agora, com o giro já contado. */
  function score(i: number): FlowScore {
    const { from, arcs } = flows[i];
    const hold = stillTime(arcs.length);
    const spin = moving ? SPIN : 0;
    let legible = 0;
    for (let s = 0; s < 6; s++) {
      base.aim((LABEL_IN + ((hold - LABEL_IN) * s) / 5) * spin);
      legible += labelFacing(base.project(...from));
    }
    base.aim((hold - 1) * spin);
    let inSight = 0;
    let all = 0;
    for (const p of arcs) {
      for (let k = 0; k <= SEGMENTS; k += 4) {
        base.project(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
        if (base.visible()) inSight++;
        all++;
      }
    }
    return { label: legible / 6, arcs: inSight / all };
  }

  function nextFlow() {
    active = pickFlow(
      flows.map((_, i) => score(i)),
      shown,
    );
    shown[active] = cycle++;
    t = 0;
    label.textContent = flows[active].text;
    label.style.setProperty('--c', flows[active].color);
    labelW = 0;
  }
  nextFlow();

  function dot(radius: number, color: string, alpha: number) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(base.px, base.py, (radius * base.f) / base.d, 0, Math.PI * 2);
    ctx.fill();
  }

  function ring(radius: number, color: string, alpha: number, width: number) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(base.px, base.py, (radius * base.f) / base.d, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** Acrescenta ao caminho os pontos `a` a `b` à vista. */
  function trace(a: number, b: number) {
    let pen = false;
    for (let k = a; k <= b; k++) {
      if (!seen[k]) {
        pen = false;
        continue;
      }
      if (pen) ctx.lineTo(screen[k * 2], screen[k * 2 + 1]);
      else ctx.moveTo(screen[k * 2], screen[k * 2 + 1]);
      pen = true;
    }
  }

  /** Um arco, `age` segundos depois de começar a crescer. */
  function drawArc(p: Float32Array, color: string, age: number, fade: number) {
    const grown = clamp01(age / GROW);
    if (grown <= 0) return;
    const head = easeOut(grown) * SEGMENTS;
    const full = Math.floor(head);
    const end = head > full ? full + 1 : full;
    for (let k = 0; k <= end; k++) {
      // a ponta fica entre o último ponto inteiro e o seguinte
      const j = Math.min(k, full) * 3;
      const u = k > full ? head - full : 0;
      const q = u ? j + 3 : j;
      base.project(
        p[j] + (p[q] - p[j]) * u,
        p[j + 1] + (p[q + 1] - p[j + 1]) * u,
        p[j + 2] + (p[q + 2] - p[j + 2]) * u,
      );
      screen[k * 2] = base.px;
      screen[k * 2 + 1] = base.py;
      seen[k] = base.visible() ? 1 : 0;
    }

    const width = (0.013 * base.f) / base.d;
    ctx.strokeStyle = color;
    // brilho largo e fraco por baixo do traço
    ctx.globalAlpha = fade * 0.16;
    ctx.lineWidth = width * 3.4;
    ctx.beginPath();
    trace(0, end);
    ctx.stroke();
    ctx.lineWidth = width;
    for (let k = 0; k < end; k += STROKE_STEP) {
      const to = Math.min(end, k + STROKE_STEP);
      ctx.globalAlpha = fade * (0.3 + (0.7 * to) / end);
      ctx.beginPath();
      trace(k, to);
      ctx.stroke();
    }

    // a base ainda aponta para a ponta do arco
    if (!seen[end]) return;
    if (grown < 1) {
      dot(0.016, COLORS.point, fade);
      dot(0.04, color, fade * 0.35);
      return;
    }
    dot(0.01, COLORS.point, fade * 0.95);
    const u = (age - GROW) / RIPPLE;
    if (u < 1)
      ring(0.012 + 0.06 * easeOut(u), color, fade * (1 - u) * 0.9, width * 0.9);
  }

  function placeLabel(from: Vec3, down: boolean, alpha: number) {
    const facing = base.project(...from);
    base.project(from[0] * 1.02, from[1] * 1.02, from[2] * 1.02);
    if (!labelW) {
      labelW = label.offsetWidth;
      labelH = label.offsetHeight;
    }
    // inteira dentro do painel, a 8 px da borda
    const x = Math.max(8, Math.min(base.px - labelW / 2, base.W - labelW - 8));
    const y = Math.max(
      8,
      Math.min(
        down ? base.py + 12 : base.py - labelH - 12,
        base.H - labelH - 8,
      ),
    );
    const move = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    const show = (alpha * labelFacing(facing)).toFixed(2);
    // só escreve o que mudou (cada escrita invalida o estilo da etiqueta)
    if (move !== transform) label.style.transform = transform = move;
    if (show !== opacity) label.style.opacity = opacity = show;
  }

  function draw() {
    if (!base.W || !base.H) return;
    const flow = flows[active];
    const n = flow.arcs.length;
    // parado, o fim da permanência: tudo completo e nada sumindo
    const at = moving ? t : stillTime(n);
    const fade = 1 - clamp01((at - stillTime(n)) / FADE);

    base.beginFrame();
    base.drawGlobe();
    ctx.lineCap = 'round';
    flow.arcs.forEach((p, i) => drawArc(p, flow.color, at - i * STAGGER, fade));
    const on = easeOut(clamp01(at / LABEL_IN)) * fade;
    base.drawOrigins(active, on);
    const { from } = flow;
    if (base.project(...from) > 1 / base.d) {
      const u = (at % RING) / RING;
      ring(0.02 + 0.05 * u, flow.color, on * (1 - u) * 0.8, 1.2);
    }
    ctx.globalAlpha = 1;
    placeLabel(from, flow.down, clamp01(at / LABEL_IN) * fade);
  }

  function settle() {
    raf = 0;
    moving = false;
    draw();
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
    base.rot.y += dt * SPIN;
    t += dt;
    if (t >= cycleTime(flows[active].arcs.length)) nextFlow();
    draw();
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
      if (!disposed) draw();
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      disposed = true;
      label.remove();
    },
  };
}
