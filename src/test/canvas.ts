/**
 * Canvas 2D falso para os testes do globo do hero (ADR-051 e ADR-058).
 *
 * O jsdom não desenha: sem o pacote `canvas`, `getContext` devolve `null`
 * e reclama no console. Este dublê devolve um contexto que só anota as
 * chamadas, e o teste confere o que foi desenhado (esfera, pontos, arcos).
 */
import { vi } from 'vitest';

const METHODS = [
  'setTransform',
  'clearRect',
  'beginPath',
  'arc',
  'rect',
  'moveTo',
  'lineTo',
  'fill',
  'stroke',
  'drawImage',
  'createRadialGradient',
  'createLinearGradient',
] as const;

type Methods = Record<(typeof METHODS)[number], ReturnType<typeof vi.fn>>;

export interface FakeContext2d extends Methods {
  fillStyle: unknown;
  strokeStyle: unknown;
  globalAlpha: number;
  lineWidth: number;
  lineCap: string;
  /** Cores usadas em cada `stroke`, na ordem. */
  strokes: unknown[];
  /** Cores postas nos degradês, na ordem. */
  stops: string[];
  /** Zera as anotações (as funções continuam as mesmas). */
  reset(): void;
}

export function fakeContext2d(): FakeContext2d {
  const strokes: unknown[] = [];
  const stops: string[] = [];
  const gradient = () => ({
    addColorStop: (_at: number, color: string) => void stops.push(color),
  });
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    strokes,
    stops,
  } as FakeContext2d;
  for (const name of METHODS) ctx[name] = vi.fn();
  ctx.stroke.mockImplementation(() => void strokes.push(ctx.strokeStyle));
  ctx.createRadialGradient.mockImplementation(gradient);
  ctx.createLinearGradient.mockImplementation(gradient);
  // como no navegador: copiar um canvas zerado é erro
  ctx.drawImage.mockImplementation((img: HTMLCanvasElement) => {
    if (!img.width || !img.height) throw new Error('InvalidStateError');
  });
  ctx.reset = () => {
    for (const name of METHODS) ctx[name].mockClear();
    strokes.length = 0;
    stops.length = 0;
  };
  return ctx;
}

/**
 * Troca o `getContext` de todo `canvas` pelo dublê (`null` simula um
 * navegador sem canvas 2D). O primeiro canvas a pedir contexto é o da
 * página e fica com `ctx`; os seguintes são as camadas fora da tela, cada
 * uma com o seu, em `layers`.
 */
export function stubCanvas2d(available = true) {
  const ctx = fakeContext2d();
  const layers: { canvas: HTMLCanvasElement; ctx: FakeContext2d }[] = [];
  let main: HTMLCanvasElement | null = null;
  const contextOf = (canvas: HTMLCanvasElement) => {
    main ??= canvas;
    if (canvas === main) return ctx;
    let layer = layers.find((l) => l.canvas === canvas);
    if (!layer) layers.push((layer = { canvas, ctx: fakeContext2d() }));
    return layer.ctx;
  };
  const spy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(function (this: HTMLCanvasElement, type: string) {
      return available && type === '2d' ? contextOf(this) : null;
    } as unknown as HTMLCanvasElement['getContext']);
  return { ctx, layers, restore: () => spy.mockRestore() };
}
