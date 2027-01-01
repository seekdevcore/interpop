/**
 * Envio de foto e de capa pelo caminho do navegador.
 *
 * Os services e o axios rodam de verdade, com o adaptador de navegador, sobre
 * um XMLHttpRequest falso que guarda o que recebeu. O demoApi.test.ts cobre o
 * contrato no ambiente `node`, por outro adaptador; aqui a pergunta é o que o
 * axios entrega ao navegador num envio de arquivo:
 *  - o próprio FormData, e não o JSON que é o padrão do `api`;
 *  - sem `Content-Type`, porque só o navegador sabe o `boundary` do multipart.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import articleService from '../articleService';
import { authService } from '../authService';

interface Sent {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}

const ME = '/api/v1/auth/me/';
const REFRESH = '/api/v1/auth/refresh/';

let sent: Sent[];
/** Endereços que respondem 401 até a sessão ser renovada. */
let expired: Set<string>;

class FakeXMLHttpRequest {
  onloadend: (() => void) | null = null;
  readyState = 0;
  status = 0;
  statusText = '';
  responseText = '';
  responseURL = '';
  timeout = 0;
  withCredentials = false;
  upload = { addEventListener() {} };
  private request: Sent = { method: '', path: '', headers: {}, body: null };

  open(method: string, url: string) {
    this.responseURL = url;
    this.request.method = method;
    this.request.path = new URL(url).pathname;
  }

  setRequestHeader(name: string, value: string) {
    this.request.headers[name.toLowerCase()] = value;
  }

  getAllResponseHeaders() {
    return 'content-type: application/json';
  }

  addEventListener() {}
  abort() {}

  send(body: unknown) {
    this.request.body = body;
    sent.push(this.request);
    this.status = expired.has(this.request.path) ? 401 : 200;
    if (this.request.path === REFRESH) expired.clear();
    this.responseText = JSON.stringify({ ok: this.status === 200 });
    this.readyState = 4;
    queueMicrotask(() => this.onloadend?.());
  }
}

beforeAll(() => {
  vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  sent = [];
  expired = new Set();
});

const photo = new File(['conteudo-da-imagem'], 'foto.png', {
  type: 'image/png',
});

/** O pedido leva estes campos num FormData, e o `boundary` fica livre. */
function expectForm(request: Sent, fields: Record<string, string | File>) {
  expect(request.body).toBeInstanceOf(FormData);
  expect(Object.fromEntries(request.body as FormData)).toEqual(fields);
  expect(request.headers).not.toHaveProperty('content-type');
}

describe('foto de perfil', () => {
  it('sai como formulário, com a foto e os outros campos', async () => {
    await authService.updateProfile({ bio: 'Minha bio', avatar: photo });

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: 'PATCH', path: ME });
    expectForm(sent[0], { bio: 'Minha bio', avatar: photo });
  });

  it('sem foto, o perfil continua saindo como JSON', async () => {
    await authService.updateProfile({ bio: 'Minha bio' });

    expect(sent[0].headers['content-type']).toMatch(/^application\/json/);
    expect(sent[0].body).toBe('{"bio":"Minha bio"}');
  });

  it('com a sessão vencida, renova e manda a foto de novo', async () => {
    expired.add(ME);

    const { data } = await authService.updateProfile({ avatar: photo });

    expect(data).toEqual({ ok: true });
    expect(sent.map((request) => request.path)).toEqual([ME, REFRESH, ME]);
    expectForm(sent[2], { avatar: photo });
  });
});

describe('capa da matéria', () => {
  it('criar: sai como formulário, com a capa e os campos', async () => {
    await articleService.create({
      title: 'Título da matéria',
      excerpt: 'Resumo',
      body: 'Texto',
      category_id: 3,
      status: 'published',
      cover_image: photo,
    });

    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: '/api/v1/articles/',
    });
    expectForm(sent[0], {
      title: 'Título da matéria',
      excerpt: 'Resumo',
      body: 'Texto',
      category_id: '3',
      status: 'published',
      cover_image: photo,
    });
  });

  it('editar sem trocar a capa: não manda o campo da capa', async () => {
    await articleService.update('materia', { title: 'Título novo' });

    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      path: '/api/v1/articles/materia/',
    });
    expectForm(sent[0], { title: 'Título novo' });
  });

  it('editar tirando a capa: manda o campo vazio, e o servidor a remove', async () => {
    await articleService.update('materia', { cover_image: null });

    expectForm(sent[0], { cover_image: '' });
  });

  it('editar trocando a capa: manda o arquivo novo', async () => {
    await articleService.update('materia', { cover_image: photo });

    expectForm(sent[0], { cover_image: photo });
  });
});

describe('fotos da matéria', () => {
  it('cada foto nova e cada retirada repete o campo, na ordem', async () => {
    const other = new File(['outra'], 'outra.png', { type: 'image/png' });
    await articleService.update('materia', {
      new_photos: [photo, other],
      removed_photos: ['id-1', 'id-2'],
    });

    const form = sent[0].body as FormData;
    expect(form.getAll('new_photos')).toEqual([photo, other]);
    expect(form.getAll('removed_photos')).toEqual(['id-1', 'id-2']);
  });

  it('sem mudança nas fotos, os campos não vão', async () => {
    await articleService.update('materia', {
      title: 'Título novo',
      new_photos: [],
      removed_photos: [],
    });

    expectForm(sent[0], { title: 'Título novo' });
  });
});
