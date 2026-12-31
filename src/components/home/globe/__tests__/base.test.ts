/**
 * Base do globo do hero (ADR-058): como os pontos dos continentes são
 * desenhados. Um círculo (`arc`) por ponto custa mais que o dobro no script;
 * o traço curtíssimo de ponta redonda dá o mesmo ponto pelo preço do quadrado.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubCanvas2d } from '@/test/canvas';
import { createGlobeBase } from '../base';
import { COLORS, FLOWS, LAND_RAMP } from '../geo';

let stub: ReturnType<typeof stubCanvas2d>;
/** Cada `stroke`: cor, ponta e espessura no momento da chamada. */
let strokes: { color: unknown; cap: string; width: number }[];

beforeEach(() => {
  stub = stubCanvas2d();
  strokes = [];
  const { ctx } = stub;
  ctx.stroke.mockImplementation(() => {
    strokes.push({
      color: ctx.strokeStyle,
      cap: ctx.lineCap,
      width: ctx.lineWidth,
    });
  });
});
afterEach(() => stub.restore());

function poster() {
  const base = createGlobeBase(document.createElement('canvas'))!;
  base.resize(560, 380, 1);
  base.drawPoster();
  return base;
}

describe('base do globo — pontos dos continentes', () => {
  it('nenhum ponto usa `arc`: no pôster, só as seis cidades de origem', () => {
    poster();
    expect(stub.ctx.arc).toHaveBeenCalledTimes(FLOWS.length);
  });

  it('os pontos são traços curtíssimos de ponta redonda', () => {
    poster();
    expect(strokes.length).toBeGreaterThan(LAND_RAMP.length);
    expect(new Set(strokes.map((s) => s.cap))).toEqual(new Set(['round']));

    const { moveTo, lineTo } = stub.ctx;
    expect(lineTo.mock.calls.length).toBeGreaterThan(1000);
    expect(moveTo).toHaveBeenCalledTimes(lineTo.mock.calls.length);
    lineTo.mock.calls.forEach(([x, y], i) => {
      const [x0, y0] = moveTo.mock.calls[i];
      // comprimento zero sumiria: o canvas descarta esse segmento
      expect(x - x0).toBeGreaterThan(0);
      expect(x - x0).toBeLessThan(0.05);
      expect(y).toBe(y0);
    });
  });

  it('os de trás são os menores e vêm primeiro; os da frente têm três tamanhos', () => {
    poster();
    const [back, ...front] = strokes;
    expect(back.color).toBe(COLORS.landBack);
    const sizes = [...new Set(front.map((s) => s.width))];
    expect(sizes).toHaveLength(3);
    expect(back.width).toBeLessThan(Math.min(...sizes));
    expect(new Set(front.map((s) => s.color))).toEqual(
      new Set(LAND_RAMP.map((s) => s.color)),
    );
  });
});
