/**
 * Base do globo do hero (Fatia 7, ADR-051): câmera, projeção e o pôster.
 *
 * Vai no pacote de entrada. Desenha num `canvas` 2D o globo parado: o
 * disco do oceano, a borda, os continentes em pontos e as cidades de
 * origem viradas para a câmera. O chunk de movimento (`globeMotion.ts`)
 * reaproveita a mesma base para os arcos, os pulsos e o giro.
 *
 * Sem `Path2D` (o jsdom não tem): os pontos de cada faixa de profundidade
 * vão num `beginPath` com vários `rect` e um `fill`, o mesmo custo.
 */
import { tokenColor } from '@/theme/tokenColor';
import {
  COLORS,
  CITY,
  FLOWS,
  START_ROTATION,
  T15,
  camDist,
  landPoints,
  v3,
  type Rotation,
  type Vec3,
} from './geo';

export interface GlobeBase {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** Rotação atual (y, depois x), em radianos; o movimento a altera. */
  readonly rot: Rotation;
  /** Largura e altura em pixels CSS. */
  readonly W: number;
  readonly H: number;
  /** Distância focal (px) e distância da câmera ao centro do globo. */
  readonly f: number;
  readonly d: number;
  /** Posição na tela do último ponto projetado. */
  readonly px: number;
  readonly py: number;
  /** Ajusta o buffer ao painel, com densidade de pixels limitada a 2. */
  resize(w: number, h: number, dpr: number): void;
  /** Relê a cor do oceano, que muda com o tema. */
  readTheme(): void;
  /** Prepara o quadro: rotação, escala e tela limpa. */
  beginFrame(): void;
  /** Projeta um ponto; devolve a profundidade dele (1 = de frente). */
  project(x: number, y: number, z: number): number;
  /** O último ponto projetado não está atrás da esfera. */
  visible(): boolean;
  /** Disco, borda e continentes. */
  drawGlobe(): void;
  /** As cidades de origem viradas para a câmera. */
  drawOrigins(): void;
  /** O quadro parado do pacote de entrada. */
  drawPoster(): void;
  /** Solta o buffer do canvas (largura e altura zeradas). */
  dispose(): void;
}

/** Faixas de profundidade dos pontos de terra (os do fundo mais apagados). */
const BUCKETS = 6;

export function createGlobeBase(canvas: HTMLCanvasElement): GlobeBase | null {
  const maybeCtx = canvas.getContext('2d');
  if (!maybeCtx) return null;
  const ctx = maybeCtx;

  const land = landPoints();
  const n = land.length / 3;
  // por ponto: x e y na tela, lado do quadrado; e a faixa (255 = escondido)
  const screen = new Float32Array(n * 3);
  const bucket = new Uint8Array(n);
  const origins: Array<{ v: Vec3; color: string }> = FLOWS.map((fl) => ({
    v: v3(...CITY[fl.from]),
    color: COLORS[fl.cat],
  }));

  const rot: Rotation = { ...START_ROTATION };
  let ocean = '';
  let W = 0;
  let H = 0;
  let dpr = 1;
  let d = 4;
  let f = 1;
  let cx = 1;
  let sx = 0;
  let cy = 1;
  let sy = 0;
  // último ponto projetado: na tela e já girado (para a oclusão)
  let px = 0;
  let py = 0;
  let rx = 0;
  let ry = 0;
  let rz = 0;

  function project(x: number, y: number, z: number): number {
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cx - z1 * sx;
    const z2 = y * sx + z1 * cx;
    const k = f / (d - z2);
    px = W / 2 + x1 * k;
    py = H / 2 - y2 * k;
    rx = x1;
    ry = y2;
    rz = z2;
    return z2;
  }

  /**
   * O raio da câmera (0, 0, d) até o ponto não cruza a esfera antes dele.
   * Serve para o que fica acima da superfície (arcos e pulsos).
   */
  function visible(): boolean {
    const dz = rz - d;
    const a = rx * rx + ry * ry + dz * dz;
    const b = 2 * dz * d;
    const c = d * d - 1;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return true;
    return (-b - Math.sqrt(disc)) / (2 * a) >= 0.999;
  }

  // lida na criação e na troca de tema: a cada quadro custaria caro
  function readTheme() {
    ocean = tokenColor('--clr-globe-bg', COLORS.ocean);
  }
  readTheme();

  function beginFrame() {
    cy = Math.cos(rot.y);
    sy = Math.sin(rot.y);
    cx = Math.cos(rot.x);
    sx = Math.sin(rot.x);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
  }

  function drawGlobe() {
    const R = Math.tan(Math.asin(1 / d)) * f;
    ctx.globalAlpha = 1;
    ctx.fillStyle = ocean;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.rim;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const horizon = 1 / d;
    for (let i = 0; i < n; i++) {
      const z = project(land[i * 3], land[i * 3 + 1], land[i * 3 + 2]);
      if (z <= horizon) {
        bucket[i] = 255;
        continue;
      }
      const s = 1.2 + 0.8 * z;
      bucket[i] = Math.min(BUCKETS - 1, Math.floor(z * BUCKETS));
      screen[i * 3] = px - s / 2;
      screen[i * 3 + 1] = py - s / 2;
      screen[i * 3 + 2] = s;
    }
    ctx.fillStyle = COLORS.land;
    for (let b = 0; b < BUCKETS; b++) {
      ctx.globalAlpha = 0.4 + 0.6 * ((b + 0.5) / BUCKETS);
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        if (bucket[i] !== b) continue;
        const s = screen[i * 3 + 2];
        ctx.rect(screen[i * 3], screen[i * 3 + 1], s, s);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawOrigins() {
    const horizon = 1 / d;
    const r = (0.018 * f) / d;
    ctx.globalAlpha = 1;
    for (const o of origins) {
      const z = project(o.v[0] * 1.004, o.v[1] * 1.004, o.v[2] * 1.004);
      if (z <= horizon) continue;
      ctx.fillStyle = o.color;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    canvas,
    ctx,
    rot,
    get W() {
      return W;
    },
    get H() {
      return H;
    },
    get f() {
      return f;
    },
    get d() {
      return d;
    },
    get px() {
      return px;
    },
    get py() {
      return py;
    },
    resize(w, h, ratio) {
      dpr = Math.min(2, ratio || 1);
      W = w;
      H = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      d = camDist(w, h);
      f = H / 2 / T15;
    },
    readTheme,
    beginFrame,
    project,
    visible,
    drawGlobe,
    drawOrigins,
    drawPoster() {
      if (!W || !H) return;
      beginFrame();
      drawGlobe();
      drawOrigins();
    },
    dispose() {
      W = 0;
      H = 0;
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
