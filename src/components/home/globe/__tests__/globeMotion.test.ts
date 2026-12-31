/**
 * Chunk de movimento do globo (ADR-051 e ADR-058): um fluxo por vez, com os
 * arcos que crescem, ficam e somem, a etiqueta dele e o laço de quadros,
 * sobre o pôster do pacote de entrada.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas2d, type FakeContext2d } from '@/test/canvas';
import { createGlobeBase, type GlobeBase } from '../base';
import { COLORS, FLOWS, LAND_RAMP, START_ROTATION } from '../geo';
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

/** Os pontos dos continentes também são traços; as cores deles não contam. */
const LAND = new Set<unknown>([
  COLORS.landBack,
  ...LAND_RAMP.map((s) => s.color),
]);
/** Cores dos arcos traçados no quadro: só a do fluxo ativo. */
const strokeColors = (ctx: FakeContext2d) =>
  [...new Set(ctx.strokes)].filter((c) => !LAND.has(c));
/** Tudo o que o quadro desenhou, ponto a ponto, para comparar dois quadros. */
const drawing = (ctx: FakeContext2d) => [
  ctx.arc.mock.calls.slice(),
  ctx.lineTo.mock.calls.slice(),
];
/** Pontos de chegada: raio próprio, um por arco completo e à vista. */
const arrivals = (ctx: FakeContext2d, base: GlobeBase) =>
  ctx.arc.mock.calls.filter(
    (c) => Math.abs(c[2] - (0.01 * base.f) / base.d) < 1e-9,
  ).length;
const label = () => labels.children[0] as HTMLElement;
/** Lagos abre o ciclo: é o primeiro da ordem com a etiqueta à vista. */
const FIRST = 'Lagos · Moda nigeriana';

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
  it('uma etiqueta só, "Cidade · Fluxo", com a cor do fluxo ativo', () => {
    createGlobeMotion(base, labels, { animate: true }).redraw();
    expect(labels.children).toHaveLength(1);
    expect(label()).toHaveClass('hero-globe__label');
    expect(label()).toHaveTextContent(FIRST);
    expect(label().style.getPropertyValue('--c')).toBe(COLORS.moda);
  });

  it('parado (movimento reduzido): um fluxo completo com a etiqueta, sem laço', () => {
    const frames = stubRaf();
    const motion = createGlobeMotion(base, labels, { animate: false });
    ctx.reset();
    motion.redraw();

    expect(strokeColors(ctx)).toEqual([COLORS.moda]);
    expect(arrivals(ctx, base)).toBe(3);
    expect(label()).toHaveTextContent(FIRST);
    expect(label().style.opacity).toBe('1');
    expect(label().style.transform).toMatch(/^translate\(/);
    motion.start();
    expect(frames.raf).not.toHaveBeenCalled();
    expect(base.rot).toEqual(START_ROTATION);
  });

  it('parado: as seis cidades de origem continuam marcadas', () => {
    const fills: unknown[] = [];
    ctx.fill.mockImplementation(() => void fills.push(ctx.fillStyle));
    createGlobeMotion(base, labels, { animate: false }).redraw();
    for (const f of FLOWS) expect(fills).toContain(COLORS[f.cat]);
    const origins = vi.spyOn(base, 'drawOrigins');
    createGlobeMotion(base, labels, { animate: false }).redraw();
    // a ativa (Lagos) com o destaque inteiro
    expect(origins).toHaveBeenCalledWith(1, 1);
  });

  it('a etiqueta fica inteira dentro do painel', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(540);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(24);
    createGlobeMotion(base, labels, { animate: false }).redraw();
    const [x, y] = label()
      .style.transform.match(/-?[\d.]+(?=px)/g)!
      .map(Number);
    expect(x).toBeGreaterThanOrEqual(8);
    expect(x + 540).toBeLessThanOrEqual(552);
    expect(y).toBeGreaterThanOrEqual(8);
    vi.restoreAllMocks();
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
    // depois do globo, só os arcos usam `lineTo`
    const { drawGlobe } = base;
    vi.spyOn(base, 'drawGlobe').mockImplementation(() => {
      drawGlobe();
      ctx.lineTo.mockClear();
    });
    const motion = createGlobeMotion(base, labels, { animate: true });
    motion.start();
    ctx.reset();
    frames.step(1000);
    // o primeiro quadro é o pôster: nenhum arco, etiqueta apagada
    expect(ctx.lineTo).not.toHaveBeenCalled();
    expect(label().style.opacity).toBe('0');

    const drawn: number[] = [];
    for (let i = 1; i <= 125; i++) {
      ctx.reset();
      frames.step(1000 + i * 16);
      drawn.push(ctx.lineTo.mock.calls.length);
    }
    expect(drawn[20]).toBeGreaterThan(0);
    expect(drawn[60]).toBeGreaterThan(drawn[20]);
    // 2 s: os três arcos chegaram, e a etiqueta está inteira
    expect(arrivals(ctx, base)).toBe(3);
    expect(label().style.opacity).toBe('1');
    expect(strokeColors(ctx)).toEqual([COLORS.moda]);
    expect(base.rot.y).toBeCloseTo(START_ROTATION.y + 2 * 0.12, 5);
    expect(base.rot.x).toBe(START_ROTATION.x);
    expect(frames.pending()).toBe(1);
  });

  it('o fluxo some e dá lugar a outro, que troca de nome com a etiqueta apagada', () => {
    const frames = stubRaf();
    vi.spyOn(base, 'drawGlobe').mockImplementation(() => {});
    const motion = createGlobeMotion(base, labels, { animate: true });
    motion.start();
    frames.step(1000);
    const names: string[] = [];
    let name = label().textContent;
    let opacity = 0;
    // uma volta inteira do globo (52 s), com quadros de 16 ms
    for (let i = 1; i <= 3300; i++) {
      ctx.reset();
      frames.step(1000 + i * 16);
      expect(strokeColors(ctx).length).toBeLessThanOrEqual(1);
      if (label().textContent !== name) {
        expect(opacity).toBeLessThan(0.05);
        names.push(name!);
        name = label().textContent;
        ctx.strokes.length = 0;
      }
      opacity = Number(label().style.opacity);
    }
    expect(names[0]).toBe(FIRST);
    // na volta, os seis fluxos aparecem
    expect(new Set(names).size).toBe(6);
  });

  it('a abertura mostra os seis fluxos em 35 s, sem o mesmo duas vezes seguidas', () => {
    const frames = stubRaf();
    // aqui só interessam os nomes: sem os continentes, roda em um décimo
    vi.spyOn(base, 'drawGlobe').mockImplementation(() => {});
    const motion = createGlobeMotion(base, labels, { animate: true });
    motion.start();
    let now = 1000;
    let dark = false;
    const names: string[] = [];
    while (now < 36_000) {
      ctx.reset();
      frames.step(now);
      // a etiqueta apagada separa um fluxo do outro, mesmo que se repita
      const lit = label().style.opacity !== '0';
      if (lit && (dark || !names.length)) names.push(label().textContent!);
      dark = !lit;
      // a sondagem do começo quer quadros curtos; depois, o passo máximo
      now += now < 2200 ? 16 : 50;
    }
    expect(new Set(names).size).toBe(FLOWS.length);
    names.slice(1).forEach((name, i) => expect(name).not.toBe(names[i]));
  });

  it('pausar no meio e voltar continua o mesmo fluxo de onde parou', () => {
    const frames = stubRaf();
    const motion = createGlobeMotion(base, labels, { animate: true });
    motion.start();
    for (let i = 0; i <= 60; i++) frames.step(1000 + i * 16);
    ctx.reset();
    motion.redraw();
    const before = drawing(ctx);
    motion.stop();
    motion.start();
    ctx.reset();
    frames.step(90_000);
    expect(drawing(ctx)).toEqual(before);
    expect(label()).toHaveTextContent(FIRST);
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
    // o último desenho é o quadro completo do fluxo, com a etiqueta
    expect(arrivals(ctx, base)).toBe(3);
    expect(label().style.opacity).toBe('1');
    const settled = drawing(ctx);

    const other = document.createElement('div');
    const still = createGlobeMotion(base, other, { animate: false });
    ctx.reset();
    still.redraw();
    expect(settled).toEqual(drawing(ctx));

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

  it('dispose cancela o quadro, tira a etiqueta e impede um novo start', () => {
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
