/** Rodapé das listas: "Mostrando 21–40 de 57", "Página 2 de 3" e botões. */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pagination } from '../Pagination';

const setup = (props: Partial<Parameters<typeof Pagination>[0]> = {}) => {
  const onPageChange = vi.fn();
  render(
    <Pagination page={2} count={57} onPageChange={onPageChange} {...props} />,
  );
  return onPageChange;
};
const button = (name: string) => screen.getByRole('button', { name });

describe('Pagination', () => {
  it.each([
    [1, 57, 'Mostrando 1–20 de 57', 'Página 1 de 3'],
    [2, 57, 'Mostrando 21–40 de 57', 'Página 2 de 3'],
    [3, 57, 'Mostrando 41–57 de 57', 'Página 3 de 3'],
    [2, 40, 'Mostrando 21–40 de 40', 'Página 2 de 2'],
    [1, 1, 'Mostrando 1–1 de 1', 'Página 1 de 1'],
    [62, 1234, 'Mostrando 1.221–1.234 de 1.234', 'Página 62 de 62'],
  ])('página %i de %i registros', (page, count, range, position) => {
    setup({ page, count });
    expect(
      screen.getByRole('navigation', { name: 'Paginação' }),
    ).toBeInTheDocument();
    expect(screen.getByText(range)).toBeInTheDocument();
    expect(screen.getByText(position)).toBeInTheDocument();
  });

  it('os botões pedem a página vizinha', async () => {
    const user = userEvent.setup();
    const onPageChange = setup();
    await user.click(button('Anterior'));
    expect(onPageChange).toHaveBeenLastCalledWith(1);
    await user.click(button('Próxima'));
    expect(onPageChange).toHaveBeenLastCalledWith(3);
  });

  it.each([
    ['na primeira', { page: 1 }, true, false],
    ['na última', { page: 3 }, false, true],
    ['com uma página só', { page: 1, count: 5 }, true, true],
    ['carregando', { busy: true }, true, true],
  ])('desligados %s', (_, props, first, last) => {
    setup(props);
    expect(button('Anterior').hasAttribute('disabled')).toBe(first);
    expect(button('Próxima').hasAttribute('disabled')).toBe(last);
  });

  it('lista vazia não tem rodapé', () => {
    setup({ page: 1, count: 0 });
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
