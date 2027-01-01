/**
 * Página /newsletter (Fatia 1 da réplica animada; desenho novo na Fatia 8b do
 * site, decisão F6).
 *
 * Os textos só prometem o que o resumo de sexta traz (ADR-059), e o "Exemplo
 * de edição" mostra artigos reais do site.
 *
 * Regressão coberta: o "Assinar" era `primary` (#19144c) dentro do cartão
 * do formulário, que tem o mesmo #19144c de fundo. O botão sumia (1:1).
 * Agora usa a variante `inverse`, a mesma do "Inscreva-se" do rodapé.
 *
 * As cores são medidas no Chromium e ficam no report; o jsdom não calcula
 * contraste.
 */
import type { ReactNode } from 'react';
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import articleService, { type ApiArticle } from '@/services/articleService';
import newsletterService from '@/services/newsletterService';
import { makeArticle } from '@/test/articles';
import { gsapClock, stubMotionMedia, unstubMotionMedia } from '@/test/motion';
import { Newsletter } from '../Newsletter';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

vi.mock('@/services/newsletterService', () => ({
  default: { subscribe: vi.fn(), unsubscribe: vi.fn() },
}));
vi.mock('@/services/articleService', () => ({
  default: { list: vi.fn() },
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

const subscribe = vi.mocked(newsletterService.subscribe);
const list = vi.mocked(articleService.list);

function answerArticles(results: ApiArticle[]) {
  list.mockResolvedValue({
    data: { results, count: results.length },
  } as Awaited<ReturnType<typeof articleService.list>>);
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <Newsletter />
    </MemoryRouter>,
  );

beforeEach(() => {
  list.mockReset();
  answerArticles([1, 2, 3].map((n) => makeArticle(n)));
});

describe('Newsletter — textos aprovados (F6)', () => {
  it('abre com o título, a promessa semanal e os dois selos', () => {
    const { container } = renderPage();
    expect(screen.getByText('Newsletter semanal')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Cultura, poder e contexto na sua caixa de entrada.',
    );
    expect(container).toHaveTextContent(
      'Uma vez por semana, as análises que publicamos sobre o que a cultura pop revela de política, economia e relações internacionais.',
    );
    const seals = screen.getByRole('list', { name: 'Como funciona' });
    expect(
      within(seals)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['1 edição por semana', 'Cancele quando quiser']);
  });

  it('o cartão diz o dia, a janela e que semana vazia não gera e-mail', () => {
    const { container } = renderPage();
    expect(screen.getByText('Entre para a lista')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Receba a próxima edição.' }),
    ).toBeInTheDocument();
    expect(container).toHaveTextContent(
      'Sai às sextas, com os artigos dos últimos 7 dias. Em semana sem artigo novo, nenhum e-mail sai.',
    );
    // O dia entra em um lugar só.
    expect(container.textContent!.match(/sexta/gi)).toHaveLength(1);
    expect(container).toHaveTextContent(
      'o link de cancelamento vai em cada edição',
    );
  });

  it('"e-mail" não se parte no hífen em nenhum texto da página', async () => {
    const whole = (container: HTMLElement) =>
      [...container.querySelectorAll('p')].filter((p) =>
        /e-mail/.test(p.textContent ?? ''),
      );
    const check = (container: HTMLElement, total: number) => {
      const texts = whole(container);
      expect(texts).toHaveLength(total);
      for (const p of texts) {
        expect(p.querySelector('.newsletter-page__nowrap')).toHaveTextContent(
          /^e-mail$/,
        );
      }
    };

    const { container } = renderPage();
    check(container, 2);

    subscribe.mockResolvedValue({
      data: { detail: 'Inscrição realizada com sucesso!' },
    } as Awaited<ReturnType<typeof newsletterService.subscribe>>);
    fireEvent.change(screen.getByLabelText('Seu e-mail'), {
      target: { value: 'leitora@exemplo.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Assinar' }));
    await screen.findByText(/boas-vindas em instantes/, undefined, {
      timeout: 4000,
    });
    check(container, 2);
  });

  it('"O que chega até você" tem os dois itens que o e-mail cumpre', () => {
    renderPage();
    const section = screen
      .getByRole('heading', { name: /Menos ruído\.\s*Mais contexto\./ })
      .closest('section')!;
    expect(section).toHaveTextContent('O que chega até você');
    const items = within(section).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(
      /As análises da semana.*Título, resumo e link de cada artigo publicado nos últimos 7 dias\./,
    );
    expect(items[1]).toHaveTextContent(
      /Direto ao ponto.*Uma edição semanal, sem promoções, clickbait ou excesso de notificações\./,
    );
  });

  it('segue a ordem aprovada', async () => {
    renderPage();
    await screen.findByRole('link', { name: /Título do artigo 1/ });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Cultura, poder e contexto na sua caixa de entrada.',
      'Receba a próxima edição.',
      'Menos ruído.Mais contexto.',
      'As análises da semana',
    ]);
  });

  it.each([
    /recomenda/i,
    /curadoria/i,
    /5 minutos/i,
    /o que acompanhar/i,
    /refer[êe]ncias/i,
    /livros|filmes/i,
  ])('não promete o que o e-mail não traz: %s', async (gone) => {
    const { container } = renderPage();
    await screen.findByRole('link', { name: /Título do artigo 1/ });
    expect(container).not.toHaveTextContent(gone);
  });
});

describe('Newsletter — exemplo de edição', () => {
  const section = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('.newsletter-page__preview');

  it('mostra os três artigos publicados mais recentes, cada um com link', async () => {
    answerArticles([1, 2, 3, 4, 5].map((n) => makeArticle(n)));
    renderPage();

    const region = await screen.findByRole('region', {
      name: 'As análises da semana',
    });
    expect(region).toHaveTextContent('Exemplo de edição');
    const links = within(region).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual([
      'Título do artigo 1',
      'Título do artigo 2',
      'Título do artigo 3',
    ]);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/noticia/artigo-1',
      '/noticia/artigo-2',
      '/noticia/artigo-3',
    ]);
    // Sem o filtro, a equipe logada veria rascunhos no exemplo.
    expect(list).toHaveBeenCalledExactlyOnceWith({ status: 'published' });
  });

  it('diz que a lista é dos mais recentes, que podem ter mais de 7 dias', async () => {
    renderPage();
    expect(
      await screen.findByRole('list', {
        name: 'Os artigos mais recentes do site',
      }),
    ).toBeInTheDocument();
  });

  it('com menos de três artigos, mostra os que há', async () => {
    answerArticles([makeArticle(1)]);
    renderPage();
    const region = await screen.findByRole('region', {
      name: 'As análises da semana',
    });
    expect(within(region).getAllByRole('listitem')).toHaveLength(1);
  });

  it('sem nenhum artigo, a seção não aparece', async () => {
    answerArticles([]);
    const { container } = renderPage();
    await waitFor(() => expect(section(container)).toBeNull());
    expect(container).not.toHaveTextContent('Exemplo de edição');
  });

  it('se a busca falha, a seção não aparece e a inscrição continua', async () => {
    list.mockRejectedValue(new Error('rede'));
    const { container } = renderPage();
    await waitFor(() => expect(section(container)).toBeNull());
    expect(container).not.toHaveTextContent('Exemplo de edição');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Assinar' })).toBeEnabled();
  });

  it('enquanto carrega, guarda o lugar de três linhas sem mostrar nada', () => {
    list.mockReturnValue(new Promise(() => {}));
    const { container } = renderPage();
    const waiting = section(container)!;
    expect(waiting).not.toBeVisible();
    expect(waiting.querySelectorAll('li')).toHaveLength(3);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('Newsletter — formulário', () => {
  beforeEach(() => {
    subscribe.mockReset();
  });

  it('o "Assinar" usa a variante clara sobre o cartão azul-marinho', () => {
    renderPage();
    const btn = screen.getByRole('button', { name: 'Assinar' });
    expect(btn).toHaveClass('btn--inverse');
    expect(btn).not.toHaveClass('btn--primary');
  });

  it('enquanto envia, o botão diz "Inscrevendo…", fica desabilitado e mantém a variante', async () => {
    const user = userEvent.setup();
    subscribe.mockReturnValue(new Promise(() => {}));
    renderPage();

    await user.type(screen.getByLabelText('Seu e-mail'), 'leitor@exemplo.com');
    await user.click(screen.getByRole('button', { name: 'Assinar' }));

    const btn = screen.getByRole('button', { name: 'Inscrevendo…' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveClass('btn--inverse');
  });

  it('se a inscrição falha, o erro aparece e fica ligado ao campo', async () => {
    const user = userEvent.setup();
    // Formato do DRF para erro de campo (400).
    subscribe.mockRejectedValue({
      response: {
        status: 400,
        data: { email: ['Insira um endereço de email válido.'] },
      },
    });
    renderPage();

    await user.type(screen.getByLabelText('Seu e-mail'), 'leitor@exemplo.com');
    await user.click(screen.getByRole('button', { name: 'Assinar' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Insira um endereço de email válido.');
    expect(screen.getByLabelText('Seu e-mail')).toHaveAttribute(
      'aria-describedby',
      alert.id,
    );
    expect(screen.getByRole('button', { name: 'Assinar' })).toHaveClass(
      'btn--inverse',
    );
  });

  it('não tem violações de acessibilidade (axe)', async () => {
    const { container } = renderPage();
    expect(await axe(container)).toHaveNoViolations();
  });
});

/*
 * Fatia 6a (ADR-050): ímã leve (só mouse, sem cobrir o campo) e
 * carregando → ✓. Com movimento, a mensagem de sucesso só aparece depois
 * do ✓. O jsdom não calcula layout: todos os retângulos são zero, então o
 * centro do botão fica em (0, 0). O retângulo também não acompanha o
 * deslocamento; o código desconta o deslocamento atual (no navegador o
 * retângulo já o inclui), então depois de puxar 17,5px o centro "de
 * repouso" visto aqui é −17,5.
 */
describe('Newsletter — com movimento', () => {
  let clock: Awaited<ReturnType<typeof gsapClock>>;
  beforeEach(async () => {
    subscribe.mockReset();
    stubMotionMedia();
    clock = await gsapClock();
    clock.fast();
  });
  afterEach(() => {
    clock.reset();
    unstubMotionMedia();
  });

  it('o ímã puxa o "Assinar" no máximo 18px e solta sobre o campo', async () => {
    const { container } = renderPage();
    const form = container.querySelector('form')!;
    const btn = screen.getByRole('button', { name: 'Assinar' });
    const input = screen.getByLabelText('Seu e-mail');

    fireEvent.pointerMove(form, { pointerType: 'mouse', clientX: 50 });
    await waitFor(() =>
      expect(clock.gsap.getProperty(btn, 'x')).toBeCloseTo(17.5, 1),
    );
    // 60 + 17,5 = 77,5 do centro, dentro do alcance; 77,5 × 0,35 = 27 → teto 18
    fireEvent.pointerMove(form, { pointerType: 'mouse', clientX: 60 });
    await waitFor(() =>
      expect(clock.gsap.getProperty(btn, 'x')).toBeCloseTo(18, 1),
    );
    fireEvent.pointerMove(input, { pointerType: 'mouse', clientX: 100 });
    await waitFor(() =>
      expect(clock.gsap.getProperty(btn, 'x')).toBeCloseTo(0, 1),
    );
  });

  it('o ímã não age no toque', async () => {
    const { container } = renderPage();
    const form = container.querySelector('form')!;
    const btn = screen.getByRole('button', { name: 'Assinar' });
    fireEvent.pointerMove(form, { pointerType: 'touch', clientX: 50 });
    await new Promise((r) => setTimeout(r, 30));
    expect(clock.gsap.getProperty(btn, 'x')).toBe(0);
  });

  it('mostra o ✓ e só depois a mensagem de sucesso', async () => {
    const user = userEvent.setup();
    subscribe.mockResolvedValue({
      data: { detail: 'Inscrição confirmada.' },
    } as Awaited<ReturnType<typeof newsletterService.subscribe>>);
    renderPage();

    await user.type(screen.getByLabelText('Seu e-mail'), 'leitor@exemplo.com');
    clock.pause();
    await user.click(screen.getByRole('button', { name: 'Assinar' }));
    await waitFor(() => expect(subscribe).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(
      screen.getByRole('button', { name: 'Inscrevendo…' }),
    ).toHaveAttribute('data-feedback');
    expect(screen.queryByText('Inscrição confirmada.')).not.toBeInTheDocument();

    clock.fast();
    expect(
      await screen.findByText('Inscrição confirmada.'),
    ).toBeInTheDocument();
  });
});

/*
 * O "Assinar" some junto com o formulário: sem isto o foco cairia no início
 * da página. O título focado já é lido, então o cartão não é `status`
 * (seria lido duas vezes).
 */
describe('Newsletter — foco na confirmação', () => {
  beforeEach(() => {
    subscribe.mockReset();
    stubMotionMedia({ reducedMotion: true });
  });
  afterEach(() => {
    unstubMotionMedia();
  });

  it('leva o foco ao título da confirmação, que descreve o próximo passo', async () => {
    const user = userEvent.setup();
    subscribe.mockResolvedValue({
      data: { detail: 'Inscrição realizada com sucesso!' },
    } as Awaited<ReturnType<typeof newsletterService.subscribe>>);
    const { container } = renderPage();
    await user.type(
      screen.getByLabelText('Seu e-mail'),
      'leitor@exemplo.com{Enter}',
    );

    const title = await screen.findByRole('heading', {
      name: 'Inscrição realizada com sucesso!',
    });
    await waitFor(() => expect(title).toHaveFocus());
    expect(title).toHaveAttribute('tabindex', '-1');
    expect(title).toHaveClass('rise-title');
    expect(title).toHaveAccessibleDescription(/e-mail de boas-vindas/);
    expect(title.closest('[role="status"], [aria-live]')).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('abrir a página não mexe no foco', () => {
    renderPage();
    expect(document.body).toHaveFocus();
  });
});
