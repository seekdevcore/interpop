/** A Biblioteca de mídia da matéria: fotos para o `\image` (P6, ADR-062). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import articleService from '@/services/articleService';
import { readDraftCopy, writeDraftCopy } from '@/utils/draftCopy';
import { photoName } from '../usePhotos';
import {
  article,
  BODY,
  button,
  field,
  fillForm,
  openArticle,
  openEditor,
  pickCover,
  refusal,
  resetEditor,
  TITLE,
  type,
  typeBody,
} from './editor';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/articleService', () => ({
  default: {
    getCachedCategories: vi.fn(),
    get: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

const user = userEvent.setup();
const update = vi.mocked(articleService.update);

const saved = (name: string, id = name) => ({
  id,
  name,
  url: `https://example.com/${name}`,
  width: 1600,
  height: 900,
});
const file = (name: string, fileType = 'image/jpeg', bytes = 1) => {
  const made = new File(['x'], name, { type: fileType });
  Object.defineProperty(made, 'size', { value: bytes });
  return made;
};
const figure = (name: string) =>
  `\\begin{figure}\n\\image{${name}}\n\\caption{Palco aceso.}\n\\end{figure}`;

const library = () =>
  screen.getByRole('group', { name: 'Biblioteca de mídia' });
const names = () =>
  within(library())
    .queryAllByRole('listitem')
    .map((item) => item.querySelector('code')?.textContent)
    .filter(Boolean);
const addPhotos = (...files: File[]) =>
  fireEvent.change(field('Selecionar fotos do dispositivo'), {
    target: { files },
  });
const remove = (name: string) => user.click(button(`Remover ${name}`));
const preview = () =>
  screen.getByRole('complementary', { name: 'Pré-visualização do artigo' });
const bodyErrors = () => screen.queryByRole('region', { name: /^Corrija/ });

/** Como o servidor: devolve a biblioteca depois de tirar e pôr. */
function acceptPhotos(before: ReturnType<typeof saved>[] = [], fields = {}) {
  let photos = before;
  const save = (sent: { new_photos?: File[]; removed_photos?: string[] }) => {
    photos = [
      ...photos.filter(({ id }) => !sent.removed_photos?.includes(id)),
      ...(sent.new_photos ?? []).map(({ name }) => saved(name)),
    ];
    return { data: { ...article(), ...sent, ...fields, photos } } as never;
  };
  update.mockImplementation((async (_slug: string, sent: object) =>
    save(sent)) as never);
  vi.mocked(articleService.create).mockImplementation((async (sent: object) =>
    save(sent)) as never);
}

beforeEach(resetEditor);

describe('O nome da foto', () => {
  it.each([
    ['palco.jpg', 'palco.jpg'],
    ['foto do show (1).png', 'foto do show (1).png'],
    ['a{b}\\c&d.jpg', 'a-b--c-d.jpg'],
    // O Mac separa a letra do acento; o teclado de quem digita, não.
    ['Cafe\u0301.jpg', 'Café.jpg'],
    [`${'n'.repeat(120)}.jpeg`, `${'n'.repeat(95)}.jpeg`],
  ])('%s vira %s', (given, expected) => {
    expect(photoName(given, new Set())).toBe(expected);
  });

  it('repetido ganha número, antes da extensão e sem passar do limite', () => {
    expect(photoName('a.jpg', new Set(['a.jpg']))).toBe('a-2.jpg');
    expect(photoName('a.jpg', new Set(['a.jpg', 'a-2.jpg']))).toBe('a-3.jpg');
    const long = `${'n'.repeat(96)}.jpg`;
    expect(photoName(long, new Set([long]))).toBe(`${'n'.repeat(94)}-2.jpg`);
  });
});

describe('A biblioteca', () => {
  it('fica nos metadados, com a contagem e o limite', async () => {
    openEditor();
    expect(library()).toHaveTextContent(
      'Arquivos disponíveis para inserir no corpo do artigo.',
    );
    expect(library()).toHaveTextContent('0 arquivos');
    expect(button(/^Adicionar fotos/)).toHaveTextContent('0/5 adicionadas');

    addPhotos(file('palco.jpg'), file('plateia.webp', 'image/webp'));
    expect(names()).toEqual(['palco.jpg', 'plateia.webp']);
    expect(library()).toHaveTextContent('2 arquivos');
    expect(button(/^Adicionar fotos/)).toHaveTextContent('2/5 adicionadas');

    await remove('palco.jpg');
    expect(names()).toEqual(['plateia.webp']);
    expect(library()).toHaveTextContent('1 arquivo');
    expect(library()).toHaveFocus();
  });

  it('mostra as que a matéria já tem', async () => {
    await openArticle({ photos: [saved('palco.jpg')] });
    expect(names()).toEqual(['palco.jpg']);
  });

  it('com cinco, o botão sai e o foco não se perde', async () => {
    await openArticle({
      photos: ['1.jpg', '2.jpg', '3.jpg', '4.jpg'].map((name) => saved(name)),
    });
    addPhotos(file('5.jpg'), file('6.jpg'), file('7.jpg'));
    expect(names()).toEqual(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg']);
    expect(within(library()).getByRole('alert')).toHaveTextContent(
      'A matéria aceita até 5 fotos, sem contar a capa. Ficaram de fora: “6.jpg”, “7.jpg”.',
    );
    expect(
      screen.queryByRole('button', { name: /^Adicionar fotos/ }),
    ).toBeNull();
    expect(library()).toHaveFocus();

    await remove('1.jpg');
    expect(within(library()).queryByRole('alert')).toBeNull();
    expect(button(/^Adicionar fotos/)).toHaveTextContent('4/5 adicionadas');
  });

  it('recusa o que o servidor recusaria, e aceita o resto', () => {
    openEditor();
    addPhotos(
      file('anima.gif', 'image/gif'),
      file('grande.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1),
      file('palco.jpg'),
    );
    expect(names()).toEqual(['palco.jpg']);
    const alert = within(library()).getByRole('alert');
    expect(alert).toHaveTextContent(
      '“anima.gif”: envie uma imagem JPG, PNG ou WebP.',
    );
    expect(alert).toHaveTextContent(
      '“grande.jpg”: imagem grande demais. O máximo é 10 MB.',
    );
  });

  it('aceita arquivo arrastado até o botão', () => {
    openEditor();
    fireEvent.drop(button(/^Adicionar fotos/), {
      dataTransfer: { files: [file('palco.jpg')] },
    });
    expect(names()).toEqual(['palco.jpg']);
  });

  it('é uma parada só do Tab: o seletor de arquivo não aparece na tela', () => {
    openEditor();
    expect(field('Selecionar fotos do dispositivo')).toHaveAttribute(
      'tabindex',
      '-1',
    );
  });

  it('não tem problema de acessibilidade, com foto e com aviso', async () => {
    const { container } = await openArticle({ photos: [saved('palco.jpg')] });
    addPhotos(file('anima.gif', 'image/gif'));
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('A foto no corpo', () => {
  it('aparece na prévia assim que entra, e faz falta quando sai', async () => {
    openEditor();
    type(BODY, figure('palco.jpg'));
    expect(
      await within(
        await screen.findByRole('region', { name: /^Corrija/ }),
      ).findByText(/“palco.jpg” não está na biblioteca de mídia/),
    ).toBeVisible();

    addPhotos(file('palco.jpg'));
    expect(bodyErrors()).toBeNull();
    expect(
      within(preview()).getByRole('img', { name: 'Palco aceso.' }),
    ).toHaveAttribute('src', 'blob:palco.jpg');

    await remove('palco.jpg');
    expect(bodyErrors()).toBeInTheDocument();
  });

  it('no ar, tirar a foto em uso impede de salvar', async () => {
    await openArticle({
      body: figure('palco.jpg'),
      photos: [saved('palco.jpg'), saved('solta.jpg')],
    });
    await remove('solta.jpg');
    expect(bodyErrors()).toBeNull();
    await remove('palco.jpg');
    expect(bodyErrors()).toBeInTheDocument();
    await user.click(button('Salvar alterações'));
    expect(update).not.toHaveBeenCalled();
  });

  it('\\image{ oferece as fotos da biblioteca e fecha o comando', async () => {
    openEditor();
    typeBody('\\image{|');
    const empty = await screen.findByText(
      'Adicione o arquivo na seção de metadados.',
    );
    expect(empty).toBeVisible();

    addPhotos(file('palco.jpg'), file('Plateia.jpg'));
    typeBody('\\image{pla|');
    const list = await screen.findByRole('listbox', {
      name: 'Imagens disponíveis',
    });
    const [option, ...others] = within(list).getAllByRole('option');
    expect(others).toEqual([]);
    expect(option).toHaveTextContent('Plateia.jpg');
    expect(option.querySelector('img')).toHaveAttribute(
      'src',
      'blob:Plateia.jpg',
    );
    await user.keyboard('{Enter}');
    expect(field(BODY)).toHaveValue('\\image{Plateia.jpg}');
    expect(field(BODY).selectionStart).toBe('\\image{Plateia.jpg}'.length);
    expect(articleService.list).not.toHaveBeenCalled();
  });
});

describe('Salvar', () => {
  it('manda as novas e as que saíram, e depois nada mais', async () => {
    const before = [saved('fica.jpg', 'a'), saved('sai.jpg', 'b')];
    acceptPhotos(before, { status: 'draft' });
    await openArticle({ status: 'draft', photos: before });
    await remove('sai.jpg');
    addPhotos(file('nova.jpg'));
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');

    const [, sent] = update.mock.calls[0];
    expect(sent.removed_photos).toEqual(['b']);
    expect(sent.new_photos?.map(({ name }) => name)).toEqual(['nova.jpg']);

    // A miniatura continua a mesma: trocar pela do servidor piscaria.
    expect(names()).toEqual(['fica.jpg', 'nova.jpg']);
    expect(library().querySelector('[src="blob:nova.jpg"]')).not.toBeNull();

    await user.click(button('Salvar rascunho'));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update.mock.calls[1][1]).toMatchObject({
      new_photos: [],
      removed_photos: [],
    });

    // A que acabou de ser salva sai pelo id que o servidor deu.
    await screen.findByText('Rascunho salvo');
    await remove('nova.jpg');
    await user.click(button('Salvar rascunho'));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(3));
    expect(update.mock.calls[2][1].removed_photos).toEqual(['nova.jpg']);
  });

  it('o nome limpo vai no arquivo, igual ao que a pessoa vê', async () => {
    acceptPhotos([], { status: 'draft' });
    openEditor();
    await fillForm();
    addPhotos(file('a{b}.jpg'), file('a-b-.jpg'));
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');
    const [sent] = vi.mocked(articleService.create).mock.calls[0];
    expect(sent.new_photos?.map(({ name }) => name)).toEqual([
      'a-b-.jpg',
      'a-b--2.jpg',
    ]);
    expect(sent.new_photos?.[0].type).toBe('image/jpeg');
  });

  it('o que muda durante a gravação continua por salvar', async () => {
    const before = [saved('antiga.jpg')];
    await openArticle({ status: 'draft', photos: before });
    let answer!: (value: never) => void;
    update.mockReturnValueOnce(new Promise((done) => (answer = done)) as never);
    addPhotos(file('enviada.jpg'), file('arrependida.jpg'));
    await user.click(button('Salvar rascunho'));
    await remove('antiga.jpg');
    await remove('arrependida.jpg');
    addPhotos(file('depois.jpg'));
    answer({
      data: article({
        status: 'draft',
        photos: [...before, saved('enviada.jpg'), saved('arrependida.jpg')],
      }),
    } as never);
    await waitFor(() => expect(button('Salvar rascunho')).toBeVisible());
    expect(names()).toEqual(['enviada.jpg', 'depois.jpg']);
    expect(screen.queryByText('Rascunho salvo')).toBeNull();

    acceptPhotos([], { status: 'draft' });
    await user.click(button('Salvar rascunho'));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    const sent = update.mock.calls[1][1];
    expect(sent.removed_photos).toEqual(['antiga.jpg', 'arrependida.jpg']);
    expect(sent.new_photos?.map(({ name }) => name)).toEqual(['depois.jpg']);
  });

  it('a recusa do servidor aparece no aviso do topo', async () => {
    update.mockRejectedValue(
      refusal({ photos: ['“palco.jpg”: não foi possível ler a imagem.'] }),
    );
    await openArticle({ status: 'draft' });
    addPhotos(file('palco.jpg'));
    await user.click(button('Salvar rascunho'));
    expect(
      await screen.findByText('“palco.jpg”: não foi possível ler a imagem.'),
    ).toBeVisible();
    expect(names()).toEqual(['palco.jpg']);
  });

  it('a imagem na tela só sai da memória com o editor', async () => {
    acceptPhotos([], { status: 'draft' });
    const { unmount } = openEditor();
    await fillForm();
    pickCover();
    addPhotos(file('palco.jpg'));
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');
    const revoked = vi.mocked(URL.revokeObjectURL);
    const last = () => revoked.mock.calls.map(([url]) => url);
    const coverNow = screen
      .getByAltText('Pré-visualização da capa')
      .getAttribute('src');
    expect(last()).not.toContain(coverNow);
    expect(last()).not.toContain('blob:palco.jpg');
    unmount();
    expect(last()).toContain(coverNow);
    expect(last()).toContain('blob:palco.jpg');
  });
});

describe('Sair e recuperar', () => {
  it('foto por salvar faz a saída perguntar, sem prometer que ela fica', async () => {
    const { router } = await openArticle({ photos: [saved('palco.jpg')] });
    await remove('palco.jpg');
    await router.navigate('/outra');
    const dialog = await screen.findByRole('dialog', {
      name: 'Sair sem salvar?',
    });
    expect(dialog).toHaveTextContent(
      'As mudanças nas fotos ainda não foram salvas e vão se perder.',
    );
    expect(dialog).not.toHaveTextContent(/neste navegador/);
  });

  it('a cópia lembra que havia foto nova', async () => {
    openEditor();
    type(TITLE, 'Com foto');
    addPhotos(file('palco.jpg'));
    await waitFor(() =>
      expect(readDraftCopy('ana', null)).toMatchObject({ hadPhotos: true }),
    );
  });

  it.each([
    [true, false, 'A imagem de capa escolhida não fica na cópia.'],
    [false, true, 'As fotos novas não ficam na cópia.'],
    [true, true, 'A capa e as fotos escolhidas não ficam na cópia.'],
  ])('capa %s, fotos %s: %s', (hadCover, hadPhotos, text) => {
    writeDraftCopy('ana', null, {
      form: { title: 'Guardado' },
      savedAt: '2027-01-01T14:32:00',
      hadCover,
      hadPhotos,
    });
    openEditor();
    expect(
      screen.getByRole('region', { name: 'Cópia não salva' }),
    ).toHaveTextContent(text);
  });

  it('depois de recuperar, pede as fotos de novo até alguma entrar', async () => {
    writeDraftCopy('ana', null, {
      form: { title: 'Guardado' },
      savedAt: '2027-01-01T14:32:00',
      hadCover: false,
      hadPhotos: true,
    });
    openEditor();
    await user.click(button('Recuperar'));
    const warning = /não guarda as fotos. Adicione as fotos novas de novo/;
    expect(within(library()).getByText(warning)).toBeVisible();
    addPhotos(file('palco.jpg'));
    expect(screen.queryByText(warning)).toBeNull();
  });
});
