"""O que a matéria precisa ter para ser rascunho e para ir ao ar (ADR-061).

A regra vale para o estado final: publicar um rascunho confere também o que já
estava gravado. Aqui pela API; o admin do Django está em `test_admin.py`.
"""
from __future__ import annotations

import pytest

from apps.articles.models import Article, Category

ARTICLES_URL = '/api/v1/articles/'
BROKEN = 'Um parágrafo.\n\n\\textbf{sem fechar'
BROKEN_ERROR = 'Linha 3: falta fechar a chave de \\textbf{'


@pytest.fixture
def api(editor_user, authed_client_factory):
    return authed_client_factory(editor_user)


@pytest.fixture
def complete(category, tiny_image):
    """Formulário completo, como o editor do site manda."""
    return {
        'title': 'Título', 'excerpt': 'Resumo.', 'body': 'Corpo.',
        'category_id': category.pk, 'cover_image': tiny_image,
        'cover_caption': 'Foto: Agência', 'status': 'published',
    }


def create(api, data):
    return api.post(ARTICLES_URL, data, format='multipart')


def patch(api, article, **data):
    return api.patch(f'{ARTICLES_URL}{article.slug}/', data, format='multipart')


# ── Rascunho ─────────────────────────────────────────────────────────────────

def test_draft_needs_only_the_title(api):
    resp = create(api, {'title': 'Só o título', 'status': 'draft'})
    assert resp.status_code == 201, resp.content
    article = Article.objects.get()
    assert (article.status, article.slug) == ('draft', 'só-o-título')
    assert article.published_at is None


def test_article_without_status_is_born_as_a_draft(api):
    assert create(api, {'title': 'Sem situação'}).status_code == 201
    assert Article.objects.get().status == 'draft'


@pytest.mark.parametrize('data', [{}, {'title': ''}, {'title': '   '}])
def test_draft_without_title_is_refused(api, data):
    resp = create(api, {**data, 'status': 'draft'})
    assert resp.status_code == 400
    assert resp.json() == {'title': ['O título é obrigatório.']}


def test_draft_with_syntax_error_is_saved(api, make_article, editor_user):
    assert create(api, {'title': 'Com erro', 'body': BROKEN}).status_code == 201

    article = make_article(editor_user, status='draft')
    assert patch(api, article, body=BROKEN).status_code == 200


def test_body_is_saved_as_typed(api):
    """Espaço e linha em branco no começo contam: a linha do erro é a que o
    autor vê no campo."""
    assert create(api, {'title': 'T', 'body': '\n\n  Corpo.\n'}).status_code == 201
    assert Article.objects.get().body.replace('\r\n', '\n') == '\n\n  Corpo.\n'


# ── Publicar ─────────────────────────────────────────────────────────────────

def test_complete_article_is_published(api, complete):
    resp = create(api, complete)
    assert resp.status_code == 201, resp.content
    assert Article.objects.get().published_at is not None


REQUIRED = {
    'excerpt': 'O resumo é obrigatório.',
    'body': 'O corpo é obrigatório.',
    'category_id': 'A categoria é obrigatória.',
    'cover_image': 'A imagem de capa é obrigatória.',
    'cover_caption': 'A legenda da capa é obrigatória (ex.: "Foto: Agência").',
}


def test_publishing_without_anything_lists_everything_missing(api):
    resp = create(api, {'title': 'Só o título', 'status': 'published'})
    assert resp.status_code == 400
    assert resp.json() == {field: [message] for field, message in REQUIRED.items()}
    assert not Article.objects.exists()


@pytest.mark.parametrize('field', ['excerpt', 'body', 'cover_caption'])
def test_only_spaces_is_empty(field, api, complete):
    resp = create(api, {**complete, field: ' \n '})
    assert resp.status_code == 400
    assert resp.json() == {field: [REQUIRED[field]]}


def test_publishing_with_syntax_errors_lists_all_of_them(api, complete):
    body = '\\negrito{a}\r\n\r\n\\href{javascript:alert(1)}{b}\r\n\r\n\\textbf{c'
    resp = create(api, {**complete, 'body': body})
    assert resp.status_code == 400
    errors = resp.json()['body']
    assert [line.split(':')[0] for line in errors] == ['Linha 1', 'Linha 3', 'Linha 5']


def test_title_and_body_errors_come_together(api, complete):
    resp = create(api, {**complete, 'title': 'a' * 121, 'body': BROKEN})
    assert resp.json() == {
        'title': ['O título aceita até 120 caracteres.'], 'body': [BROKEN_ERROR],
    }


def test_long_error_list_is_cut(api, complete):
    resp = create(api, {**complete, 'body': '\\x ' * 60})
    errors = resp.json()['body']
    assert len(errors) == 51
    assert errors[-1] == 'Há mais 10 erros no corpo.'


def test_publishing_by_status_alone_checks_what_was_saved(api, make_article, editor_user):
    """O caminho de quem chama a API direto: um PATCH só com a situação."""
    broken = make_article(editor_user, status='draft', title='A', body=BROKEN)
    resp = patch(api, broken, status='published')
    assert resp.status_code == 400
    assert resp.json() == {'body': [BROKEN_ERROR]}

    empty = make_article(
        editor_user, status='draft', title='B', excerpt='', body='',
        category=None, cover_image='', cover_caption='',
    )
    resp = patch(api, empty, status='published')
    assert resp.status_code == 400
    assert set(resp.json()) == set(REQUIRED)

    ready = make_article(editor_user, status='draft', title='C')
    assert patch(api, ready, status='published').status_code == 200


def test_publishing_checks_limits_of_what_was_saved(api, make_article, editor_user):
    article = make_article(editor_user, status='draft', title='a' * 121, excerpt='b' * 241)
    assert set(patch(api, article, status='published').json()) == {'title', 'excerpt'}


@pytest.mark.parametrize('field', ['excerpt', 'body', 'cover_caption', 'category_id'])
def test_article_on_air_cannot_lose_a_required_field(field, api, make_article, editor_user):
    resp = patch(api, make_article(editor_user), **{field: ''})
    assert resp.status_code == 400
    assert resp.json() == {field: [REQUIRED[field]]}


def test_unpublishing_is_always_possible(api, make_article, editor_user):
    article = make_article(editor_user, body=BROKEN, cover_caption='')
    assert patch(api, article, status='draft').status_code == 200


# ── Limites ──────────────────────────────────────────────────────────────────

@pytest.mark.parametrize('status', ['draft', 'published'])
@pytest.mark.parametrize('field, limit, message', [
    ('title', 120, 'O título aceita até 120 caracteres.'),
    ('excerpt', 240, 'O resumo aceita até 240 caracteres.'),
])
def test_limits(field, limit, message, status, api, complete):
    data = {**complete, 'status': status}
    resp = create(api, {**data, field: 'é' * (limit + 1)})
    assert resp.status_code == 400
    assert resp.json() == {field: [message]}

    complete['cover_image'].seek(0)
    assert create(api, {**data, field: 'é' * limit}).status_code == 201


def test_line_break_counts_as_one_character(api, complete):
    """O navegador manda `\r\n`; o campo da tela conta um caractere."""
    resp = create(api, {**complete, 'excerpt': 'a' * 119 + '\r\n' + 'b' * 120})
    assert resp.status_code == 201, resp.content


# ── \artigo ──────────────────────────────────────────────────────────────────

def test_link_to_article_must_point_to_one_on_air(api, complete, make_article, editor_user):
    make_article(editor_user, title='No ar', slug='ação-no-ar')
    make_article(editor_user, title='Rascunho', slug='rascunho', status='draft')

    def publish(slug):
        complete['cover_image'].seek(0)
        return create(api, {**complete, 'body': f'\\artigo{{{slug}}}{{leia}}'})

    assert publish('ação-no-ar').status_code == 201
    for slug in ('rascunho', 'não-existe'):
        resp = publish(slug)
        assert resp.status_code == 400
        assert slug in resp.json()['body'][0]


def test_article_on_air_with_dead_link_still_accepts_other_fixes(
    api, make_article, editor_user,
):
    """A matéria ligada saiu do ar. Corrigir o título não pode depender disso;
    mexer no corpo, sim."""
    body = 'Um.\n\n\\artigo{apagada}{leia}'
    article = make_article(editor_user, body=body)

    assert patch(api, article, title='Título corrigido').status_code == 200
    # O editor manda o formulário inteiro, com `\r\n`: o corpo é o mesmo.
    same_body = body.replace('\n', '\r\n')
    article.refresh_from_db()
    assert patch(api, article, title='De novo', body=same_body).status_code == 200

    resp = patch(api, article, body=f'{body} Mais.')
    assert resp.status_code == 400
    assert resp.json()['body'][0].startswith('Linha 3:')


def test_republishing_checks_the_body_again(api, make_article, editor_user):
    article = make_article(editor_user, body='\\artigo{apagada}{leia}')
    assert patch(api, article, status='draft').status_code == 200
    assert patch(api, article, status='published').status_code == 400


def test_links_cost_one_query(
    api, make_article, editor_user, django_assert_max_num_queries,
):
    """Cem links, uma consulta."""
    article = make_article(editor_user, status='draft')
    patch(api, article, title='Aquece o cache de permissões')
    links = ' '.join(f'\\artigo{{m-{i}}}{{x}}' for i in range(100))
    with django_assert_max_num_queries(10):
        assert patch(api, article, body=links, status='published').status_code == 400


def test_unknown_category_is_refused(api, complete):
    missing = Category.objects.order_by('-pk').first().pk + 1000
    resp = create(api, {**complete, 'category_id': missing})
    assert resp.status_code == 400
    assert 'category_id' in resp.json()


# ── Destaque (fatia 12b) ─────────────────────────────────────────────────────

def test_featured_draft_waits_to_be_published(api, make_article, editor_user, allow):
    allow('editor', 'articles.review')
    on_air = make_article(editor_user, title='No ar', is_featured=True)
    draft = make_article(editor_user, status='draft', title='Rascunho')

    assert patch(api, draft, is_featured='true').status_code == 200
    on_air.refresh_from_db()
    assert on_air.is_featured, 'rascunho não tira o destaque de quem está no ar'

    draft.refresh_from_db()
    assert patch(api, draft, status='published').status_code == 200
    on_air.refresh_from_db()
    draft.refresh_from_db()
    assert (on_air.is_featured, draft.is_featured) == (False, True)


def test_saving_the_article_on_air_keeps_the_mark_of_the_draft(make_article, editor_user):
    draft = make_article(editor_user, status='draft', title='Rascunho', is_featured=True)
    make_article(editor_user, title='No ar', is_featured=True)
    draft.refresh_from_db()
    assert draft.is_featured


# ── Endereço (fatia 12b) ─────────────────────────────────────────────────────

def test_address_is_remade_at_the_first_publication(api, complete):
    created = create(api, {**complete, 'title': 'Provisório', 'status': 'draft'})
    assert created.json()['slug'] == 'provisório'
    assert created.json()['id'] == str(Article.objects.get().pk)
    article = Article.objects.get()

    renamed = patch(api, article, title='A onda coreana')
    assert renamed.json()['slug'] == 'provisório', 'rascunho guarda o endereço'

    published = patch(api, article, title='A onda coreana no Brasil', status='published')
    assert published.json()['slug'] == 'a-onda-coreana-no-brasil'


def test_address_remade_does_not_take_one_in_use(api, make_article, editor_user):
    make_article(editor_user, title='Título', slug='título')
    draft = make_article(editor_user, status='draft', title='Título', slug='provisório')
    assert patch(api, draft, status='published').json()['slug'] == 'título-1'


def test_address_does_not_change_after_the_first_publication(api, make_article, editor_user):
    article = make_article(editor_user, status='draft', title='Primeiro', slug='provisório')
    patch(api, article, status='published')
    article.refresh_from_db()
    assert article.slug == 'primeiro'

    for change in ({'title': 'Segundo'}, {'status': 'draft'}, {'status': 'published'}):
        assert patch(api, article, **change).json()['slug'] == 'primeiro'


def test_article_on_air_without_date_keeps_the_address(api, make_article, editor_user):
    """O admin já gravou matéria no ar sem `published_at`; o link dela circula."""
    article = make_article(editor_user, title='Antiga', slug='antiga')
    assert article.published_at is None
    assert patch(api, article, title='Corrigida').json()['slug'] == 'antiga'


def test_address_is_never_empty(api):
    """Sem letra nem número, o endereço saía vazio e a matéria não abria mais."""
    assert create(api, {'title': '🎬 …', 'status': 'draft'}).json()['slug'] == 'materia'
    assert create(api, {'title': '???', 'status': 'draft'}).json()['slug'] == 'materia-1'


def test_address_cannot_be_sent(api):
    resp = create(api, {'title': 'Título', 'status': 'draft', 'slug': 'escolhido'})
    assert resp.json()['slug'] == 'título'


# ── Campo esvaziado (fatia 12b) ──────────────────────────────────────────────

def test_draft_can_drop_the_cover_and_the_category(api, complete):
    """O editor manda o campo vazio quando a pessoa remove a capa."""
    create(api, {**complete, 'status': 'draft'})
    article = Article.objects.get()
    assert patch(api, article, cover_image='', category_id='').status_code == 200
    article.refresh_from_db()
    assert (bool(article.cover_image), article.category) == (False, None)


def test_published_article_cannot_drop_the_cover(api, complete):
    create(api, complete)
    article = Article.objects.get()
    resp = patch(api, article, cover_image='')
    assert resp.status_code == 400
    assert list(resp.json()) == ['cover_image']
