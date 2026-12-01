/**
 * Geometria do globo do hero (Fatia 7, ADR-051): terra, câmera e o pôster
 * desenhado no canvas do pacote de entrada.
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
    expect(camDist(560, 380)).toBeCloseTo(1 / (T15 * 0.82));
    expect(camDist(200, 400)).toBeCloseTo(1 / (T15 * 0.5 * 0.86));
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

  it('o pôster é o disco, a borda, a terra da frente e as cidades de origem', () => {
    const { ctx, restore: r } = stubCanvas2d();
    restore = r;
    const base = createGlobeBase(document.createElement('canvas'))!;
    base.resize(560, 380, 1);
    base.drawPoster();

    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 560, 380);
    const d = camDist(560, 380);
    const f = 190 / T15;
    const R = Math.tan(Math.asin(1 / d)) * f;
    expect(ctx.arc).toHaveBeenCalledWith(280, 190, R, 0, Math.PI * 2);

    // profundidade de um ponto na rotação inicial (y, depois x)
    const { x: rx, y: ry } = START_ROTATION;
    const depth = (x: number, y: number, z: number) => {
      const z1 = -x * Math.sin(ry) + z * Math.cos(ry);
      return y * Math.sin(rx) + z1 * Math.cos(rx);
    };
    // só a calota virada para a câmera, além do horizonte 1/d
    const land = landPoints();
    let front = 0;
    for (let i = 0; i < land.length; i += 3) {
      if (depth(land[i], land[i + 1], land[i + 2]) > 1 / d) front++;
    }
    expect(front).toBeGreaterThan(500);
    expect(front).toBeLessThan(4343);
    expect(ctx.rect).toHaveBeenCalledTimes(front);

    // as origens viradas para a câmera, com a cor do fluxo
    const marker = (0.018 * f) / d;
    const markers = ctx.arc.mock.calls.filter(
      (c) => Math.abs(c[2] - marker) < 1e-9,
    );
    const facing = FLOWS.filter(
      (fl) => 1.004 * depth(...v3(...CITY[fl.from])) > 1 / d,
    );
    expect(facing.map((fl) => fl.from)).toEqual([
      'Lagos',
      'San Juan',
      'Rio de Janeiro',
    ]);
    expect(markers).toHaveLength(facing.length);
    // nenhum arco no pôster
    expect(ctx.lineTo).not.toHaveBeenCalled();
  });

  it('dispose zera o buffer do canvas', () => {
    restore = stubCanvas2d().restore;
    const canvas = document.createElement('canvas');
    const base = createGlobeBase(canvas)!;
    base.resize(560, 380, 2);
    base.dispose();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });
});
