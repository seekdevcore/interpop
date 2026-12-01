/**
 * Texto que sobe linha a linha (Fatia 6b): manifesto da home e título do
 * artigo.
 *
 * Regras que os testes guardam:
 * - só anima se o SplitText já estava na memória quando a página montou
 *   (navegação dentro do site). Na carga fria o texto é o LCP e já foi
 *   pintado: ele fica parado;
 * - movimento reduzido: parado;
 * - durante a divisão, o leitor de tela lê a frase inteira (aria-label no
 *   título, linhas com aria-hidden);
 * - no fim, o HTML original volta (sem divs de linha, sem estilo);
 * - uma vez por texto: re-render não repete; título novo sobe de novo.
 */
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import {
  gsapClock,
  holdIdle,
  releaseIdle,
  stubMotionMedia,
  unstubMotionMedia,
} from '@/test/motion';

type Clock = Awaited<ReturnType<typeof gsapClock>>;

const FRASE = 'O Interpop é um projeto independente';
const HTML = 'O <em>Interpop</em> é um projeto independente';

async function setup() {
  vi.resetModules();
  const motion = await import('../splitText');
  const { useLineReveal } = await import('../useLineReveal');

  function Titulo({ text }: { text: string | null }) {
    const ref = useRef<HTMLHeadingElement>(null);
    useLineReveal(ref, text, { duration: 0.8, stagger: 0.08 });
    if (!text) return <p>Carregando</p>;
    return (
      <h1 key={text} ref={ref}>
        {text}
      </h1>
    );
  }

  function Manifesto() {
    const ref = useRef<HTMLHeadingElement>(null);
    useLineReveal(ref, 'manifesto', { duration: 0.9, stagger: 0.1 });
    return (
      <h1 ref={ref}>
        O <em>Interpop</em> é um projeto independente
      </h1>
    );
  }

  return { motion, Titulo, Manifesto };
}

const linhas = (el: HTMLElement) =>
  el.querySelectorAll<HTMLElement>('[aria-hidden="true"]');

let clock: Clock | null = null;

beforeEach(() => {
  holdIdle();
});
afterEach(() => {
  clock?.reset();
  clock = null;
  releaseIdle();
  unstubMotionMedia();
});

describe('useLineReveal — quando fica parado', () => {
  it('carga fria: sem o SplitText na memória ao montar, o texto fica como está', async () => {
    stubMotionMedia();
    const { motion, Manifesto } = await setup();
    const { rerender } = render(<Manifesto />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.innerHTML).toBe(HTML);

    // O SplitText chega depois (pré-carregamento no ócio): o texto já foi
    // pintado e não pode sumir para subir.
    await motion.loadSplitText();
    rerender(<Manifesto />);
    expect(h1.innerHTML).toBe(HTML);
    expect(h1).not.toHaveAttribute('aria-label');
  });

  it('agenda o pré-carregamento do SplitText para o ócio', async () => {
    stubMotionMedia();
    const { Manifesto } = await setup();
    render(<Manifesto />);
    expect(window.requestIdleCallback).toHaveBeenCalled();
  });

  it('sem texto ainda (artigo carregando), não pede o SplitText; pede quando o texto chega', async () => {
    stubMotionMedia();
    const { Titulo } = await setup();
    const { rerender } = render(<Titulo text={null} />);
    // Enquanto os dados do artigo chegam, o plugin não disputa a rede com
    // eles (nem com a capa, que vem logo depois).
    expect(window.requestIdleCallback).not.toHaveBeenCalled();

    rerender(<Titulo text="Primeiro título" />);
    expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);
  });

  it('movimento reduzido: parado mesmo com o SplitText na memória', async () => {
    stubMotionMedia({ reducedMotion: true });
    const { motion, Manifesto } = await setup();
    await motion.loadSplitText();
    render(<Manifesto />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.innerHTML).toBe(HTML);
    expect(linhas(h1)).toHaveLength(0);
  });

  it('sem texto ainda (artigo carregando), nada acontece', async () => {
    stubMotionMedia();
    const { motion, Titulo } = await setup();
    await motion.loadSplitText();
    render(<Titulo text={null} />);
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('useLineReveal — com movimento', () => {
  it('divide em linhas: o leitor de tela lê a frase inteira, não pedaços', async () => {
    stubMotionMedia();
    const { motion, Manifesto } = await setup();
    await motion.loadSplitText();
    clock = await gsapClock();
    clock.pause();
    render(<Manifesto />);

    const h1 = screen.getByRole('heading', { level: 1, name: FRASE });
    expect(h1).toHaveAttribute('aria-label', FRASE);
    const ls = linhas(h1);
    expect(ls.length).toBeGreaterThan(0);
    // Toda linha visível (e a máscara dela) fica fora da árvore de leitura.
    h1.querySelectorAll('div').forEach((div) =>
      expect(div.closest('[aria-hidden="true"]')).not.toBeNull(),
    );
  });

  it('cada linha começa abaixo da máscara (só transform)', async () => {
    stubMotionMedia();
    const { motion, Manifesto } = await setup();
    await motion.loadSplitText();
    clock = await gsapClock();
    clock.pause();
    render(<Manifesto />);

    const h1 = screen.getByRole('heading', { level: 1 });
    // h1 > máscara > linha. O `:scope` evita casar a máscara com o div do
    // contêiner do Testing Library. Lê o estilo pintado: o getProperty do
    // GSAP relê o estilo computado, e o jsdom não converte porcentagem.
    const primeira = h1.querySelector<HTMLElement>(':scope > div > div')!;
    expect(primeira.style.transform).toBe('translate(0%, 110%)');
    expect(primeira.parentElement!.style.overflow).toBe('clip');
    expect(primeira.style.opacity).toBe('');
  });

  it('no fim, devolve o HTML original e tira o aria-label', async () => {
    stubMotionMedia();
    const { motion, Manifesto } = await setup();
    await motion.loadSplitText();
    clock = await gsapClock();
    clock.fast(60);
    render(<Manifesto />);

    const h1 = screen.getByRole('heading', { level: 1 });
    await waitFor(() => expect(h1.innerHTML).toBe(HTML));
    expect(h1).not.toHaveAttribute('aria-label');
    expect(h1).not.toHaveAttribute('style');
  });

  it('uma vez só: re-render da página não repete a subida', async () => {
    stubMotionMedia();
    const { motion, Manifesto } = await setup();
    await motion.loadSplitText();
    clock = await gsapClock();
    clock.fast(60);
    const { rerender } = render(<Manifesto />);
    const h1 = screen.getByRole('heading', { level: 1 });
    await waitFor(() => expect(h1.innerHTML).toBe(HTML));

    rerender(<Manifesto />);
    expect(h1.innerHTML).toBe(HTML);
    expect(h1).not.toHaveAttribute('aria-label');
  });

  it('desmontar no meio da subida devolve o texto (sem divs soltas)', async () => {
    stubMotionMedia();
    const { motion, Manifesto } = await setup();
    await motion.loadSplitText();
    clock = await gsapClock();
    clock.pause();
    const { unmount } = render(<Manifesto />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(linhas(h1).length).toBeGreaterThan(0);
    unmount();
    expect(h1.innerHTML).toBe(HTML);
  });

  it('título novo (outro artigo) sobe de novo, com o nome novo', async () => {
    stubMotionMedia();
    const { motion, Titulo } = await setup();
    await motion.loadSplitText();
    clock = await gsapClock();
    clock.fast(60);
    const { rerender } = render(<Titulo text={null} />);
    rerender(<Titulo text="Primeiro título" />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveAttribute('aria-label', 'Primeiro título');
    await waitFor(() => expect(h1).not.toHaveAttribute('aria-label'));

    rerender(<Titulo text="Segundo título" />);
    const h1b = screen.getByRole('heading', {
      level: 1,
      name: 'Segundo título',
    });
    expect(h1b).toHaveAttribute('aria-label', 'Segundo título');
    await waitFor(() => expect(h1b.innerHTML).toBe('Segundo título'));
  });
});
