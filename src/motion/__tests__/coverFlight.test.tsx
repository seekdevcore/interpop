/**
 * Capa que voa do card até o artigo e volta (Fatia 6c).
 *
 * Regras que os testes guardam:
 * - o voo usa uma cópia da imagem (fixa, fora da árvore de leitura e sem
 *   receber clique); a capa de verdade só fica escondida enquanto a cópia
 *   voa até ela, e aparece no fim, com a cópia removida;
 * - sem voo, e a navegação segue igual: movimento reduzido, GSAP fora da
 *   memória, clique com tecla modificadora ou outro botão, imagem do card
 *   ainda não carregada, card sem capa;
 * - nada fica invisível nem duplicado se o voo falha ou é interrompido:
 *   artigo sem capa, artigo que demora, navegar de novo no meio do voo;
 * - a volta (botão voltar do navegador ou link do artigo) só voa se o
 *   destino for a página de onde o card foi clicado; card longe da tela,
 *   a cópia só esmaece;
 * - o foco não muda;
 * - a cópia pousa exatamente na caixa do destino (sem o plugin Flip: a cópia
 *   é fixa na tela, e o voo vai de um retângulo da tela a outro).
 */
import { StrictMode, useEffect, useState } from 'react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useParams,
} from 'react-router-dom';
import type { ApiArticle } from '@/services/articleService';
import { makeArticle } from '@/test/articles';
import {
  gsapClock,
  holdIdle,
  releaseIdle,
  stubMotionMedia,
  stubRects,
  unstubMotionMedia,
} from '@/test/motion';

type Clock = Awaited<ReturnType<typeof gsapClock>>;

const A1 = makeArticle(1, { cover_image: '/media/capa-1.jpg' });
/** Card com capa, mas o artigo chega sem capa. */
const A2 = makeArticle(2, { cover_image: '/media/capa-2.jpg' });
const SEM_CAPA = makeArticle(3);
const ARTIGOS: ApiArticle[] = [A1, A2, SEM_CAPA];
const CAPA_NO_ARTIGO: Record<string, string | null> = {
  'artigo-1': '/media/capa-1.jpg',
  'artigo-2': null,
  'artigo-3': null,
};

/** Imagens que o navegador ainda não terminou de baixar. */
const naoCarregadas = new Set<string>();
const descritores = {
  complete: Object.getOwnPropertyDescriptor(
    HTMLImageElement.prototype,
    'complete',
  ),
  naturalWidth: Object.getOwnPropertyDescriptor(
    HTMLImageElement.prototype,
    'naturalWidth',
  ),
};
beforeAll(() => {
  Object.defineProperty(HTMLImageElement.prototype, 'complete', {
    configurable: true,
    get(this: HTMLImageElement) {
      return !naoCarregadas.has(this.getAttribute('src') ?? '');
    },
  });
  Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', {
    configurable: true,
    get(this: HTMLImageElement) {
      return naoCarregadas.has(this.getAttribute('src') ?? '') ? 0 : 800;
    },
  });
});
afterAll(() => {
  for (const [nome, d] of Object.entries(descritores)) {
    if (d) Object.defineProperty(HTMLImageElement.prototype, nome, d);
  }
});

/** Posição na tela de cada caixa (o jsdom não calcula layout). */
const tela = { cardTop: 100, capaTop: 300 };
let unstubRects: () => void = () => {};

interface Opcoes {
  /** GSAP na memória antes do clique (pré-carregado no ócio). */
  gsap?: boolean;
  /** Quanto o artigo demora para chegar, em ms. */
  demora?: number;
  strict?: boolean;
}

/** Quanto a lista demora para montar, em ms (o teste muda no meio). */
const lista = { demora: 0 };

async function setup({
  gsap = true,
  demora = 20,
  strict = false,
}: Opcoes = {}) {
  vi.resetModules();
  const { NewsCard } = await import('@/components/ui/NewsCard');
  const { ResultCard } = await import('@/pages/Buscar/components/ResultCard');
  const voo = await import('../coverFlight');
  if (gsap) await (await import('../gsap')).loadGsap();
  // O relógio controla o GSAP desta rodada de módulos.
  clock = await gsapClock();
  voo.coverFlightTiming.waitMs = 150;

  function Lista() {
    const [atraso] = useState(lista.demora);
    const [pronta, setPronta] = useState(atraso === 0);
    useEffect(() => {
      if (atraso === 0) return;
      const t = setTimeout(() => setPronta(true), atraso);
      return () => clearTimeout(t);
    }, [atraso]);
    if (!pronta) return <p>Carregando lista</p>;
    return (
      <div className="lista">
        {ARTIGOS.map((a) => (
          <NewsCard key={a.id} article={a} />
        ))}
        <ResultCard
          terms={[]}
          item={
            {
              id: 'r-1',
              slug: 'artigo-1',
              title: 'Resultado da busca',
              excerpt: 'Resumo',
              cover_url: '/media/capa-1.jpg',
              published_at: '2026-11-30T12:00:00Z',
              author: { name: 'Ana Souza' },
              category: { name: 'Música', slug: 'musica' },
            } as never
          }
        />
      </div>
    );
  }

  function Artigo() {
    const { slug } = useParams();
    const [pronto, setPronto] = useState(false);
    useEffect(() => {
      setPronto(false);
      const t = setTimeout(() => setPronto(true), demora);
      return () => clearTimeout(t);
    }, [slug]);
    const capa = slug ? CAPA_NO_ARTIGO[slug] : null;
    const coverRef = voo.useCoverFlight(
      slug,
      !pronto ? 'loading' : capa ? 'cover' : 'none',
    );
    if (!pronto) return <p>Carregando artigo</p>;
    return (
      <article>
        <h1>Artigo {slug}</h1>
        <Link to="/noticias">Voltar para a lista</Link>
        {capa && (
          <img
            ref={coverRef}
            className="capa"
            src={capa}
            alt="Capa do artigo"
          />
        )}
      </article>
    );
  }

  function App() {
    return (
      <BrowserRouter>
        <nav>
          <Link to="/">Início</Link>
        </nav>
        <Routes>
          <Route path="/" element={<p>Página inicial</p>} />
          <Route path="/noticias" element={<Lista />} />
          <Route path="/noticia/:slug" element={<Artigo />} />
        </Routes>
      </BrowserRouter>
    );
  }

  const ui = strict ? (
    <StrictMode>
      <App />
    </StrictMode>
  ) : (
    <App />
  );
  return { voo, ui };
}

const copias = () =>
  Array.from(document.querySelectorAll<HTMLImageElement>('img.cover-flight'));
const capa = () => document.querySelector<HTMLImageElement>('img.capa');
const imagemDoCard = (slug: string) =>
  document
    .querySelector(`a[href="/noticia/${slug}"].news-card`)
    ?.querySelector<HTMLImageElement>('.news-card__image img') ?? null;
const cardLink = (a: ApiArticle) => screen.getByRole('link', { name: a.title });

let clock: Clock;

beforeEach(async () => {
  holdIdle();
  window.history.replaceState({}, '', '/noticias');
  tela.cardTop = 100;
  tela.capaTop = 300;
  lista.demora = 0;
  naoCarregadas.clear();
  unstubRects = stubRects((el) => {
    if (el.classList.contains('news-card__image'))
      return { top: tela.cardTop, left: 24, width: 400, height: 225 };
    if (el.classList.contains('result-card__thumb'))
      return { top: 700, left: 24, width: 120, height: 80 };
    if (el.classList.contains('capa'))
      return { top: tela.capaTop, left: 100, width: 960, height: 540 };
    if (el.classList.contains('cover-flight'))
      return { top: 0, left: 0, width: 400, height: 225 };
    return null;
  });
  clock = await gsapClock();
});
afterEach(() => {
  clock.reset();
  unstubRects();
  releaseIdle();
  unstubMotionMedia();
  copias().forEach((c) => c.remove());
  window.history.replaceState({}, '', '/');
});

/** O tween do voo em curso (a cópia indo para o destino). */
const vooAtual = () => {
  // O `gsap.set` que põe a cópia sobre a origem tem duração 0.
  const voos = clock.gsap
    .getTweensOf(copias()[0])
    .filter((t) => t.duration() > 0);
  return voos[voos.length - 1];
};

/** Ida completa: clica no card, espera o voo terminar. */
async function idaCompleta(a: ApiArticle = A1) {
  clock.fast(60);
  fireEvent.click(cardLink(a));
  await waitFor(() => expect(capa()).not.toBeNull());
  await waitFor(() => expect(copias()).toHaveLength(0));
  expect(capa()!.style.visibility).toBe('');
}

describe('Capa que voa — ida', () => {
  it('o clique no card põe uma cópia da imagem sobre ele, fora da árvore de leitura', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    clock.pause();
    fireEvent.click(cardLink(A1));
    expect(copias()).toHaveLength(1);
    const copia = copias()[0];
    expect(copia).toHaveAttribute('alt', '');
    expect(copia).toHaveAttribute('aria-hidden', 'true');
    expect(copia.src).toContain('/media/capa-1.jpg');
    expect(copia.style.position).toBe('fixed');
    expect(copia.style.pointerEvents).toBe('none');
    expect(copia).not.toHaveAttribute('tabindex');
  });

  it('a capa do artigo fica escondida só durante o voo e aparece no fim, sem cópia', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    clock.pause();
    fireEvent.click(cardLink(A1));
    await waitFor(() => expect(capa()).not.toBeNull());
    await waitFor(() => expect(capa()!.style.visibility).toBe('hidden'));
    expect(copias()).toHaveLength(1);
    // Voa mesmo (não só esmaece) e pousa na caixa da capa.
    await waitFor(() => expect(vooAtual()).toBeDefined());
    expect(vooAtual().vars).toMatchObject({
      x: 100,
      y: 300,
      width: 960,
      height: 540,
    });

    clock.fast(60);
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(capa()!.style.visibility).toBe('');
  });

  it('a cópia entra no DOM uma vez só (o GSAP não a pendura em outro lugar para medir)', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    // Relógio andando: o `gsap.set` da cópia roda na hora do clique, como no
    // navegador (com o relógio parado, ele só roda depois).
    const observador = new MutationObserver(() => {});
    observador.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    fireEvent.click(cardLink(A1));
    const entradas = observador
      .takeRecords()
      .flatMap((m) => [...m.addedNodes])
      .filter(
        (n) => n instanceof HTMLElement && n.classList.contains('cover-flight'),
      );
    observador.disconnect();
    expect(entradas).toHaveLength(1);
    expect(copias()).toHaveLength(1);
  });

  it('a cópia pousa na capa mesmo que ela ande durante o voo', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    clock.pause();
    fireEvent.click(cardLink(A1));
    await waitFor(() => expect(vooAtual()).toBeDefined());
    // O que fica acima da capa termina de montar: ela desce 40 px.
    tela.capaTop = 340;
    vooAtual().progress(1);
    expect(clock.gsap.getProperty(copias()[0], 'y')).toBe(340);
    expect(clock.gsap.getProperty(copias()[0], 'x')).toBe(100);
  });

  it('com movimento reduzido, navega sem voo', async () => {
    stubMotionMedia({ reducedMotion: true });
    const { ui } = await setup();
    render(ui);
    fireEvent.click(cardLink(A1));
    expect(copias()).toHaveLength(0);
    await waitFor(() => expect(capa()).not.toBeNull());
    expect(capa()!.style.visibility).toBe('');
    expect(copias()).toHaveLength(0);
  });

  it('sem o GSAP na memória, navega sem voo', async () => {
    stubMotionMedia();
    const { ui } = await setup({ gsap: false });
    render(ui);
    fireEvent.click(cardLink(A1));
    expect(copias()).toHaveLength(0);
    await waitFor(() => expect(capa()).not.toBeNull());
    expect(capa()!.style.visibility).toBe('');
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Meta', { metaKey: true }],
    ['Shift', { shiftKey: true }],
    ['Alt', { altKey: true }],
    ['botão do meio', { button: 1 }],
  ])('clique com %s não voa', async (_nome, init) => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    fireEvent.click(cardLink(A1), init);
    expect(copias()).toHaveLength(0);
  });

  it('clique já tratado por outro código (defaultPrevented) não voa', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    const link = cardLink(A1);
    const evento = new MouseEvent('click', { bubbles: true, cancelable: true });
    evento.preventDefault();
    fireEvent(link, evento);
    expect(copias()).toHaveLength(0);
  });

  it('imagem do card ainda não carregada: navega sem voo', async () => {
    stubMotionMedia();
    naoCarregadas.add('/media/capa-1.jpg');
    const { ui } = await setup();
    render(ui);
    fireEvent.click(cardLink(A1));
    expect(copias()).toHaveLength(0);
  });

  it('card sem capa (imagem de reserva) não voa', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    fireEvent.click(cardLink(SEM_CAPA));
    expect(copias()).toHaveLength(0);
  });

  it('artigo que chega sem capa: a cópia some e não fica nada', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    clock.fast(60);
    fireEvent.click(cardLink(A2));
    expect(copias()).toHaveLength(1);
    await screen.findByRole('heading', { name: 'Artigo artigo-2' });
    await waitFor(() => expect(copias()).toHaveLength(0));
  });

  it('artigo que demora demais: a cópia some sozinha', async () => {
    stubMotionMedia();
    const { ui } = await setup({ demora: 5000 });
    render(ui);
    clock.fast(60);
    fireEvent.click(cardLink(A1));
    expect(copias()).toHaveLength(1);
    await waitFor(() => expect(copias()).toHaveLength(0), { timeout: 1500 });
    expect(screen.getByText('Carregando artigo')).toBeInTheDocument();
  });

  it('capa longe da tela: a cópia só esmaece e a capa fica visível', async () => {
    stubMotionMedia();
    tela.capaTop = 3000;
    const { ui } = await setup();
    render(ui);
    clock.fast(60);
    fireEvent.click(cardLink(A1));
    await waitFor(() => expect(capa()).not.toBeNull());
    expect(capa()!.style.visibility).toBe('');
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(capa()!.style.visibility).toBe('');
  });

  it('sair do artigo enquanto ele carrega: a cópia some na hora', async () => {
    stubMotionMedia();
    const { ui } = await setup({ demora: 5000 });
    render(ui);
    clock.pause();
    fireEvent.click(cardLink(A1));
    expect(copias()).toHaveLength(1);
    fireEvent.click(screen.getByRole('link', { name: 'Início' }));
    await screen.findByText('Página inicial');
    expect(copias()).toHaveLength(0);
  });

  it('navegar de novo no meio do voo: a cópia some na hora e nada fica escondido', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    clock.pause();
    fireEvent.click(cardLink(A1));
    await waitFor(() => expect(capa()?.style.visibility).toBe('hidden'));

    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    await waitFor(() => expect(imagemDoCard('artigo-1')).not.toBeNull());
    expect(copias()).toHaveLength(0);
    clock.fast(60);
    await new Promise((r) => setTimeout(r, 80));
    expect(copias()).toHaveLength(0);
    expect(imagemDoCard('artigo-1')!.style.visibility).toBe('');
  });

  it('rolar a página no meio do voo encerra o voo na hora', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    clock.pause();
    fireEvent.click(cardLink(A1));
    await waitFor(() => expect(capa()?.style.visibility).toBe('hidden'));
    await new Promise((r) => setTimeout(r, 10));
    fireEvent.wheel(window);
    expect(copias()).toHaveLength(0);
    expect(capa()!.style.visibility).toBe('');
  });

  it('o card da busca (miniatura) também voa', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    clock.pause();
    fireEvent.click(screen.getByRole('link', { name: 'Resultado da busca' }));
    expect(copias()).toHaveLength(1);
  });

  it('no StrictMode (efeitos em dobro), uma cópia só e nada escondido no fim', async () => {
    stubMotionMedia();
    const { ui } = await setup({ strict: true });
    render(ui);
    clock.pause();
    fireEvent.click(cardLink(A1));
    await waitFor(() => expect(capa()?.style.visibility).toBe('hidden'));
    expect(copias()).toHaveLength(1);
    clock.fast(60);
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(capa()!.style.visibility).toBe('');
  });

  it('o voo não mexe no foco', async () => {
    stubMotionMedia();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const { ui } = await setup();
    render(ui);
    await idaCompleta();
    expect(focus).not.toHaveBeenCalled();
    focus.mockRestore();
  });
});

describe('Capa que voa — volta', () => {
  it('pelo link do artigo, de volta à lista de origem: a capa voa até o card', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    await idaCompleta();

    clock.pause();
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    expect(copias()).toHaveLength(1);
    expect(copias()[0].src).toContain('/media/capa-1.jpg');
    await waitFor(() =>
      expect(imagemDoCard('artigo-1')?.style.visibility).toBe('hidden'),
    );
    // Pousa na caixa da imagem do card clicado.
    await waitFor(() => expect(vooAtual()).toBeDefined());
    expect(vooAtual().vars).toMatchObject({
      x: 24,
      y: 100,
      width: 400,
      height: 225,
    });

    clock.fast(60);
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(imagemDoCard('artigo-1')!.style.visibility).toBe('');
  });

  it('a cópia pousa no card mesmo que ele ande durante o voo', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    await idaCompleta();

    clock.pause();
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    await waitFor(() => expect(vooAtual()).toBeDefined());
    // O card termina de assentar (fim da subida do hover): desce 3 px.
    tela.cardTop = 103;
    vooAtual().progress(1);
    expect(clock.gsap.getProperty(copias()[0], 'y')).toBe(103);
    expect(clock.gsap.getProperty(copias()[0], 'width')).toBe(400);
  });

  it('pelo botão voltar do navegador: a capa voa até o card', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    await idaCompleta();

    clock.pause();
    act(() => window.history.back());
    await waitFor(() => expect(copias()).toHaveLength(1));
    await waitFor(() =>
      expect(imagemDoCard('artigo-1')?.style.visibility).toBe('hidden'),
    );
    clock.fast(60);
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(imagemDoCard('artigo-1')!.style.visibility).toBe('');
  });

  it('indo para outra página (não a de origem): sem voo de volta', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    await idaCompleta();
    fireEvent.click(screen.getByRole('link', { name: 'Início' }));
    await screen.findByText('Página inicial');
    expect(copias()).toHaveLength(0);
  });

  it('card longe da tela na volta: a cópia esmaece e o card fica visível', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    await idaCompleta();

    tela.cardTop = 3000;
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    await waitFor(() => expect(imagemDoCard('artigo-1')).not.toBeNull());
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(imagemDoCard('artigo-1')!.style.visibility).toBe('');
  });

  it('com movimento reduzido na hora de voltar: sem voo', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    await idaCompleta();

    stubMotionMedia({ reducedMotion: true });
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    expect(copias()).toHaveLength(0);
    await waitFor(() => expect(imagemDoCard('artigo-1')).not.toBeNull());
    expect(imagemDoCard('artigo-1')!.style.visibility).toBe('');
  });

  it('artigo aberto direto (carga fria, sem clique no card): sem voo de volta', async () => {
    stubMotionMedia();
    window.history.replaceState({}, '', '/noticia/artigo-1');
    const { ui } = await setup();
    render(ui);
    await waitFor(() => expect(capa()).not.toBeNull());
    expect(copias()).toHaveLength(0);
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    expect(copias()).toHaveLength(0);
  });

  it('a lista que não chega a tempo: a cópia some sozinha e nada fica escondido', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    await idaCompleta();

    lista.demora = 5000;
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    expect(copias()).toHaveLength(1);
    await screen.findByText('Carregando lista');
    await waitFor(() => expect(copias()).toHaveLength(0));
  });

  it('o mesmo artigo em dois cards: a volta pousa no card que foi clicado', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    clock.fast(60);
    fireEvent.click(screen.getByRole('link', { name: 'Resultado da busca' }));
    await waitFor(() => expect(capa()).not.toBeNull());
    await waitFor(() => expect(copias()).toHaveLength(0));

    clock.pause();
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    const miniatura = () =>
      document.querySelector<HTMLImageElement>('.result-card__thumb img');
    await waitFor(() => expect(miniatura()?.style.visibility).toBe('hidden'));
    expect(imagemDoCard('artigo-1')!.style.visibility).toBe('');
    clock.fast(60);
    await waitFor(() => expect(copias()).toHaveLength(0));
    expect(miniatura()!.style.visibility).toBe('');
  });

  it('clicar de novo no card no meio da volta: uma cópia só, nada escondido', async () => {
    stubMotionMedia();
    const { ui } = await setup();
    render(ui);
    await idaCompleta();

    clock.pause();
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
    await waitFor(() =>
      expect(imagemDoCard('artigo-1')?.style.visibility).toBe('hidden'),
    );
    const img = imagemDoCard('artigo-1')!;
    await new Promise((r) => setTimeout(r, 10));
    fireEvent.click(cardLink(A1));
    expect(img.style.visibility).toBe('');
    expect(copias()).toHaveLength(1);
  });
});
