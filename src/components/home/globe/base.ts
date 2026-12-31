/**
 * Base do globo do hero (ADR-051 e ADR-058): câmera, projeção e o pôster.
 *
 * Vai no pacote de entrada. Desenha num `canvas` 2D o globo parado: a esfera
 * iluminada de cima à esquerda, com halo; os continentes em pontos, os de
 * trás bem fracos; e as seis cidades de origem. O chunk de movimento
 * (`globeMotion.ts`) reaproveita a mesma base para os arcos e o giro.
 *
 * Os degradês da esfera não mudam com o giro. Ficam prontos em duas camadas
 * fora da tela, refeitas só no tamanho ou no tema novo; cada quadro as copia,
 * uma por baixo dos pontos e outra por cima.
 *
 * Cada ponto é um traço curtíssimo de ponta redonda, não um círculo (`arc`):
 * o desenho é o mesmo e o script custa menos da metade. Sem `Path2D` (o jsdom
 * não tem), os pontos de mesma luz e tamanho vão num `beginPath` só.
 */
import { tokenColor } from '@/theme/tokenColor';
import {
  COLORS,
  CITY,
  FLOWS,
  LAND_RAMP,
  LIGHTING,
  SPHERE,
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
  /** Relê as cores da esfera, que mudam com o tema. */
  readTheme(): void;
  /**
   * Aponta a projeção para a rotação atual, `ahead` radianos adiante no giro
   * (para saber o que estará à vista daqui a pouco). Não desenha nada.
   */
  aim(ahead?: number): void;
  /** Prepara o quadro: rotação, escala e tela limpa. */
  beginFrame(): void;
  /** Projeta um ponto; devolve a profundidade dele (1 = de frente). */
  project(x: number, y: number, z: number): number;
  /** O último ponto projetado não está atrás da esfera. */
  visible(): boolean;
  /** Esfera, halo e continentes. */
  drawGlobe(): void;
  /**
   * As seis cidades de origem, as de trás bem fracas. A do fluxo `active`
   * ganha destaque conforme `on` vai de 0 (repouso, como no pôster) a 1.
   */
  drawOrigins(active?: number, on?: number): void;
  /** O quadro parado do pacote de entrada. */
  drawPoster(): void;
  /** Solta o buffer do canvas e das camadas (largura e altura zeradas). */
  dispose(): void;
}

/** Luz de cima, da esquerda e da frente (vetor unitário, espaço da câmera). */
const LIGHT: Vec3 = [-0.496, 0.546, 0.675];
/** Raio do halo, em raios do globo. */
const HALO = 1.22;
/** Marcas de `bucket` fora das faixas de luz: lado de trás e escondido. */
const BACK = 254;
const HIDDEN = 255;
/**
 * Tamanhos dos pontos da frente, da borda ao centro: a espessura do traço vale
 * para o caminho inteiro, então o raio anda em degraus.
 */
const SIZES = 3;
/** Raio de um ponto da frente, em pixels CSS, na profundidade `z`. */
const dotRadius = (z: number) => 0.55 + 0.55 * z;
/** Raio dos pontos de trás, em pixels CSS. */
const BACK_RADIUS = 0.6;
/** Comprimento do traço de um ponto: com zero, o canvas o descarta. */
const DOT_LENGTH = 0.01;

export function createGlobeBase(canvas: HTMLCanvasElement): GlobeBase | null {
  const under = document.createElement('canvas');
  const over = document.createElement('canvas');
  const mainCtx = canvas.getContext('2d');
  const underCtx = mainCtx && under.getContext('2d');
  const overCtx = underCtx && over.getContext('2d');
  if (!mainCtx || !underCtx || !overCtx) return null;
  const ctx = mainCtx;
  const u = underCtx;
  const o = overCtx;

  const land = landPoints();
  const n = land.length / 3;
  // por ponto: x e y na tela; e o grupo, de luz e tamanho (ou BACK e HIDDEN)
  const screen = new Float32Array(n * 2);
  const bucket = new Uint8Array(n);
  const origins: Array<{ v: Vec3; color: string }> = FLOWS.map((fl) => ({
    v: v3(...CITY[fl.from]),
    color: COLORS[fl.cat],
  }));

  const rot: Rotation = { ...START_ROTATION };
  let sphere: { lit: string; mid: string; shade: string } = SPHERE;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let d = 4;
  let f = 1;
  // canto das camadas no canvas, em pixels do aparelho
  let ox = 0;
  let oy = 0;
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

  /** Refaz as duas camadas da esfera, do tamanho do halo. */
  function buildLayers() {
    if (!W || !H) return;
    const X = W / 2;
    const Y = H / 2;
    const R = Math.tan(Math.asin(1 / d)) * f;
    const half = Math.ceil(R * HALO * dpr) + 1;
    ox = Math.round(X * dpr) - half;
    oy = Math.round(Y * dpr) - half;
    for (const [layer, c] of [
      [under, u],
      [over, o],
    ] as const) {
      layer.width = half * 2;
      layer.height = half * 2;
      c.setTransform(dpr, 0, 0, dpr, -ox, -oy);
    }
    const disc = (
      c: CanvasRenderingContext2D,
      r: number,
      fill: CanvasGradient,
    ) => {
      c.fillStyle = fill;
      c.beginPath();
      c.arc(X, Y, r, 0, Math.PI * 2);
      c.fill();
    };

    const halo = u.createRadialGradient(X, Y, R * 0.94, X, Y, R * HALO);
    halo.addColorStop(0, LIGHTING.halo[0]);
    halo.addColorStop(0.35, LIGHTING.halo[1]);
    halo.addColorStop(1, LIGHTING.halo[2]);
    disc(u, R * HALO, halo);
    // corpo: o miolo claro fica do lado da luz
    const body = u.createRadialGradient(
      X - R * 0.4,
      Y - R * 0.45,
      R * 0.05,
      X,
      Y,
      R * 1.02,
    );
    body.addColorStop(0, sphere.lit);
    body.addColorStop(0.5, sphere.mid);
    body.addColorStop(1, sphere.shade);
    disc(u, R, body);

    // por cima dos pontos: a borda escurece, um brilho suave e o contorno
    const limb = o.createRadialGradient(
      X - R * 0.25,
      Y - R * 0.3,
      R * 0.6,
      X,
      Y,
      R * 1.05,
    );
    limb.addColorStop(0, LIGHTING.limb[0]);
    limb.addColorStop(1, LIGHTING.limb[1]);
    disc(o, R, limb);
    const gx = X - R * 0.42;
    const gy = Y - R * 0.48;
    const gloss = o.createRadialGradient(gx, gy, 0, gx, gy, R * 0.6);
    gloss.addColorStop(0, LIGHTING.gloss[0]);
    gloss.addColorStop(1, LIGHTING.gloss[1]);
    disc(o, R, gloss);
    const rim = o.createLinearGradient(X - R, Y - R, X + R, Y + R);
    rim.addColorStop(0, LIGHTING.rim[0]);
    rim.addColorStop(1, LIGHTING.rim[1]);
    o.strokeStyle = rim;
    o.lineWidth = 1.2;
    o.beginPath();
    o.arc(X, Y, R, 0, Math.PI * 2);
    o.stroke();
  }

  /** Copia uma camada pronta, pixel a pixel. */
  function stamp(layer: HTMLCanvasElement) {
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, ox, oy);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // lidas na criação e na troca de tema: a cada quadro custariam caro
  function readTheme() {
    sphere = {
      lit: tokenColor('--clr-globe-sphere-lit', SPHERE.lit),
      mid: tokenColor('--clr-globe-sphere', SPHERE.mid),
      shade: tokenColor('--clr-globe-sphere-shade', SPHERE.shade),
    };
    buildLayers();
  }
  readTheme();

  function aim(ahead = 0) {
    cy = Math.cos(rot.y + ahead);
    sy = Math.sin(rot.y + ahead);
    cx = Math.cos(rot.x);
    sx = Math.sin(rot.x);
  }

  function beginFrame() {
    aim();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
  }

  /** Pinta de uma vez todos os pontos de um grupo, com raio `r`. */
  function dots(which: number, color: string, alpha: number, r: number) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = r * 2;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      if (bucket[i] !== which) continue;
      const x = screen[i * 2];
      const y = screen[i * 2 + 1];
      ctx.moveTo(x, y);
      ctx.lineTo(x + DOT_LENGTH, y);
    }
    ctx.stroke();
  }

  function drawGlobe() {
    stamp(under);
    const horizon = 1 / d;
    const steps = LAND_RAMP.length;
    for (let i = 0; i < n; i++) {
      const z = project(land[i * 3], land[i * 3 + 1], land[i * 3 + 2]);
      screen[i * 2] = px;
      screen[i * 2 + 1] = py;
      if (z <= horizon) {
        // a faixa rente à borda fica vazia: lá os de trás se amontoam
        bucket[i] = z < -0.15 ? BACK : HIDDEN;
        continue;
      }
      const lit = Math.max(0, rx * LIGHT[0] + ry * LIGHT[1] + rz * LIGHT[2]);
      const v = 0.3 * z + 0.7 * lit;
      const step = Math.min(steps - 1, Math.floor(v * steps));
      const near = (z - horizon) / (1 - horizon);
      const size = Math.min(SIZES - 1, Math.floor(near * SIZES));
      bucket[i] = step * SIZES + size;
    }
    ctx.lineCap = 'round';
    dots(BACK, COLORS.landBack, 0.12, BACK_RADIUS);
    LAND_RAMP.forEach(({ color, alpha }, step) => {
      for (let size = 0; size < SIZES; size++) {
        const z = horizon + ((1 - horizon) * (size + 0.5)) / SIZES;
        dots(step * SIZES + size, color, alpha, dotRadius(z));
      }
    });
    stamp(over);
  }

  function drawOrigins(active = -1, on = 0) {
    origins.forEach((city, i) => {
      const [x, y, z] = city.v;
      const depth = project(x * 1.004, y * 1.004, z * 1.004);
      // 0 atrás do globo, 1 bem à vista, sem degrau na borda
      const near = Math.min(1, Math.max(0, (depth - 0.1) / 0.3));
      const lift = i === active ? on * near : 0;
      ctx.globalAlpha = 0.18 + 0.57 * near + 0.25 * lift;
      ctx.fillStyle = city.color;
      ctx.beginPath();
      ctx.arc(px, py, ((0.014 + 0.006 * lift) * f) / d, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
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
      buildLayers();
    },
    readTheme,
    aim,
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
      for (const c of [canvas, under, over]) {
        c.width = 0;
        c.height = 0;
      }
    },
  };
}
