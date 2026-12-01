/**
 * Cards em cascata na primeira vez que aparecem (Fatia 6b).
 *
 * Regras que os testes guardam:
 * - nada fica invisível se o GSAP não carregou: o estado escondido só é
 *   aplicado quando a animação vai mesmo rodar;
 * - o que já foi pintado na tela não some para entrar de novo;
 * - movimento reduzido: tudo parado;
 * - só opacity e transform (sem mexer no layout, CLS zero);
 * - uma vez por montagem: lista trocada (filtro, nova busca) aparece parada;
 * - item focado pelo teclado aparece na hora.
 */
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import {
  gsapClock,
  holdIdle,
  releaseIdle,
  stubIntersectionObserver,
  stubMotionMedia,
  stubRects,
  unstubIntersectionObserver,
  unstubMotionMedia,
} from '@/test/motion';
import type { CascadeOptions } from '../useCascade';

type Clock = Awaited<ReturnType<typeof gsapClock>>;

// innerHeight do jsdom = 768. Com start 0.95, a linha de entrada é 729,6 px.
const TOPS = [0, 300, 600, 900, 1200];

async function setup() {
  vi.resetModules();
  const g = await import('../gsap');
  const { useCascade } = await import('../useCascade');

  function Lista({
    options,
    tops = TOPS,
    listTop,
  }: {
    options?: CascadeOptions;
    tops?: number[];
    listTop?: number;
  }) {
    const ref = useCascade<HTMLUListElement>(options);
    return (
      <ul ref={ref} data-top={listTop}>
        {tops.map((top, i) => (
          <li key={i} data-top={top}>
            <a href={`#item-${i}`}>Item {i}</a>
          </li>
        ))}
      </ul>
    );
  }

  /** Lista que some e volta, como a grade de /noticias ao trocar o filtro. */
  function ListaTrocavel() {
    const [versao, setVersao] = useState(1);
    const [carregando, setCarregando] = useState(false);
    const ref = useCascade<HTMLUListElement>();
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setCarregando(true);
            setTimeout(() => {
              setVersao((v) => v + 1);
              setCarregando(false);
            }, 0);
          }}
        >
          Trocar
        </button>
        {carregando ? (
          <p>Carregando</p>
        ) : (
          <ul ref={ref} key={versao}>
            {TOPS.map((top, i) => (
              <li key={i} data-top={top}>
                Versão {versao}, item {i}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return { g, Lista, ListaTrocavel };
}

const itens = () => screen.getAllByRole('listitem');
const escondido = (el: HTMLElement) => el.style.opacity === '0';
const limpo = (el: HTMLElement) =>
  el.style.opacity === '' && el.style.transform === '';

let clock: Clock | null = null;
let io: ReturnType<typeof stubIntersectionObserver>;
let unstubRects: () => void;

beforeEach(() => {
  holdIdle();
  io = stubIntersectionObserver();
  unstubRects = stubRects((el) =>
    el.dataset.top === undefined ? null : { top: Number(el.dataset.top) },
  );
});
afterEach(() => {
  clock?.reset();
  clock = null;
  unstubRects();
  unstubIntersectionObserver();
  releaseIdle();
  unstubMotionMedia();
});

describe('useCascade — quando fica parado', () => {
  it('movimento reduzido: nenhum item ganha estilo, nada é observado', async () => {
    stubMotionMedia({ reducedMotion: true });
    const { g, Lista } = await setup();
    await g.loadGsap();
    render(<Lista />);
    itens().forEach((li) => expect(li).not.toHaveAttribute('style'));
    expect(io.observed()).toHaveLength(0);
  });

  it('GSAP fora da memória ao montar: o que está na tela fica parado', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    render(<Lista />);
    itens().forEach((li) => expect(li).not.toHaveAttribute('style'));

    await act(() => g.loadGsap());
    const [a, b, c] = itens();
    [a, b, c].forEach((li) => expect(li).not.toHaveAttribute('style'));
  });

  it('GSAP fora da memória: quando chega, só o que está abaixo da tela se esconde para entrar', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    render(<Lista />);
    await act(() => g.loadGsap());

    const [, , , d, e] = itens();
    expect(escondido(d)).toBe(true);
    expect(escondido(e)).toBe(true);
    expect(io.observed()).toEqual([d, e]);
  });

  it('GSAP fora da memória: item no pé da tela, já pintado abaixo da linha de entrada, fica parado', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    // 750 px: abaixo da linha de entrada (729,6 px), mas dentro da tela (768).
    render(<Lista tops={[0, 300, 750, 1200]} />);
    await act(() => g.loadGsap());

    const [, , pe, fora] = itens();
    expect(pe).not.toHaveAttribute('style');
    expect(escondido(fora)).toBe(true);
    expect(io.observed()).toEqual([fora]);
  });

  it('sem IntersectionObserver, nada abaixo da tela é escondido', async () => {
    unstubIntersectionObserver();
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    render(<Lista />);
    const [, , , d, e] = itens();
    expect(d).not.toHaveAttribute('style');
    expect(e).not.toHaveAttribute('style');
  });

  it('pede o GSAP para o ócio do navegador', async () => {
    stubMotionMedia();
    const { Lista } = await setup();
    render(<Lista />);
    expect(window.requestIdleCallback).toHaveBeenCalled();
  });
});

describe('useCascade — com o GSAP na memória ao montar', () => {
  it('o que está na tela entra já na primeira pintura, em ordem e escalonado', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    const gsap = await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    const to = vi.spyOn(gsap, 'to');
    render(<Lista />);

    const [a, b, c, d, e] = itens();
    [a, b, c].forEach((li) => {
      expect(escondido(li)).toBe(true);
      expect(gsap.getProperty(li, 'y')).toBe(24);
    });
    const call = to.mock.calls.find(([targets]) => Array.isArray(targets));
    expect(call?.[0]).toEqual([a, b, c]);
    expect(call?.[1]).toMatchObject({ opacity: 1, y: 0, stagger: 0.07 });
    // Abaixo da tela: escondidos, esperando a vez.
    expect(escondido(d)).toBe(true);
    expect(escondido(e)).toBe(true);
    expect(io.observed()).toEqual([d, e]);
    to.mockRestore();
  });

  it('a linha de entrada fica a 95% da altura da tela', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    render(<Lista />);
    expect(io.instances[0].rootMargin).toBe('0px 0px -5% 0px');
  });

  it('chegando perto da tela, o item entra e termina sem estilo inline', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.fast(60);
    render(<Lista />);
    const [a, , , d] = itens();
    await waitFor(() => expect(limpo(a)).toBe(true));
    expect(escondido(d)).toBe(true);

    io.enter(d);
    await waitFor(() => expect(limpo(d)).toBe(true));
    expect(io.observed()).not.toContain(d);
  });

  it('uma vez só: voltar à tela não repete', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    const gsap = await g.loadGsap();
    clock = await gsapClock();
    clock.fast(60);
    render(<Lista />);
    const [, , , d] = itens();
    io.enter(d);
    await waitFor(() => expect(limpo(d)).toBe(true));
    io.enter(d);
    expect(gsap.getTweensOf(d)).toHaveLength(0);
    expect(limpo(d)).toBe(true);
  });

  it('só mexe em opacity e transform (nada de layout)', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    render(<Lista />);
    const permitidas = new Set([
      'opacity',
      'transform',
      'translate',
      'rotate',
      'scale',
      'transition',
    ]);
    itens().forEach((li) => {
      for (let i = 0; i < li.style.length; i++) {
        expect(permitidas).toContain(li.style.item(i));
      }
      // Escondido só com opacity: continua focável e na árvore de leitura.
      expect(li.style.visibility).toBe('');
      expect(li.style.display).toBe('');
    });
  });

  it('desliga a transição do CSS durante a entrada e devolve no fim', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    render(<Lista />);
    const [a] = itens();
    expect(a.style.transition).toBe('none');
    clock.fast(60);
    await waitFor(() => expect(limpo(a)).toBe(true));
    expect(a.style.transition).toBe('');
  });

  it('foco do teclado num item ainda escondido mostra o item na hora', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    render(<Lista />);
    const [, , , d] = itens();
    expect(escondido(d)).toBe(true);
    screen.getByRole('link', { name: 'Item 3' }).focus();
    expect(limpo(d)).toBe(true);
    expect(io.observed()).not.toContain(d);
  });

  it('pedido de mostrar na hora (capa pousando no card) mostra só aquele item', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    const { CASCADE_SHOW_EVENT } = await import('../useCascade');
    clock = await gsapClock();
    clock.pause();
    render(<Lista />);
    const [a, b, , d] = itens();
    const pedir = (alvo: Element) =>
      alvo.dispatchEvent(
        new CustomEvent(CASCADE_SHOW_EVENT, { bubbles: true }),
      );

    // Esperando a vez, abaixo da tela.
    pedir(screen.getByRole('link', { name: 'Item 3' }));
    expect(limpo(d)).toBe(true);
    expect(d.style.transition).toBe('');
    expect(io.observed()).not.toContain(d);

    // No meio da entrada.
    pedir(screen.getByRole('link', { name: 'Item 0' }));
    expect(limpo(a)).toBe(true);
    expect(escondido(b)).toBe(true);
  });

  it('antes de imprimir, tudo aparece', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    render(<Lista />);
    window.dispatchEvent(new Event('beforeprint'));
    itens().forEach((li) => expect(limpo(li)).toBe(true));
  });

  it('desmontar no meio limpa estilos e para de observar', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    const { unmount } = render(<Lista />);
    const lis = itens();
    unmount();
    lis.forEach((li) => expect(limpo(li)).toBe(true));
    expect(io.observed()).toHaveLength(0);
  });

  it('lista trocada (filtro, nova busca) aparece parada', async () => {
    stubMotionMedia();
    const { g, ListaTrocavel } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    render(<ListaTrocavel />);
    expect(escondido(itens()[0])).toBe(true);

    act(() => screen.getByRole('button', { name: 'Trocar' }).click());
    await screen.findByText('Versão 2, item 0');
    itens().forEach((li) => expect(li).not.toHaveAttribute('style'));
    expect(io.observed()).toHaveLength(0);
  });
});

describe('useCascade — contêiner como gatilho (carrossel)', () => {
  const opcoes: CascadeOptions = {
    trigger: 'container',
    start: 0.9,
    y: 30,
    duration: 0.6,
    stagger: 0.08,
    items: (el) => Array.from(el.children).slice(0, 3) as HTMLElement[],
  };

  it('contêiner abaixo da tela: só os itens escolhidos se escondem e entram juntos quando ele chega', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    render(<Lista options={opcoes} listTop={1000} tops={[0, 0, 0, 0]} />);
    const ul = screen.getByRole('list');
    const [a, b, c, d] = itens();
    [a, b, c].forEach((li) => expect(escondido(li)).toBe(true));
    expect(d).not.toHaveAttribute('style');
    expect(io.observed()).toEqual([ul]);
    expect(io.instances[0].rootMargin).toBe('0px 0px -10% 0px');

    clock.fast(60);
    io.enter(ul);
    await waitFor(() =>
      [a, b, c].forEach((li) => expect(limpo(li)).toBe(true)),
    );
    expect(io.observed()).toHaveLength(0);
  });

  it('contêiner já na tela: entra na hora', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    const gsap = await g.loadGsap();
    clock = await gsapClock();
    clock.pause();
    render(<Lista options={opcoes} listTop={100} tops={[0, 0, 0, 0]} />);
    const [a] = itens();
    expect(escondido(a)).toBe(true);
    expect(gsap.getProperty(a, 'y')).toBe(30);
    expect(io.observed()).toHaveLength(0);
  });

  it('GSAP chegando depois com o contêiner já na tela: parado', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    render(<Lista options={opcoes} listTop={100} tops={[0, 0, 0, 0]} />);
    await act(() => g.loadGsap());
    itens().forEach((li) => expect(li).not.toHaveAttribute('style'));
  });

  it('GSAP chegando depois com o contêiner abaixo da tela: esconde e espera', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    render(<Lista options={opcoes} listTop={1000} tops={[0, 0, 0, 0]} />);
    await act(() => g.loadGsap());
    const [a, , , d] = itens();
    expect(escondido(a)).toBe(true);
    expect(d).not.toHaveAttribute('style');
    expect(io.observed()).toEqual([screen.getByRole('list')]);
  });

  it('GSAP chegando depois com o contêiner no pé da tela (abaixo da linha, mas pintado): parado', async () => {
    stubMotionMedia();
    const { g, Lista } = await setup();
    // 720 px: abaixo da linha de entrada (691,2 px), mas dentro da tela (768).
    render(<Lista options={opcoes} listTop={720} tops={[0, 0, 0, 0]} />);
    await act(() => g.loadGsap());
    itens().forEach((li) => expect(li).not.toHaveAttribute('style'));
    expect(io.observed()).toHaveLength(0);
  });
});
