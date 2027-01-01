/**
 * O corpo da matéria na tela (ADR-061). A sintaxe e os erros estão em
 * `src/utils/__tests__/articleBody.test.ts`; aqui, o que cada comando vira.
 */
import { describe, expect, it, onTestFinished } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import videoCss from '@/components/ui/VideoEmbed.css?raw';
import { ArticleBody } from '../ArticleBody';

function show(body: string, preview = false) {
  const { container } = render(
    <MemoryRouter>
      <ArticleBody body={body} preview={preview} />
    </MemoryRouter>,
  );
  return container;
}

const video = (url: string, caption = '') =>
  `\\begin{video}\n\\url{${url}}\n${caption && `\\caption{${caption}}\n`}\\end{video}`;

describe('ArticleBody: texto', () => {
  it('títulos, negrito e itálico', () => {
    show(
      'Um \\textbf{forte} e \\textit{suave}.\n\n\\section{Seção}\n\n\\subsection{Parte}',
    );
    expect(screen.getByText('forte').tagName).toBe('STRONG');
    expect(screen.getByText('suave').tagName).toBe('EM');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Seção' }),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Parte' }),
    ).toBeVisible();
  });

  it('o que parece HTML continua texto', () => {
    const body = '<img src=x onerror=alert(1)> \\textbf{<script>1</script>}';
    const container = show(body);
    expect(container.querySelector('img, script')).toBeNull();
    expect(container).toHaveTextContent('<img src=x onerror=alert(1)>');
  });

  it('o markdown antigo é texto comum', () => {
    const container = show('## Não é título\n\n> Não é citação');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.querySelector('blockquote')).toBeNull();
  });
});

describe('ArticleBody: capitular', () => {
  const cap = (body: string) =>
    show(body).querySelector('.article-dropcap')?.textContent;

  it.each([
    ['texto comum', 'Olá, mundo.', 'O'],
    ['negrito', '\\textbf{Ébano} e marfim.', 'É'],
    ['itálico dentro de negrito', '\\textbf{\\textit{Xis} e ípsilon}', 'X'],
    ['link', '\\href{https://exemplo.com}{Zelo} e cuidado.', 'Z'],
    ['emoji', '🎬 em cartaz', '🎬'],
  ])('primeiro parágrafo que começa por %s', (_, body, letter) => {
    expect(cap(body)).toBe(letter);
  });

  it('não muda o texto', () => {
    expect(show('\\textbf{Ébano} e marfim.')).toHaveTextContent(
      /^Ébano e marfim\.$/,
    );
  });

  it('só no primeiro bloco, e só se ele for um parágrafo', () => {
    expect(
      show('Um.\n\nDois.').querySelectorAll('.article-dropcap'),
    ).toHaveLength(1);
    expect(cap('\\section{Título}\n\nUm.')).toBeUndefined();
    expect(cap('\\begin{quote}\nFala.\n\\end{quote}')).toBeUndefined();
    expect(cap('\\textbf{sem fechar')).toBeUndefined();
  });
});

describe('ArticleBody: citação', () => {
  it('a autoria é a que o texto diz', () => {
    const container = show(
      '\\begin{quote}[Maria \\textit{Silva}]\nUm.\n\nDois.\n\\end{quote}',
    );
    const quote = container.querySelector('blockquote')!;
    expect([...quote.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      'Um.',
      'Dois.',
    ]);
    expect(quote.querySelector('cite')).toHaveTextContent(/^— Maria Silva$/);
  });

  it('sem autoria, ninguém assina', () => {
    const quote = show('\\begin{quote}\nFala.\n\\end{quote}');
    expect(quote.querySelector('blockquote')).toHaveTextContent(/^Fala\.$/);
    expect(quote.querySelector('cite')).toBeNull();
  });
});

describe('ArticleBody: links', () => {
  const body =
    'A \\tag{música}{música}, a \\artigo{ação-e-reação}{matéria} e o \\href{https://exemplo.com/a?b=1}{site}.';

  it('categoria e matéria abrem no próprio site', () => {
    show(body);
    const tag = screen.getByRole('link', { name: 'música' });
    expect(tag).toHaveAttribute('href', '/noticias?categoria=música');
    expect(tag).not.toHaveAttribute('target');
    expect(screen.getByRole('link', { name: 'matéria' })).toHaveAttribute(
      'href',
      '/noticia/ação-e-reação',
    );
  });

  it('endereço de fora abre em outra aba, sem acesso à página', () => {
    show(body);
    const link = screen.getByRole('link', {
      name: 'site (abre em outra aba)',
    });
    expect(link).toHaveAttribute('href', 'https://exemplo.com/a?b=1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('na prévia, nenhum link tira o autor do formulário', () => {
    show(body, true);
    for (const link of screen.getAllByRole('link')) {
      expect(link).toHaveAttribute('target', '_blank');
    }
  });

  it('`javascript:` nunca vira link', () => {
    for (const preview of [false, true]) {
      const container = show('\\href{javascript:alert(1)}{clique}', preview);
      expect(container.querySelector('a')).toBeNull();
    }
  });
});

describe('ArticleBody: vídeo', () => {
  const play = () => screen.getByRole('button', { name: 'Assistir ao vídeo' });

  it('antes do clique, nada é pedido a outro site', () => {
    const container = show(
      `${video('https://youtu.be/aqz-KE-bpKQ')}\n\n${video('https://vimeo.com/1084537')}`,
    );
    expect(container.querySelectorAll('[src], [srcset], link')).toHaveLength(0);
    // A capa diz de onde o vídeo virá.
    expect(screen.getByText('Vídeo do YouTube')).toBeVisible();
    expect(screen.getByText('Vídeo do Vimeo')).toBeVisible();
  });

  it('o clique abre o player e leva o foco para ele', async () => {
    show(
      video('https://youtu.be/aqz-KE-bpKQ?t=9', 'O \\textbf{coelho} acorda'),
    );
    expect(play()).toHaveAccessibleDescription('O coelho acorda');
    await userEvent.click(play());
    const player = screen.getByTitle('Vídeo do YouTube: O coelho acorda');
    expect(player).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?autoplay=1',
    );
    await waitFor(() => expect(player).toHaveFocus());
    // A legenda continua embaixo.
    expect(screen.getByText('coelho')).toBeVisible();
  });

  it('o Vimeo abre no player dele, sem rastreio', async () => {
    show(video('https://vimeo.com/1084537'));
    await userEvent.click(play());
    expect(screen.getByTitle('Vídeo do Vimeo')).toHaveAttribute(
      'src',
      'https://player.vimeo.com/video/1084537?autoplay=1&dnt=1',
    );
  });

  it('trocar o vídeo volta à capa: o clique valeu para o outro', async () => {
    const at = (url: string) => (
      <MemoryRouter>
        <ArticleBody body={video(url)} />
      </MemoryRouter>
    );
    const { rerender } = render(at('https://vimeo.com/1084537'));
    await userEvent.click(play());
    rerender(at('https://youtu.be/aqz-KE-bpKQ'));
    expect(play()).toBeVisible();
    expect(screen.queryByTitle(/^Vídeo do/)).toBeNull();
  });

  it('com o vídeo aberto, o botão do VLibras sai de cima dele', async () => {
    const selector = /^\s*(\S.*#vlibras-access-wrapper) \{/m.exec(
      videoCss,
    )?.[1];
    const button = document.createElement('div');
    button.id = 'vlibras-access-wrapper';
    document.body.append(button);
    onTestFinished(() => button.remove());

    show(video('https://vimeo.com/1084537'));
    expect(button.matches(selector!)).toBe(false);
    await userEvent.click(play());
    expect(button.matches(selector!)).toBe(true);
  });
});

describe('ArticleBody: foto', () => {
  const photos = [
    {
      name: 'palco.jpg',
      url: '/media/photos/a.webp',
      width: 1600,
      height: 900,
    },
  ];
  const figure = (name: string) =>
    `\\begin{figure}\n\\image{${name}}\n\\caption{O \\textit{palco}. Foto: Agência}\n\\end{figure}`;
  const showPhotos = (body: string, preview = false) =>
    render(
      <MemoryRouter>
        <ArticleBody body={body} photos={photos} preview={preview} />
      </MemoryRouter>,
    ).container;

  it('mostra a foto da biblioteca com a legenda, sem pular a página', () => {
    const container = showPhotos(figure('palco.jpg'));
    const image = screen.getByRole('img', { name: 'O palco. Foto: Agência' });
    expect(image).toHaveAttribute('src', '/media/photos/a.webp');
    // O espaço fica reservado, e a foto só carrega quando chega perto da tela.
    expect(image).toHaveAttribute('width', '1600');
    expect(image).toHaveAttribute('height', '900');
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(container.querySelector('figcaption')).toHaveTextContent(
      'O palco. Foto: Agência',
    );
    expect(container.querySelector('figcaption em')).toHaveTextContent('palco');
  });

  it('foto que não está na biblioteca vira trecho com erro na prévia', () => {
    const container = showPhotos(figure('outra.jpg'), true);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('mark')).toHaveTextContent('outra.jpg');
  });
});

describe('ArticleBody: trecho com erro', () => {
  const body =
    'Antes.\n\nUm \\negrito{comando} errado.\n\n\\begin{video}\nDepois.';

  it('a prévia marca o trecho e mostra o resto', () => {
    const container = show(body, true);
    const marks = [...container.querySelectorAll('mark')];
    expect(marks.length).toBeGreaterThanOrEqual(2);
    expect(marks[0].textContent).toContain('\\negrito');
    expect(container).toHaveTextContent('Antes.');
    expect(container).toHaveTextContent('errado.');
  });

  it('na matéria, o trecho aparece como texto, sem marca', () => {
    const container = show(body);
    expect(container.querySelector('mark')).toBeNull();
    expect(container).toHaveTextContent('\\negrito');
  });

  it('corpo vazio não desenha nada', () => {
    const container = show('');
    expect(within(container).queryByText(/./)).toBeNull();
  });
});
