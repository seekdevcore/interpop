/**
 * Geometria do globo do hero (ADR-051 e ADR-058): terra, câmera e o pôster
 * desenhado no canvas do pacote de entrada, com a esfera iluminada.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { stubCanvas2d } from '@/test/canvas';
import { createGlobeBase } from '../base';
import {
  CITY,
  COLORS,
  DEG,
  FLOWS,
  START_ROTATION,
  T15,
  camDist,
  landPoints,
  v3,
} from '../geo';

describe('dados do globo', () => {
  it('a terra tem 4 343 pontos, todos na esfera de raio 1', () => {
    const land = landPoints();
    expect(land.length / 3).toBe(4343);
    for (let i = 0; i < land.length; i += 3) {
      const r = Math.hypot(land[i], land[i + 1], land[i + 2]);
      expect(Math.abs(r - 1)).toBeLessThan(1e-5);
    }
    expect(landPoints()).toBe(land);
  });

  it('São Paulo cai em terra (algum ponto de terra a menos de 2°)', () => {
    const sp = v3(...CITY['São Paulo']);
    const land = landPoints();
    let best = -1;
    for (let i = 0; i < land.length; i += 3) {
      best = Math.max(
        best,
        land[i] * sp[0] + land[i + 1] * sp[1] + land[i + 2] * sp[2],
      );
    }
    expect(Math.acos(best)).toBeLessThan(2 * DEG);
  });

  it('latitude e longitude viram vetor: (0, 0) olha para a câmera', () => {
    const [x, y, z] = v3(0, 0);
    expect([x, y, z].map((n) => +n.toFixed(6))).toEqual([0, 0, 1]);
    expect(v3(90, 0)[1]).toBeCloseTo(1);
  });

  it('a câmera cabe na altura no painel largo e na largura no estreito', () => {
    expect(camDist(560, 380)).toBeCloseTo(1 / (T15 * 0.76));
    expect(camDist(200, 400)).toBeCloseTo(1 / (T15 * 0.5 * 0.82));
  });

  it('seis fluxos, cada um com cidades conhecidas e cor própria', () => {
    expect(FLOWS).toHaveLength(6);
    for (const f of FLOWS) {
      expect(CITY[f.from]).toBeDefined();
      f.to.forEach((c) => expect(CITY[c]).toBeDefined());
      expect(COLORS[f.cat]).toMatch(/^#/);
    }
  });
});

describe('createGlobeBase (pôster)', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('sem canvas 2D, devolve null (fica o fundo do painel)', () => {
    restore = stubCanvas2d(false).restore;
    expect(createGlobeBase(document.createElement('canvas'))).toBeNull();
  });

  it('limita a densidade de pixels a 2', () => {
    const stub = stubCanvas2d();
    restore = stub.restore;
    const canvas = document.createElement('canvas');
    const base = createGlobeBase(canvas)!;
    base.resize(560, 380, 3);
    expect([canvas.width, canvas.height]).toEqual([1120, 760]);
    base.resize(560, 380, 1);
    expect([canvas.width, canvas.height]).toEqual([560, 380]);
  });

  it('projeta o centro da esfera virado para a câmera no meio do palco', () => {
    restore = stubCanvas2d().restore;
    const base = createGlobeBase(document.createElement('canvas'))!;
    base.resize(560, 380, 1);
    base.rot.x = 0;
    base.rot.y = 0;
    base.beginFrame();
    expect(base.project(0, 0, 1)).toBeCloseTo(1);
    expect(base.px).toBeCloseTo(280);
    expect(base.py).toBeCloseTo(190);
    expect(base.project(0, 0, -1)).toBeCloseTo(-1);
    // girando 90° no eixo vertical, quem estava à esquerda vem para a frente
    base.rot.y = 90 * DEG;
    base.beginFrame();
    expect(base.project(-1, 0, 0)).toBeCloseTo(1);
  });

  /** Profundidade de um ponto na rotação inicial (y, depois x). */
  const depth = (x: number, y: number, z: number) => {
    const { x: rx, y: ry } = START_ROTATION;
    const z1 = -x * Math.sin(ry) + z * Math.cos(ry);
    return y * Math.sin(rx) + z1 * Math.cos(rx);
  };

  it('o pôster tem a terra da frente em pontos redondos e a de trás bem fraca', () => {
    const { ctx, restore: r } = stubCanvas2d();
    restore = r;
    const base = createGlobeBase(document.createElement('canvas'))!;
    base.resize(560, 380, 1);
    // cada `stroke` pinta um grupo de pontos, um `lineTo` por ponto
    const groups: { alpha: number; width: number; dots: number }[] = [];
    let before = 0;
    ctx.stroke.mockImplementation(() => {
      const total = ctx.lineTo.mock.calls.length;
      const dots = total - before;
      groups.push({ alpha: ctx.globalAlpha, width: ctx.lineWidth, dots });
      before = total;
    });
    base.drawPoster();

    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 560, 380);
    const d = camDist(560, 380);
    const land = landPoints();
    let front = 0;
    let back = 0;
    for (let i = 0; i < land.length; i += 3) {
      const z = depth(land[i], land[i + 1], land[i + 2]);
      if (z > 1 / d) front++;
      else if (z < -0.15) back++;
    }
    expect(front).toBeGreaterThan(500);
    expect(back).toBeGreaterThan(500);
    // primeiro os de trás, com 1,2 px; os da frente crescem com a proximidade.
    // A soma fecha com os pontos: não sobra traço, logo nenhum arco no pôster
    const [behind, ...ahead] = groups;
    expect(behind.dots).toBe(back);
    expect(behind.width).toBe(1.2);
    expect(behind.alpha).toBeLessThanOrEqual(0.15);
    expect(ahead.reduce((sum, g) => sum + g.dots, 0)).toBe(front);
    for (const g of ahead) {
      expect(g.width).toBeGreaterThan(1.2);
      expect(g.width).toBeLessThanOrEqual(2.2);
    }
    expect(ctx.rect).not.toHaveBeenCalled();
  });

  it('o pôster marca as seis cidades de origem, as de trás mais apagadas', () => {
    const { ctx, restore: r } = stubCanvas2d();
    restore = r;
    const base = createGlobeBase(document.createElement('canvas'))!;
    base.resize(560, 380, 1);
    const dots: { color: unknown; alpha: number }[] = [];
    ctx.fill.mockImplementation(
      () => void dots.push({ color: ctx.fillStyle, alpha: ctx.globalAlpha }),
    );
    base.drawPoster();

    const marks = dots.slice(-FLOWS.length);
    expect(marks.map((m) => m.color)).toEqual(FLOWS.map((f) => COLORS[f.cat]));
    const d = camDist(560, 380);
    const facing = FLOWS.map(
      (f) => 1.004 * depth(...v3(...CITY[f.from])) > 1 / d,
    );
    expect(FLOWS.filter((_, i) => facing[i]).map((f) => f.from)).toEqual([
      'Lagos',
      'San Juan',
      'Rio de Janeiro',
    ]);
    const front = marks.filter((_, i) => facing[i]).map((m) => m.alpha);
    const behind = marks.filter((_, i) => !facing[i]).map((m) => m.alpha);
    expect(Math.max(...behind)).toBeLessThan(Math.min(...front));
    expect(Math.min(...behind)).toBeGreaterThan(0);
  });

  it('a esfera iluminada fica pronta em duas camadas, copiadas a cada quadro', () => {
    const { ctx, layers, restore: r } = stubCanvas2d();
    restore = r;
    const base = createGlobeBase(document.createElement('canvas'))!;
    base.resize(560, 380, 2);
    expect(layers).toHaveLength(2);
    const [under, over] = layers;
    // halo e corpo embaixo; sombra da borda, brilho e contorno por cima
    expect(under.ctx.createRadialGradient).toHaveBeenCalledTimes(2);
    expect(over.ctx.createRadialGradient).toHaveBeenCalledTimes(2);
    expect(over.ctx.createLinearGradient).toHaveBeenCalledTimes(1);
    // a luz vem de cima à esquerda: o miolo do corpo está para lá do centro
    const [x0, y0, , x1, y1] = under.ctx.createRadialGradient.mock.calls[1];
    expect(x0).toBeLessThan(x1);
    expect(y0).toBeLessThan(y1);

    base.drawPoster();
    base.drawPoster();
    expect(ctx.drawImage.mock.calls.map((c) => c[0])).toEqual([
      under.canvas,
      over.canvas,
      under.canvas,
      over.canvas,
    ]);
    // o degradê é caro: só no tamanho novo, nunca por quadro
    expect(under.ctx.createRadialGradient).toHaveBeenCalledTimes(2);
    expect(ctx.createRadialGradient).not.toHaveBeenCalled();
  });

  it('as camadas só cobrem a esfera e o halo, não o painel inteiro', () => {
    const { layers, restore: r } = stubCanvas2d();
    restore = r;
    const base = createGlobeBase(document.createElement('canvas'))!;
    base.resize(1200, 380, 2);
    for (const { canvas } of layers) {
      expect(canvas.width).toBeGreaterThan(0);
      expect(canvas.width).toBeLessThanOrEqual(380 * 2);
    }
  });

  it('dispose zera o buffer do canvas e das camadas', () => {
    const { layers, restore: r } = stubCanvas2d();
    restore = r;
    const canvas = document.createElement('canvas');
    const base = createGlobeBase(canvas)!;
    base.resize(560, 380, 2);
    base.dispose();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
    for (const l of layers)
      expect([l.canvas.width, l.canvas.height]).toEqual([0, 0]);
    // trocar o tema depois de sair não refaz nada
    base.readTheme();
    for (const l of layers) expect(l.canvas.width).toBe(0);
  });
});
