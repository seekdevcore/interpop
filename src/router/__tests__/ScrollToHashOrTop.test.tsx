/** Busca e página do Painel mudam o endereço sem jogar a tela para o topo. */
import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, useNavigate } from 'react-router-dom';
import { ScrollToHashOrTop } from '../ScrollToHashOrTop';

const scrollTo = vi.fn();

function BackButton() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Voltar</button>;
}

beforeEach(() => {
  scrollTo.mockClear();
  vi.stubGlobal('scrollTo', scrollTo);
  render(
    <MemoryRouter initialEntries={['/lista']}>
      <ScrollToHashOrTop />
      <BackButton />
      <Link to="/lista?pagina=2">comum</Link>
      <Link to="/lista?pagina=2" state={{ keepScroll: true }}>
        no lugar
      </Link>
      <Link to="/outra" state={{ keepScroll: true }}>
        outra tela
      </Link>
      <Link to="/lista/nova" state={{ sameScreen: true }}>
        endereço novo
      </Link>
    </MemoryRouter>,
  );
  scrollTo.mockClear(); // a rolagem da abertura
});

it('navegação comum vai para o topo', async () => {
  await userEvent.click(screen.getByText('comum'));
  expect(scrollTo).toHaveBeenCalledOnce();
});

it('com keepScroll, na mesma tela, a rolagem fica', async () => {
  await userEvent.click(screen.getByText('no lugar'));
  expect(scrollTo).not.toHaveBeenCalled();
});

it('keepScroll não vale ao trocar de tela', async () => {
  await userEvent.click(screen.getByText('outra tela'));
  expect(scrollTo).toHaveBeenCalledOnce();
});

it('Voltar de uma página da lista também deixa a rolagem', async () => {
  await userEvent.click(screen.getByText('no lugar'));
  await userEvent.click(screen.getByText('Voltar'));
  expect(scrollTo).not.toHaveBeenCalled();
});

it('Voltar de uma navegação comum vai para o topo', async () => {
  await userEvent.click(screen.getByText('comum'));
  scrollTo.mockClear();
  await userEvent.click(screen.getByText('Voltar'));
  expect(scrollTo).toHaveBeenCalledOnce();
});

// O editor troca /criar-publicacao por /editar-publicacao/<slug> ao salvar.
it('com sameScreen, a rolagem fica mesmo com outro endereço', async () => {
  await userEvent.click(screen.getByText('endereço novo'));
  expect(scrollTo).not.toHaveBeenCalled();
});

it('Voltar para esse endereço, vindo de outra tela, vai para o topo', async () => {
  await userEvent.click(screen.getByText('endereço novo'));
  await userEvent.click(screen.getByText('comum'));
  scrollTo.mockClear();
  await userEvent.click(screen.getByText('Voltar'));
  expect(scrollTo).toHaveBeenCalledOnce();
});
