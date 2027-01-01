/** Cada endereço do site abre a sua página, com a rolagem e a tela de erro de sempre. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { fakeAuth } from '@/test/auth';
import { AppRouter } from '../AppRouter';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));

vi.mock('@/pages/Home', () => ({
  Home: () => (
    <>
      <p>Home</p>
      <Link to="/sobre">Ir para o Sobre</Link>
      <Link to="/noticias">Ir para as Notícias</Link>
    </>
  ),
}));
vi.mock('@/pages/News', () => ({
  News: function News() {
    throw new Error('a página quebrou');
  },
}));
vi.mock('@/pages/Newsletter', () => ({ Newsletter: () => <p>Newsletter</p> }));
vi.mock('@/pages/Unsubscribe', () => ({
  Unsubscribe: function Unsubscribe() {
    return <p>Cancelar {useParams().token}</p>;
  },
}));
vi.mock('@/pages/About', () => ({ About: () => <p>Sobre</p> }));
vi.mock('@/pages/Legal/Termos', () => ({ Termos: () => <p>Termos</p> }));
vi.mock('@/pages/Legal/Privacidade', () => ({
  Privacidade: () => <p>Privacidade</p>,
}));
vi.mock('@/pages/Article', () => ({
  Article: function Article() {
    return <p>Matéria {useParams().slug}</p>;
  },
}));
vi.mock('@/pages/Buscar', () => ({
  default: function Buscar() {
    return <p>Busca{useLocation().search}</p>;
  },
}));
vi.mock('@/pages/Auth/Login', () => ({ Login: () => <p>Login</p> }));
vi.mock('@/pages/Auth/Register', () => ({ Register: () => <p>Cadastro</p> }));
vi.mock('@/pages/Auth/ForgotPassword', () => ({
  ForgotPassword: () => <p>Recuperar senha</p>,
}));
vi.mock('@/pages/Auth/ResetPassword', () => ({
  ResetPassword: function ResetPassword() {
    return <p>Redefinir {useParams().token}</p>;
  },
}));
vi.mock('@/pages/Perfil', () => ({ Perfil: () => <p>Perfil</p> }));
vi.mock('@/pages/NotFound', () => ({ NotFound: () => <p>Não achei</p> }));
vi.mock('@/pages/Admin', () => ({
  Admin: function Admin() {
    return <p>Painel {useLocation().pathname}</p>;
  },
}));
vi.mock('@/pages/CreatePost', () => ({
  CreatePost: function CreatePost() {
    const { slug } = useParams();
    const [openedAt] = useState(slug ?? 'nova');
    return (
      <>
        <p>{slug ? `Editar ${slug}` : 'Criar'}</p>
        <p>Aberta em: {openedAt}</p>
        <Link to="/editar-publicacao/primeira">Salvar</Link>
      </>
    );
  },
}));

const scrollTo = vi.fn();

function open(path: string) {
  window.history.pushState({}, '', path);
  return render(<AppRouter />);
}

beforeEach(() => {
  scrollTo.mockClear();
  vi.stubGlobal('scrollTo', scrollTo);
  vi.mocked(useAuth).mockReturnValue(
    fakeAuth({
      user: { role: 'admin' },
      permissions: ['panel.access', 'articles.create', 'articles.manage_own'],
    }),
  );
});

describe('AppRouter — endereços', () => {
  it.each([
    ['/', 'Home'],
    ['/newsletter', 'Newsletter'],
    ['/newsletter/cancelar/abc123', 'Cancelar abc123'],
    ['/sobre', 'Sobre'],
    ['/termos', 'Termos'],
    ['/privacidade', 'Privacidade'],
    ['/noticia/a-onda-coreana', 'Matéria a-onda-coreana'],
    ['/noticia/geopolítica-do-pop', 'Matéria geopolítica-do-pop'],
    ['/buscar?q=hallyu', 'Busca?q=hallyu'],
    ['/login', 'Login'],
    ['/cadastro', 'Cadastro'],
    ['/recuperar-senha', 'Recuperar senha'],
    ['/redefinir-senha/tok-1', 'Redefinir tok-1'],
    ['/perfil', 'Perfil'],
    ['/admin', 'Painel /admin'],
    ['/admin/usuarios/permissoes', 'Painel /admin/usuarios/permissoes'],
    ['/criar-publicacao', 'Criar'],
    ['/editar-publicacao/a-onda-coreana', 'Editar a-onda-coreana'],
    ['/nao/existe', 'Não achei'],
  ])('%s', async (path, text) => {
    open(path);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe('AppRouter — navegação', () => {
  it('trocar de página rola ao topo, e voltar abre a página de antes', async () => {
    open('/');
    await screen.findByText('Home');
    scrollTo.mockClear();

    fireEvent.click(screen.getByText('Ir para o Sobre'));
    expect(await screen.findByText('Sobre')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/sobre');
    expect(scrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: 'auto',
    });

    act(() => window.history.back());
    await waitFor(() => expect(screen.getByText('Home')).toBeInTheDocument());
  });

  it('o editor é o mesmo quando a matéria nova ganha endereço', async () => {
    open('/criar-publicacao');
    fireEvent.click(await screen.findByText('Salvar'));
    expect(await screen.findByText('Editar primeira')).toBeInTheDocument();
    // Montado do zero, ele perderia o que a pessoa escreve durante a gravação.
    expect(screen.getByText('Aberta em: nova')).toBeInTheDocument();
  });

  it('uma página que quebra mostra a tela de erro do site', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    open('/');
    fireEvent.click(await screen.findByText('Ir para as Notícias'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/Unexpected Application Error/)).toBeNull();
    quiet.mockRestore();
  });
});
