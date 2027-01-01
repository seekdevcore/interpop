/** O arquivo da capa: a tela recusa na hora o que o servidor recusaria. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import {
  button,
  field,
  file,
  openEditor,
  pickCover,
  resetEditor,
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
const GIF = file('anima.gif', 'image/gif');
const TYPE = '“anima.gif”: envie uma imagem JPG, PNG ou WebP.';

const cover = () => screen.getByRole('group', { name: 'Capa da publicação *' });
const alert = () => within(cover()).queryByRole('alert');
const thumbnail = () =>
  within(cover()).queryByRole('img', { name: 'Pré-visualização da capa' });

beforeEach(resetEditor);

describe('Escolha da capa', () => {
  it('o seletor de arquivo só oferece JPG, PNG e WebP', () => {
    openEditor();
    expect(field('Selecionar imagem de capa do dispositivo')).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,image/webp',
    );
  });

  it.each([
    ['formato', GIF, TYPE],
    [
      'tamanho',
      file('grande.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1),
      '“grande.jpg”: imagem grande demais. O máximo é 10 MB.',
    ],
  ])('recusa pelo %s, com aviso no campo', (_, chosen, message) => {
    openEditor();
    pickCover(chosen);
    expect(alert()).toHaveTextContent(message);
    expect(button(/arraste uma imagem/)).toHaveAccessibleDescription(message);
    expect(thumbnail()).toBeNull();
  });

  it('recusa também o arquivo arrastado', () => {
    openEditor();
    fireEvent.drop(button(/arraste uma imagem/), {
      dataTransfer: { files: [GIF] },
    });
    expect(alert()).toHaveTextContent(TYPE);
  });

  it('a recusada não tira a que estava, e a próxima boa apaga o aviso', () => {
    openEditor();
    pickCover(file('palco.jpg'));
    pickCover(GIF);
    expect(thumbnail()).toHaveAttribute('src', 'blob:palco.jpg');
    expect(button('Trocar imagem')).toHaveAccessibleDescription(TYPE);

    pickCover(file('outra.webp', 'image/webp'));
    expect(thumbnail()).toHaveAttribute('src', 'blob:outra.webp');
    expect(alert()).toBeNull();
  });

  it('tirar a capa apaga o aviso', async () => {
    openEditor();
    pickCover(file('palco.jpg'));
    pickCover(GIF);
    await user.click(button('Remover imagem de capa'));
    expect(alert()).toBeNull();
  });

  it('não tem problema de acessibilidade com o aviso na tela', async () => {
    const { container } = openEditor();
    await screen.findByRole('option', { name: 'Música' });
    pickCover(GIF);
    expect((await axe(container)).violations).toEqual([]);
  });
});
