/**
 * Chunk de movimento do globo (Fatia 7, ADR-051): arcos que crescem,
 * pulsos, etiquetas e o laço de quadros, sobre o pôster do pacote de
 * entrada.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas2d, type FakeContext2d } from '@/test/canvas';
import { createGlobeBase, type GlobeBase } from '../base';
import { COLORS, START_ROTATION } from '../geo';
import { createGlobeMotion } from '../globeMotion';

/** Quadros sob controle do teste: `step` roda os agendados com o tempo dado. */
function stubRaf() {
  const queue = new Map<number, FrameRequestCallback>();
  let id = 0;
  const raf = vi.fn((cb: FrameRequestCallback) => {
    queue.set(++id, cb);
    return id;
  });
  const caf = vi.fn((h: number) => {
    queue.delete(h);
  });
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', caf);
  return {
    raf,
    pending: () => queue.size,
    step(now: number) {
      const cbs = [...queue.values()];
      queue.clear();
      cbs.forEach((cb) => cb(now));
    },
  };
}

const arcStrokes = (ctx: FakeContext2d) =>
  ctx.strokes.filter((c) => c !== COLORS.rim).length;

let ctx: FakeContext2d;
let restore: () => void;
let base: GlobeBase;
let labels: HTMLDivElement;

beforeEach(() => {
  ({ ctx, restore } = stubCanvas2d());
  base = createGlobeBase(document.createElement('canvas'))!;
  base.resize(560, 380, 1);
  labels = document.createElement('div');
  document.body.appendChild(labels);
});

afterEach(() => {
  restore();
  labels.remove();
  vi.unstubAllGlobals();
});

describe('createGlobeMotion', () => {
  it('cria uma etiqueta "Cidade · Fluxo" por fluxo, escondida dos leitores pelo pai', () => {
    createGlobeMotion(base, labels, { animate: true });
    expect([...labels.children].map((el) => el.textContent)).toEqual([
      'Seul · K-pop',
      'Lagos · Moda nigeriana',
      'Mumbai · Bollywood',
      'Tóquio · Romance japonês',
      'San Juan · Reggaeton',
      'Rio de Janeiro · Funk e memes',
    ]);
    expect(labels.children[0]).toHaveClass('hero-globe__label');
  });

  it('parado (movimento reduzido): um quadro completo, com os 16 arcos e sem laço', () => {
    const frames = stubRaf();
    const motion = createGlobeMotion(base, labels, { animate: false });
    ctx.reset();
    motion.redraw();

    expect(arcStrokes(ctx)).toBe(16);
    motion.start();
    expect(frames.raf).not.toHaveBeenCalled();
    expect(base.rot).toEqual(START_ROTATION);
  });

  it('parado: a etiqueta de trás some e a da frente aparece', () => {
    const motion = createGlobeMotion(base, labels, { animate: false });
    motion.redraw();
    const [seul, lagos] = labels.children as HTMLCollectionOf<HTMLElement>;
    expect(seul.style.opacity).toBe('0');
    expect(Number(lagos.style.opacity)).toBeGreaterThan(0);
    expect(lagos.style.transform).toMatch(/^translate\(/);
  });

  it('em movimento: start agenda um quadro só, stop cancela', () => {
    const frames = stubRaf();
    const motion = createGlobeMotion(base, labels, { animate: true });
    motion.start();
    motion.start();
    expect(frames.pending()).toBe(1);
    motion.stop();
    expect(frames.pending()).toBe(0);
  });

  it('em movimento: os arcos crescem com o tempo e o globo gira', () => {
    const frames = stubRaf();
    const motion = createGlobeMotion(base, labels, { animate: true });
    motion.start();
    ctx.reset();
    frames.step(1000);
    expect(arcStrokes(ctx)).toBe(0);

    // 250 quadros de 16 ms = 4 s (quadros rápidos: o giro não assenta)
    for (let i = 1; i <= 250; i++) {
      ctx.reset();
      frames.step(1000 + i * 16);
    }
    expect(arcStrokes(ctx)).toBe(16);
    expect(base.rot.y).toBeCloseTo(START_ROTATION.y + 4 * 0.12, 5);
    expect(base.rot.x).toBe(START_ROTATION.x);
    expect(frames.pending()).toBe(1);
  });

  it('parar e voltar não dá salto: o primeiro quadro depois da volta não avança', () => {
    const frames = stubRaf();
    const motion = createGlobeMotion(base, labels, { animate: true });
    motion.start();
    frames.step(1000);
    frames.step(1050);
    const y = base.rot.y;
    motion.stop();
    motion.start();
    frames.step(60_000);
    expect(base.rot.y).toBe(y);
  });

  it('redraw redesenha o quadro atual sem avançar o tempo', () => {
    const frames = stubRaf();
    const motion = createGlobeMotion(base, labels, { animate: true });
    const y = base.rot.y;
    ctx.reset();
    motion.redraw();
    expect(ctx.clearRect).toHaveBeenCalled();
    expect(base.rot.y).toBe(y);
    expect(frames.raf).not.toHaveBeenCalled();
  });

  it('aparelho lento: com quadros de 33 ms, assenta num quadro completo e parado e avisa', () => {
    const frames = stubRaf();
    const onSettle = vi.fn();
    const motion = createGlobeMotion(base, labels, {
      animate: true,
      onSettle,
    });
    motion.start();
    frames.step(1000);
    for (let i = 1; i <= 59; i++) frames.step(1000 + i * 33);
    expect(onSettle).not.toHaveBeenCalled();
    expect(frames.pending()).toBe(1);

    ctx.reset();
    frames.step(1000 + 60 * 33);
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(frames.pending()).toBe(0);
    // o último desenho é o quadro completo, sem pulsos
    expect(arcStrokes(ctx)).toBe(16);
    const settled = ctx.arc.mock.calls.slice();

    const other = document.createElement('div');
    const still = createGlobeMotion(base, other, { animate: false });
    ctx.reset();
    still.redraw();
    expect(settled).toEqual(ctx.arc.mock.calls);

    motion.start();
    expect(frames.pending()).toBe(0);
    expect(onSettle).toHaveBeenCalledTimes(1);
  });

  it('aparelho lento com o tempo em degraus do vsync (17, 17 e 33 ms): a mediana daria 17, mas assenta', () => {
    const frames = stubRaf();
    const onSettle = vi.fn();
    const motion = createGlobeMotion(base, labels, {
      animate: true,
      onSettle,
    });
    motion.start();
    let now = 1000;
    frames.step(now);
    // um quadro perdido em três, como no celular sem GPU medido (ADR-051)
    for (let i = 0; i < 60; i++) {
      now += i % 3 === 2 ? 33.3 : 16.7;
      frames.step(now);
    }
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(frames.pending()).toBe(0);
  });

  it('aparelho rápido com soluços (seis quadros de 200 ms em 60): segue girando', () => {
    const frames = stubRaf();
    const onSettle = vi.fn();
    const motion = createGlobeMotion(base, labels, {
      animate: true,
      onSettle,
    });
    motion.start();
    let now = 1000;
    frames.step(now);
    for (let i = 0; i < 60; i++) {
      now += i % 10 === 5 ? 200 : 16;
      frames.step(now);
    }
    expect(onSettle).not.toHaveBeenCalled();
    expect(frames.pending()).toBe(1);
  });

  it('aparelho rápido: com quadros de 16 ms, segue girando depois da sondagem', () => {
    const frames = stubRaf();
    const onSettle = vi.fn();
    const motion = createGlobeMotion(base, labels, {
      animate: true,
      onSettle,
    });
    motion.start();
    frames.step(1000);
    for (let i = 1; i <= 200; i++) frames.step(1000 + i * 16);
    expect(onSettle).not.toHaveBeenCalled();
    expect(frames.pending()).toBe(1);
  });

  it('dispose cancela o quadro, tira as etiquetas e impede um novo start', () => {
    const frames = stubRaf();
    const motion = createGlobeMotion(base, labels, { animate: true });
    motion.start();
    motion.dispose();
    expect(frames.pending()).toBe(0);
    expect(labels.children).toHaveLength(0);
    motion.start();
    expect(frames.pending()).toBe(0);
  });
});
