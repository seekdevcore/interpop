/**
 * Página Sobre (fatia 6 do site, F5): as seis seções do protótipo aprovado,
 * as duas fotos e o vídeo, que só fala com o YouTube depois do clique.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { fakeAuth } from '@/test/auth';
import { About } from '..';
import videoCss from '@/components/ui/VideoEmbed.css?raw';
import { VIDEO } from '../video';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));

beforeEach(() => vi.mocked(useAuth).mockReturnValue(fakeAuth({ user: null })));
afterEach(() => vi.clearAllMocks());

function show() {
  render(
    <MemoryRouter initialEntries={['/sobre']}>
      <About />
    </MemoryRouter>,
  );
  return screen.getByRole('main');
}

describe('Sobre: seções', () => {
  it('um h1, um h2 por seção e h3 nas editorias, na ordem aprovada', () => {
    const main = show();
    const outline = within(main)
      .getAllByRole('heading')
      .map((h) => `${h.tagName} ${h.textContent}`);
    expect(outline).toEqual([
      'H1 Cultura pop como arena geopolítica.',
      'H2 O entretenimento nunca é apenas entretenimento.',
      'H2 Nossos pilares editoriais',
      'H3 Música',
      'H3 Moda',
      'H3 Cinema',
      'H3 Literatura',
      'H3 Cultura Digital',
      'H2 Para entender soft power',
      'H2 Rigor acadêmico, linguagem acessível.',
      'H2 Ajude a ampliar essa conversa.',
    ]);
  });

  it('"Entenda o projeto" leva à seção "Por que existimos"', () => {
    const main = show();
    const link = within(main).getByRole('link', { name: 'Entenda o projeto' });
    const [path, id] = link.getAttribute('href')!.split('#');
    expect(path).toBe('/sobre');
    expect(document.getElementById(id)).toContainElement(
      within(main).getByText('Por que existimos'),
    );
  });

  it('"Como trabalhamos" traz Pesquisa, Conexão e Clareza, em lista', () => {
    const main = show();
    const steps = within(main)
      .getAllByRole('listitem')
      .map((li) => li.querySelector('strong')?.textContent);
    expect(steps).toEqual(['Pesquisa', 'Conexão', 'Clareza']);
  });

  it('a última seção leva só ao e-mail da redação', () => {
    const main = show();
    expect(
      within(main).getByRole('link', { name: 'Falar com a redação' }),
    ).toHaveAttribute('href', 'mailto:interpop.cc@gmail.com?subject=Contato');
    // A faixa da newsletter, com o campo de e-mail, vem logo abaixo: outro
    // convite aqui seria repetido (decisão do Gabriel, 31/12).
    expect(
      within(main).queryByRole('link', { name: 'Assinar newsletter' }),
    ).not.toBeInTheDocument();
    expect(main).not.toHaveTextContent(/caixa de entrada/);
  });
});

describe('Sobre: fotos', () => {
  const photo = (alt: RegExp) => {
    show();
    return screen.getByRole<HTMLImageElement>('img', { name: alt });
  };

  it.each([
    ['abertura', /Mesa de pesquisa com jornais/],
    ['Como trabalhamos', /Público diante de um palco/],
  ])('%s: AVIF e WEBP, tamanho reservado e legenda', (_, alt) => {
    const img = photo(alt);
    const avif = img.closest('picture')!.querySelector('source')!;
    expect(avif.type).toBe('image/avif');
    for (const [srcset, ext] of [
      [avif.srcset, 'avif'],
      [img.srcset, 'webp'],
    ]) {
      const list = srcset.split(',').map((s) => s.trim().split(' '));
      expect(list.map(([, width]) => width)).toEqual([
        '800w',
        '1200w',
        '1536w',
      ]);
      for (const [url] of list) expect(url).toMatch(new RegExp(`\\.${ext}$`));
    }
    expect(avif.sizes).toBe(img.sizes);
    expect(img.sizes).not.toBe('');
    expect([img.width, img.height]).toEqual([1536, 1024]);
    expect(
      within(img.closest('figure')!).getByText('Ilustração gerada por IA')
        .tagName,
    ).toBe('FIGCAPTION');
  });

  it('a da abertura carrega na frente; a outra, só quando chega perto', () => {
    const hero = photo(/Mesa de pesquisa/);
    expect(hero).toHaveAttribute('fetchpriority', 'high');
    expect(hero).not.toHaveAttribute('loading');
    const stage = screen.getByRole('img', { name: /Público diante/ });
    expect(stage).toHaveAttribute('loading', 'lazy');
    expect(stage).not.toHaveAttribute('fetchpriority');
  });
});

describe('Sobre: vídeo', () => {
  const play = () => screen.getByRole('button', { name: 'Assistir ao vídeo' });

  it('antes do clique, nada é pedido ao YouTube', () => {
    show();
    expect(play()).toBeInTheDocument();
    expect(document.querySelector('iframe')).toBeNull();
    // Capa, script ou pré-conexão já entregariam o endereço de quem só lê.
    const asked = [...document.querySelectorAll('[src], [srcset], link')]
      .map((el) => el.outerHTML)
      .filter((html) => /youtube|ytimg|googlevideo/.test(html));
    expect(asked).toEqual([]);
  });

  it('o clique abre o player sem cookies e leva o foco para ele', async () => {
    show();
    await userEvent.click(play());
    const player = screen.getByTitle(
      `Para entender soft power: ${VIDEO.title}, do canal ${VIDEO.channel}`,
    );
    const src = new URL(player.getAttribute('src')!);
    expect(src.origin).toBe('https://www.youtube-nocookie.com');
    expect(src.pathname).toBe(`/embed/${VIDEO.id}`);
    // Quem clicou já pediu o vídeo: não precisa clicar de novo no player.
    expect(src.searchParams.get('autoplay')).toBe('1');
    expect(
      screen.queryByRole('button', { name: 'Assistir ao vídeo' }),
    ).toBeNull();
    // O botão com o foco sumiu.
    await waitFor(() => expect(player).toHaveFocus());
  });

  it('com o vídeo aberto, o botão do VLibras sai de cima dele', async () => {
    // O CSS alcança o botão pelo id que o script do VLibras cria. O jsdom não
    // aplica a folha importada, então o teste confere quando o seletor pega.
    const selector = /^\s*(\S.*#vlibras-access-wrapper) \{/m.exec(
      videoCss,
    )?.[1];
    const button = document.createElement('div');
    button.id = 'vlibras-access-wrapper';
    document.body.append(button);
    onTestFinished(() => button.remove());

    show();
    expect(button.matches(selector!)).toBe(false);
    await userEvent.click(play());
    expect(button.matches(selector!)).toBe(true);
  });

  it('o crédito cita o vídeo e leva ao canal', () => {
    const main = show();
    const link = within(main).getByRole('link', { name: /^TED/ });
    expect(link).toHaveAttribute('href', VIDEO.channelUrl);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAccessibleName('TED (abre em outra aba)');
    expect(link.closest('p')).toHaveTextContent(
      `“${VIDEO.title}”, do canal TED no YouTube.`,
    );
  });
});
