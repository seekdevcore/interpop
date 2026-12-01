/**
 * Barra de leitura (Fatia 6d).
 *
 * O preenchimento cresce com `transform: scaleX(p)` escrito direto no
 * elemento, uma vez por quadro, sem estado React e sem mexer na largura.
 * A barra é decorativa: repete a posição de rolagem que o navegador já
 * expõe, então fica fora da árvore de acessibilidade (sem `progressbar`
 * anunciando a cada pixel).
 *
 * O jsdom não faz layout: as medidas da página entram por `pagina()` e o
 * quadro de animação roda quando `quadro()` manda.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ReadingProgress } from '../ReadingProgress';

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let observers: {
  cb: ResizeObserverCallback;
  targets: Element[];
  on: boolean;
}[];

function quadro() {
  const due = [...frames.values()];
  frames.clear();
  act(() => due.forEach((cb) => cb(performance.now())));
}

function pagina({
  altura,
  janela,
  rolagem,
}: {
  altura?: number;
  janela?: number;
  rolagem?: number;
}) {
  const root = document.documentElement;
  if (altura !== undefined)
    Object.defineProperty(root, 'scrollHeight', {
      configurable: true,
      value: altura,
    });
  if (janela !== undefined)
    Object.defineProperty(root, 'clientHeight', {
      configurable: true,
      value: janela,
    });
  if (rolagem !== undefined) {
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: rolagem,
    });
    Object.defineProperty(root, 'scrollTop', {
      configurable: true,
      value: rolagem,
    });
  }
}

function rolar(y: number) {
  pagina({ rolagem: y });
  fireEvent.scroll(window);
}

function preenchimento() {
  const fill = document.querySelector<HTMLElement>('.article-progress__fill');
  if (!fill) throw new Error('sem preenchimento');
  return fill;
}

function escala() {
  const m = /^scaleX\(([\d.]+)\)$/.exec(preenchimento().style.transform);
  return m ? Number(m[1]) : null;
}

beforeEach(() => {
  frames = new Map();
  nextFrame = 1;
  observers = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextFrame++;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private entry: (typeof observers)[number];
      constructor(cb: ResizeObserverCallback) {
        this.entry = { cb, targets: [], on: true };
        observers.push(this.entry);
      }
      observe(el: Element) {
        this.entry.targets.push(el);
      }
      unobserve() {}
      disconnect() {
        this.entry.on = false;
      }
    },
  );
  pagina({ altura: 3000, janela: 1000, rolagem: 0 });
});

afterEach(() => {
  vi.unstubAllGlobals();
  const root = document.documentElement;
  for (const prop of ['scrollHeight', 'clientHeight', 'scrollTop'])
    Reflect.deleteProperty(root, prop);
  Reflect.deleteProperty(window, 'scrollY');
});

describe('ReadingProgress — motor (Fatia 6d)', () => {
  it('fica fora da árvore de acessibilidade e não anuncia progresso', () => {
    const { container } = render(<ReadingProgress />);
    const barra = container.querySelector('.article-progress');
    expect(barra).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(barra).not.toHaveAttribute('aria-valuenow');
  });

  it('preenche com scaleX, nunca com largura', () => {
    render(<ReadingProgress />);
    rolar(1000);
    quadro();
    expect(preenchimento().style.width).toBe('');
    expect(preenchimento().style.transform).toMatch(/^scaleX\(/);
  });

  it('marca 0 no topo, metade no meio e 1 no fim', () => {
    render(<ReadingProgress />);
    quadro();
    expect(escala()).toBe(0);
    rolar(1000);
    quadro();
    expect(escala()).toBe(0.5);
    rolar(2000);
    quadro();
    expect(escala()).toBe(1);
  });

  it('não sai de 0 a 1 quando a rolagem passa do limite (elástico do iOS)', () => {
    render(<ReadingProgress />);
    rolar(2300);
    quadro();
    expect(escala()).toBe(1);
    rolar(-40);
    quadro();
    expect(escala()).toBe(0);
  });

  it('página que não rola fica em 0', () => {
    pagina({ altura: 800, janela: 1000 });
    render(<ReadingProgress />);
    quadro();
    expect(escala()).toBe(0);
  });

  it('junta vários eventos de rolagem num só quadro', () => {
    render(<ReadingProgress />);
    quadro();
    const antes = frames.size;
    rolar(100);
    rolar(200);
    rolar(500);
    expect(frames.size - antes).toBe(1);
    quadro();
    expect(escala()).toBe(0.25);
  });

  it('não escreve no DOM durante o evento de rolagem, só no quadro', () => {
    render(<ReadingProgress />);
    quadro();
    rolar(1000);
    expect(escala()).toBe(0);
    quadro();
    expect(escala()).toBe(0.5);
  });

  it('remede quando o conteúdo cresce (comentários, imagens)', () => {
    render(<ReadingProgress />);
    rolar(1000);
    quadro();
    expect(escala()).toBe(0.5);
    const vivo = observers.filter((o) => o.on);
    expect(vivo.length).toBeGreaterThan(0);
    expect(vivo.some((o) => o.targets.includes(document.body))).toBe(true);
    pagina({ altura: 5000 });
    act(() => vivo.forEach((o) => o.cb([], {} as ResizeObserver)));
    quadro();
    expect(escala()).toBe(0.25);
  });

  it('remede quando a janela muda de tamanho', () => {
    render(<ReadingProgress />);
    rolar(1000);
    quadro();
    pagina({ janela: 2000 });
    fireEvent(window, new Event('resize'));
    quadro();
    expect(escala()).toBe(1);
  });

  it('ao desmontar, solta rolagem, resize, observador e quadro pendente', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<ReadingProgress />);
    const fill = preenchimento();
    quadro();
    rolar(1000);
    expect(frames.size).toBe(1);

    const meus = add.mock.calls.filter(
      ([tipo]) => tipo === 'scroll' || tipo === 'resize',
    );
    expect(meus.map(([tipo]) => tipo).sort()).toEqual(['resize', 'scroll']);
    unmount();

    for (const [tipo, fn] of meus)
      expect(remove).toHaveBeenCalledWith(tipo, fn);
    expect(observers.every((o) => !o.on)).toBe(true);
    expect(frames.size).toBe(0);

    rolar(2000);
    quadro();
    expect(fill.style.transform).toBe('scaleX(0)');
    add.mockRestore();
    remove.mockRestore();
  });
});
