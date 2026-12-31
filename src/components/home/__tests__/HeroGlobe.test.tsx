/**
 * Globo do painel do hero (ADR-051 e ADR-058).
 *
 * O pôster sai no pacote de entrada e é desenhado na montagem. O chunk de
 * movimento só é pedido depois do `load` e do ócio, nunca com economia de
 * dados; com movimento reduzido ele desenha um quadro parado. O laço para
 * fora da tela, com a aba escondida e na pausa, e desmontar libera tudo.
 */
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { stubCanvas2d, type FakeContext2d } from '@/test/canvas';
import {
  holdIdle,
  releaseIdle,
  stubIntersectionObserver,
  stubMotionMedia,
  stubRects,
  unstubIntersectionObserver,
  unstubMotionMedia,
} from '@/test/motion';
import { resetTheme } from '@/test/theme';
import { setTheme } from '@/theme/theme';
import { HeroGlobe } from '../HeroGlobe';

const fake = vi.hoisted(() => {
  const motion = {
    start: vi.fn(),
    stop: vi.fn(),
    redraw: vi.fn(),
    dispose: vi.fn(),
  };
  const createGlobeMotion = vi.fn(() => motion);
  const loadGlobeMotion = vi.fn(() => Promise.resolve({ createGlobeMotion }));
  return { motion, createGlobeMotion, loadGlobeMotion };
});

vi.mock('@/components/home/globe/load', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/home/globe/load')>()),
  loadGlobeMotion: () => fake.loadGlobeMotion(),
}));

const PAUSE = 'Pausar a animação do globo';

function setReadyState(state: DocumentReadyState) {
  Object.defineProperty(document, 'readyState', {
    configurable: true,
    get: () => state,
  });
}
function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

let ctx: FakeContext2d;
let layers: ReturnType<typeof stubCanvas2d>['layers'];
let restoreCanvas: () => void;
let restoreRects: () => void;
let idle: ReturnType<typeof holdIdle>;
let io: ReturnType<typeof stubIntersectionObserver>;

beforeEach(() => {
  vi.clearAllMocks();
  fake.loadGlobeMotion.mockImplementation(() =>
    Promise.resolve({ createGlobeMotion: fake.createGlobeMotion }),
  );
  ({ ctx, layers, restore: restoreCanvas } = stubCanvas2d());
  restoreRects = stubRects((el) =>
    el.classList.contains('home-hero__visual')
      ? { top: 0, width: 560, height: 380 }
      : null,
  );
  setReadyState('complete');
  idle = holdIdle();
  io = stubIntersectionObserver();
  stubMotionMedia({ reducedMotion: false });
});

afterEach(() => {
  restoreCanvas();
  restoreRects();
  releaseIdle();
  unstubIntersectionObserver();
  unstubMotionMedia();
  delete (document as { readyState?: unknown }).readyState;
  delete (document as { hidden?: unknown }).hidden;
  delete (navigator as { connection?: unknown }).connection;
});

const panel = () =>
  document.querySelector<HTMLElement>('.home-hero__visual.has-globe')!;
const canvas = () => document.querySelector('canvas')!;

/** Solta o ócio e espera o chunk (falso) chegar. */
async function loadChunk() {
  act(() => idle.flush());
  await waitFor(() => expect(fake.createGlobeMotion).toHaveBeenCalled());
}

describe('HeroGlobe — pôster e acessibilidade', () => {
  it('o palco é uma imagem com nome, e nada nele recebe foco', () => {
    render(<HeroGlobe />);
    const stage = screen.getByRole('img', {
      name: /^Globo terrestre pontilhado/,
    });
    expect(stage).toHaveClass('hero-globe');
    expect(canvas()).toHaveAttribute('aria-hidden', 'true');
    expect(stage.querySelector('.hero-globe__labels')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(stage.querySelectorAll('a, button, [tabindex]')).toHaveLength(0);
    expect(panel()).not.toHaveAttribute('aria-hidden');
  });

  it('desenha o pôster na montagem, com o tamanho do painel, sem pedir o chunk', () => {
    render(<HeroGlobe />);
    expect([canvas().width, canvas().height]).toEqual([560, 380]);
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 560, 380);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    expect(ctx.arc).toHaveBeenCalled();
    expect(fake.loadGlobeMotion).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: PAUSE })).toBeNull();
  });

  it('o primeiro aviso do ResizeObserver, com o mesmo tamanho, não desenha de novo', () => {
    // o navegador avisa assim que o painel passa a ser observado; um segundo
    // pôster aí atrasaria a primeira pintura da home (LCP)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private cb: ResizeObserverCallback;
        constructor(cb: ResizeObserverCallback) {
          this.cb = cb;
        }
        observe() {
          this.cb([], this as unknown as ResizeObserver);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    render(<HeroGlobe />);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('sem canvas 2D, fica o fundo do painel e o chunk nunca vem', () => {
    restoreCanvas();
    ({ restore: restoreCanvas } = stubCanvas2d(false));
    render(<HeroGlobe />);
    act(() => idle.flush());
    expect(fake.loadGlobeMotion).not.toHaveBeenCalled();
    expect(screen.getByRole('img')).toBeInTheDocument();
  });
});

describe('HeroGlobe — carga do chunk', () => {
  it('espera o load e só então o ócio', async () => {
    setReadyState('loading');
    render(<HeroGlobe />);
    act(() => idle.flush());
    expect(fake.loadGlobeMotion).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event('load'));
    });
    expect(fake.loadGlobeMotion).not.toHaveBeenCalled();
    await loadChunk();
    expect(fake.loadGlobeMotion).toHaveBeenCalledTimes(1);
  });

  it('com economia de dados, fica só o pôster: o chunk nunca é pedido', () => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    });
    render(<HeroGlobe />);
    act(() => idle.flush());
    expect(idle.ric).not.toHaveBeenCalled();
    expect(fake.loadGlobeMotion).not.toHaveBeenCalled();
  });

  it('com movimento reduzido, desenha um quadro parado: sem laço e sem botão', async () => {
    unstubMotionMedia();
    stubMotionMedia({ reducedMotion: true });
    render(<HeroGlobe />);
    await loadChunk();
    io.enter(panel());

    expect(fake.createGlobeMotion).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(HTMLElement),
      expect.objectContaining({ animate: false }),
    );
    expect(fake.motion.redraw).toHaveBeenCalled();
    expect(fake.motion.start).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: PAUSE })).toBeNull();
    expect(
      screen.getByRole('img', { name: /K-pop sai de Seul/ }),
    ).toBeInTheDocument();
  });

  it('se o chunk falhar, o pôster fica e não aparece botão', async () => {
    fake.loadGlobeMotion.mockImplementation(() =>
      Promise.reject(new Error('rede')),
    );
    render(<HeroGlobe />);
    act(() => idle.flush());
    await waitFor(() => expect(fake.loadGlobeMotion).toHaveBeenCalled());
    await act(async () => {});
    expect(fake.createGlobeMotion).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: PAUSE })).toBeNull();
    expect(canvas().width).toBe(560);
  });
});

describe('HeroGlobe — laço e pausa', () => {
  it('em movimento: gira na tela e mostra o botão de pausa', async () => {
    render(<HeroGlobe />);
    await loadChunk();
    expect(fake.createGlobeMotion).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(HTMLElement),
      expect.objectContaining({ animate: true }),
    );
    expect(fake.motion.start).not.toHaveBeenCalled();

    io.enter(panel());
    expect(fake.motion.start).toHaveBeenCalledTimes(1);
    const button = await screen.findByRole('button', { name: PAUSE });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveAttribute('type', 'button');
  });

  it('o botão pausa e retoma, com o nome fixo e o estado em aria-pressed', async () => {
    const user = userEvent.setup();
    render(<HeroGlobe />);
    await loadChunk();
    io.enter(panel());
    const button = await screen.findByRole('button', { name: PAUSE });

    await user.click(button);
    expect(fake.motion.stop).toHaveBeenCalled();
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAccessibleName(PAUSE);

    fake.motion.start.mockClear();
    await user.click(button);
    expect(fake.motion.start).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('para fora da tela e volta quando entra de novo', async () => {
    render(<HeroGlobe />);
    await loadChunk();
    io.enter(panel());
    io.leave(panel());
    expect(fake.motion.stop).toHaveBeenCalled();
    fake.motion.start.mockClear();
    io.enter(panel());
    expect(fake.motion.start).toHaveBeenCalledTimes(1);
  });

  it('para com a aba escondida e volta quando ela aparece', async () => {
    render(<HeroGlobe />);
    await loadChunk();
    io.enter(panel());
    act(() => setHidden(true));
    expect(fake.motion.stop).toHaveBeenCalled();
    fake.motion.start.mockClear();
    act(() => setHidden(false));
    expect(fake.motion.start).toHaveBeenCalledTimes(1);
  });

  it('a pausa de quem lê vale mesmo quando o globo volta à tela', async () => {
    const user = userEvent.setup();
    render(<HeroGlobe />);
    await loadChunk();
    io.enter(panel());
    await user.click(await screen.findByRole('button', { name: PAUSE }));
    io.leave(panel());
    fake.motion.start.mockClear();
    io.enter(panel());
    act(() => setHidden(false));
    expect(fake.motion.start).not.toHaveBeenCalled();
  });

  it('aparelho lento: quando o giro assenta, o botão de pausa some', async () => {
    render(<HeroGlobe />);
    await loadChunk();
    io.enter(panel());
    await screen.findByRole('button', { name: PAUSE });

    const [, , options] = fake.createGlobeMotion.mock.calls[0] as unknown as [
      unknown,
      unknown,
      { onSettle?: () => void },
    ];
    expect(options.onSettle).toEqual(expect.any(Function));
    act(() => options.onSettle!());
    expect(screen.queryByRole('button', { name: PAUSE })).toBeNull();
    expect(
      screen.getByRole('img', { name: /K-pop sai de Seul/ }),
    ).toBeInTheDocument();
  });

  it('redimensionar o painel refaz o buffer e redesenha', async () => {
    let onResize: ResizeObserverCallback = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          onResize = cb;
        }
        observe() {}
        unobserve() {}
        disconnect = disconnect;
      },
    );
    const { unmount } = render(<HeroGlobe />);
    await loadChunk();
    restoreRects();
    restoreRects = stubRects((el) =>
      el.classList.contains('home-hero__visual')
        ? { top: 0, width: 358, height: 300 }
        : null,
    );
    fake.motion.redraw.mockClear();
    act(() => onResize([], {} as ResizeObserver));
    expect([canvas().width, canvas().height]).toEqual([358, 300]);
    expect(fake.motion.redraw).toHaveBeenCalledTimes(1);
    unmount();
    expect(disconnect).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('HeroGlobe — sair da home libera tudo', () => {
  it('desmontar solta o laço, os observadores, o ouvinte e o canvas', async () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    const { unmount } = render(<HeroGlobe />);
    await loadChunk();
    io.enter(panel());
    const el = canvas();
    unmount();

    expect(fake.motion.dispose).toHaveBeenCalledTimes(1);
    expect(io.observed()).toHaveLength(0);
    expect(remove).toHaveBeenCalledWith(
      'visibilitychange',
      expect.any(Function),
    );
    expect([el.width, el.height]).toEqual([0, 0]);
    remove.mockRestore();
  });

  it('desmontar antes do ócio cancela o pedido do chunk', () => {
    const { unmount } = render(<HeroGlobe />);
    unmount();
    idle.flush();
    expect(fake.loadGlobeMotion).not.toHaveBeenCalled();
  });

  it('desmontar com o chunk a caminho não cria o movimento', async () => {
    let resolve: (m: {
      createGlobeMotion: typeof fake.createGlobeMotion;
    }) => void = () => {};
    fake.loadGlobeMotion.mockImplementation(
      () => new Promise((r) => (resolve = r)),
    );
    const { unmount } = render(<HeroGlobe />);
    act(() => idle.flush());
    expect(fake.loadGlobeMotion).toHaveBeenCalled();
    unmount();
    await act(async () =>
      resolve({ createGlobeMotion: fake.createGlobeMotion }),
    );
    expect(fake.createGlobeMotion).not.toHaveBeenCalled();
  });

  it('no StrictMode, um movimento só sobrevive (o da primeira montagem é liberado)', async () => {
    render(
      <StrictMode>
        <HeroGlobe />
      </StrictMode>,
    );
    await loadChunk();
    await act(async () => {});
    expect(fake.createGlobeMotion).toHaveBeenCalledTimes(1);
    expect(fake.motion.dispose).not.toHaveBeenCalled();
  });
});

describe('HeroGlobe — troca de tema com a página aberta (F1, ADR-057)', () => {
  const root = document.documentElement;
  afterEach(() => {
    root.style.removeProperty('--clr-globe-sphere');
    resetTheme();
  });

  it('o pôster é redesenhado com a esfera do tema novo', () => {
    root.style.setProperty('--clr-globe-sphere', 'esfera-clara');
    render(<HeroGlobe />);
    const [under] = layers;
    expect(under.ctx.stops).toContain('esfera-clara');

    under.ctx.reset();
    ctx.reset();
    root.style.setProperty('--clr-globe-sphere', 'esfera-escura');
    act(() => setTheme('dark'));
    expect(under.ctx.stops).toContain('esfera-escura');
    expect(under.ctx.stops).not.toContain('esfera-clara');
    expect(ctx.drawImage).toHaveBeenCalled();
  });

  it('com o movimento no comando, quem redesenha é ele; ao sair, ninguém', async () => {
    const { unmount } = render(<HeroGlobe />);
    await loadChunk();
    await waitFor(() => expect(fake.motion.redraw).toHaveBeenCalled());
    fake.motion.redraw.mockClear();
    act(() => setTheme('dark'));
    expect(fake.motion.redraw).toHaveBeenCalledTimes(1);
    unmount();
    setTheme('light');
    expect(fake.motion.redraw).toHaveBeenCalledTimes(1);
  });
});
