/**
 * Canvas 2D falso para os testes do globo do hero (Fatia 7, ADR-051).
 *
 * O jsdom não desenha: sem o pacote `canvas`, `getContext` devolve `null`
 * e reclama no console. Este dublê devolve um contexto que só anota as
 * chamadas, e o teste confere o que foi desenhado (disco, pontos, arcos).
 */
import { vi } from 'vitest';

export interface FakeContext2d {
  setTransform: ReturnType<typeof vi.fn>;
  clearRect: ReturnType<typeof vi.fn>;
  beginPath: ReturnType<typeof vi.fn>;
  arc: ReturnType<typeof vi.fn>;
  rect: ReturnType<typeof vi.fn>;
  moveTo: ReturnType<typeof vi.fn>;
  lineTo: ReturnType<typeof vi.fn>;
  fill: ReturnType<typeof vi.fn>;
  stroke: ReturnType<typeof vi.fn>;
  fillStyle: string;
  strokeStyle: string;
  globalAlpha: number;
  lineWidth: number;
  lineCap: string;
  /** Cores usadas em cada `stroke`, na ordem. */
  strokes: string[];
  /** Zera as anotações (as funções continuam as mesmas). */
  reset(): void;
}

export function fakeContext2d(): FakeContext2d {
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    strokes: [] as string[],
  } as FakeContext2d;
  ctx.setTransform = vi.fn();
  ctx.clearRect = vi.fn();
  ctx.beginPath = vi.fn();
  ctx.arc = vi.fn();
  ctx.rect = vi.fn();
  ctx.moveTo = vi.fn();
  ctx.lineTo = vi.fn();
  ctx.fill = vi.fn();
  ctx.stroke = vi.fn(() => {
    ctx.strokes.push(ctx.strokeStyle);
  });
  ctx.reset = () => {
    for (const fn of [
      ctx.setTransform,
      ctx.clearRect,
      ctx.beginPath,
      ctx.arc,
      ctx.rect,
      ctx.moveTo,
      ctx.lineTo,
      ctx.fill,
      ctx.stroke,
    ])
      fn.mockClear();
    ctx.strokes.length = 0;
  };
  return ctx;
}

/**
 * Troca o `getContext` de todo `canvas` pelo dublê (`null` simula um
 * navegador sem canvas 2D). Devolve o contexto e a função que desfaz.
 */
export function stubCanvas2d(available = true) {
  const ctx = fakeContext2d();
  const spy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(((type: string) =>
      available && type === '2d'
        ? ctx
        : null) as unknown as HTMLCanvasElement['getContext']);
  return { ctx, restore: () => spy.mockRestore() };
}
