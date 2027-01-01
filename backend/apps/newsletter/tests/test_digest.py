"""Tests do resumo semanal da newsletter (F6, ADR-059).

O que este arquivo prova:
- Janela: de sexta às 9h até a sexta seguinte às 9h, horário de Brasília. O
  começo entra, o fim não. Um atraso não repete nem perde matéria.
- Seleção: só matéria publicada dentro da janela; rascunho e data futura ficam
  de fora; semana sem matéria não manda nada.
- Sem repetição: rodar a mesma semana de novo, retomar uma montagem de fila
  cortada no meio ou refazer o envio de uma pessoa não manda um segundo e-mail.
- Isolamento: a falha de um inscrito não atinge os outros.
- E-mail: o conteúdo de cada matéria, o assunto e o link de cancelamento.

Em teste o Celery roda na hora. Por isso a fixture `queue` troca o `.delay` da
tarefa por pessoa por uma lista: o teste vê o que foi para a fila e decide
quando (e quantas vezes) cada envio roda, como um worker de verdade faria.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from smtplib import SMTPDataError, SMTPRecipientsRefused, SMTPServerDisconnected
from zoneinfo import ZoneInfo

import pytest
from celery import current_app
from django.conf import settings as django_settings
from django.contrib.auth import get_user_model
from django.core.mail import EmailMultiAlternatives
from django.utils import timezone
from freezegun import freeze_time

from apps.articles.models import Article, Category
from apps.newsletter import services, tasks
from apps.newsletter.models import NewsletterEdition, NewsletterSubscriber

BRASILIA = ZoneInfo('America/Sao_Paulo')


def brt(day: int, hour: int = 9, minute: int = 0, second: int = 0) -> datetime:
    """Um instante de dezembro de 2026 em Brasília. Sextas: 4, 11, 18 e 25."""
    return datetime(2026, 12, day, hour, minute, second, tzinfo=BRASILIA)


WEEK_START, WEEK_END = brt(11), brt(18)


# ── Fixtures ─────────────────────────────────────────────────────────────────


@pytest.fixture
def author(db):
    return get_user_model().objects.create_user(
        username='autora',
        email='autora@interpop.test',
        password='S3nh@Forte!2026',
        first_name='Ana',
        last_name='Souza',
    )


@pytest.fixture
def make_article(author):
    def _make(title='K-pop como Soft Power', published_at=brt(15), **kw):
        defaults = {
            'slug': f'materia-{Article.objects.count() + 1}',
            'excerpt': f'Resumo de {title}.',
            'body': 'Corpo do artigo.',
            'author': author,
            'category': Category.objects.get(name='Música'),
            'status': Article.Status.PUBLISHED,
        }
        return Article.objects.create(
            title=title, published_at=published_at, **{**defaults, **kw},
        )
    return _make


@pytest.fixture
def make_subscriber(db):
    def _make(name='leitor', **kw):
        return NewsletterSubscriber.objects.create(email=f'{name}@example.com', **kw)
    return _make


class Queue:
    """Fila de mentira: guarda os envios e os roda quando o teste manda."""

    def __init__(self):
        self.jobs: list[dict] = []
        self.break_after: int | None = None

    def delay(self, **kwargs):
        if self.break_after is not None and len(self.jobs) >= self.break_after:
            raise ConnectionError('broker fora do ar')
        self.jobs.append(kwargs)

    def drain(self):
        jobs, self.jobs = self.jobs, []
        for kwargs in jobs:
            tasks.send_digest_email.apply(kwargs=kwargs)


@pytest.fixture
def queue(monkeypatch):
    fake = Queue()
    monkeypatch.setattr(tasks.send_digest_email, 'delay', fake.delay)
    # Em desenvolvimento a exceção sai da tarefa; no worker, não. Sem isto a
    # segunda tentativa estouraria no teste em vez de ser agendada.
    monkeypatch.setitem(current_app.conf, 'CELERY_TASK_EAGER_PROPAGATES', False)
    return fake


@pytest.fixture
def smtp_errors(monkeypatch):
    """Erros que o servidor de e-mail devolve, por endereço, um por tentativa."""
    planned: dict[str, list[Exception]] = {}
    original = EmailMultiAlternatives.send

    def send(self, fail_silently=False):
        if planned.get(self.to[0]):
            raise planned[self.to[0]].pop(0)
        return original(self, fail_silently)

    monkeypatch.setattr(EmailMultiAlternatives, 'send', send)
    return planned


def run_week(queue, at=WEEK_END):
    """A tarefa semanal seguida do worker, no instante `at`."""
    with freeze_time(at):
        tasks.send_weekly_digest()
        queue.drain()


def recipients(mailoutbox):
    return sorted(message.to[0] for message in mailoutbox)


def html_of(message):
    return message.alternatives[0][0]


# ── Janela ───────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ('now', 'end'),
    [
        (brt(18, 9), brt(18)),               # na hora marcada
        (brt(18, 8, 59, 59), brt(11)),       # um segundo antes
        (brt(18, 15, 30), brt(18)),          # atraso de horas
        (brt(20, 7), brt(18)),               # atraso de dias
        (brt(24, 23, 59), brt(18)),          # véspera da próxima
    ],
)
def test_window_is_the_last_closed_friday_to_friday(now, end):
    assert services.digest_window(now) == (end - timedelta(days=7), end)


def test_consecutive_windows_touch_without_gap_or_overlap():
    _, first_end = services.digest_window(brt(11))
    second_start, _ = services.digest_window(brt(18))
    assert first_end == second_start


def test_schedule_fires_when_the_window_closes():
    """O agendamento e a janela leem o mesmo dia e a mesma hora."""
    entry = django_settings.CELERY_BEAT_SCHEDULE['newsletter-weekly-digest']
    _, end = services.digest_window(brt(20))

    assert entry['task'] == tasks.send_weekly_digest.name
    assert entry['schedule'].day_of_week == {end.isoweekday() % 7}
    assert entry['schedule'].hour == {end.hour}
    assert entry['schedule'].minute == {end.minute}
    assert str(end.tzinfo) == django_settings.CELERY_TIMEZONE


# ── Seleção das matérias ─────────────────────────────────────────────────────


def test_window_start_is_included_and_end_is_not(make_article):
    make_article('Um segundo antes do começo', WEEK_START - timedelta(seconds=1))
    at_start = make_article('No começo', WEEK_START)
    before_end = make_article('Um segundo antes do fim', WEEK_END - timedelta(seconds=1))
    make_article('No fim', WEEK_END)

    found = services.digest_articles(WEEK_START, WEEK_END)
    assert list(found) == [before_end, at_start]  # a mais recente primeiro


def test_draft_future_and_undated_articles_stay_out(make_article):
    make_article('Rascunho', brt(15), status=Article.Status.DRAFT)
    make_article('Agendada', brt(28))
    make_article('Sem data', None)

    assert not services.digest_articles(WEEK_START, WEEK_END).exists()


def test_article_on_the_edge_goes_in_exactly_one_edition(
    make_article, make_subscriber, queue, mailoutbox,
):
    make_subscriber()
    make_article('No fim da primeira semana', WEEK_END)
    make_article('Meio da primeira semana', brt(15))

    run_week(queue, brt(18))
    run_week(queue, brt(25))

    assert [m.subject for m in mailoutbox] == [
        'Meio da primeira semana', 'No fim da primeira semana',
    ]


def test_republished_article_does_not_return_to_the_digest(
    make_article, author, authed_client_factory,
):
    """Voltou ao ar nesta semana, mas a primeira publicação foi na anterior (ADR-060)."""
    author.role = 'admin'
    author.save()
    now, week = timezone.now(), timedelta(days=7)
    # Com capa e legenda: sem elas a API recusa a republicação (ADR-061).
    article = make_article(
        published_at=now - week,
        cover_image='covers/teste.png', cover_caption='Foto: Teste',
    )
    client = authed_client_factory(author)

    for status in ('draft', 'published'):
        res = client.patch(f'/api/v1/articles/{article.slug}/', {'status': status})
        assert res.status_code == 200

    this_week = (now - timedelta(days=1), now + timedelta(days=6))
    last_week = tuple(edge - week for edge in this_week)
    assert list(services.digest_articles(*this_week)) == []
    assert list(services.digest_articles(*last_week)) == [article]


# ── Montagem da fila ─────────────────────────────────────────────────────────


def test_week_without_articles_sends_nothing(make_subscriber, queue, mailoutbox):
    make_subscriber()
    run_week(queue)

    assert mailoutbox == []
    assert not NewsletterEdition.objects.exists()


def test_one_send_is_queued_per_active_subscriber(
    make_article, make_subscriber, queue,
):
    make_article()
    active = [make_subscriber('a'), make_subscriber('b')]
    make_subscriber('cancelou', is_active=False)

    with freeze_time(WEEK_END):
        tasks.send_weekly_digest()

    edition = NewsletterEdition.objects.get()
    assert edition.window_end == WEEK_END
    assert edition.queued_at == WEEK_END
    assert sorted(job['subscriber_id'] for job in queue.jobs) == [s.pk for s in active]
    assert {job['edition_id'] for job in queue.jobs} == {edition.pk}


def test_second_run_of_the_same_week_queues_nothing(
    make_article, make_subscriber, queue, mailoutbox,
):
    make_article()
    make_subscriber('a')
    run_week(queue, brt(18))

    make_subscriber('chegou-depois')
    with freeze_time(brt(18, 15)):
        tasks.send_weekly_digest()
    assert queue.jobs == []

    queue.drain()
    assert recipients(mailoutbox) == ['a@example.com']
    assert NewsletterEdition.objects.count() == 1


def test_interrupted_queueing_resumes_without_repeating(
    make_article, make_subscriber, queue, mailoutbox,
):
    """A montagem da fila cai depois de dois envios e é refeita do começo."""
    make_article()
    for name in 'abcd':
        make_subscriber(name)

    queue.break_after = 2
    with freeze_time(WEEK_END), pytest.raises(ConnectionError):
        tasks.send_weekly_digest()
    assert NewsletterEdition.objects.get().queued_at is None

    # Um dos dois já foi entregue quando a tarefa volta; o outro segue na fila.
    queue.break_after = None
    delivered, waiting = queue.jobs
    queue.jobs = [delivered]
    with freeze_time(WEEK_END):
        queue.drain()
    queue.jobs = [waiting]

    run_week(queue, brt(18, 9, 5))

    assert recipients(mailoutbox) == [f'{name}@example.com' for name in 'abcd']


# ── Envio por pessoa ─────────────────────────────────────────────────────────


def test_redelivered_send_does_not_repeat(
    make_article, make_subscriber, queue, mailoutbox,
):
    """O worker manda, cai antes de confirmar, e a fila entrega a tarefa de novo."""
    make_article()
    make_subscriber()
    with freeze_time(WEEK_END):
        tasks.send_weekly_digest()
        queue.jobs *= 2
        queue.drain()

    assert len(mailoutbox) == 1


def test_who_cancels_after_queueing_does_not_receive(
    make_article, make_subscriber, queue, mailoutbox,
):
    make_article()
    make_subscriber('fica')
    leaving = make_subscriber('sai')
    with freeze_time(WEEK_END):
        tasks.send_weekly_digest()
        NewsletterSubscriber.objects.filter(pk=leaving.pk).update(is_active=False)
        queue.drain()

    assert recipients(mailoutbox) == ['fica@example.com']


def test_who_cancels_while_the_email_is_built_does_not_receive(
    make_article, make_subscriber, queue, mailoutbox, monkeypatch,
):
    """O cancelamento vale até o instante do envio, não só até a leitura."""
    make_article()
    subscriber = make_subscriber()
    build = services.build_digest

    def build_then_cancel(*args):
        message = build(*args)
        NewsletterSubscriber.objects.filter(pk=subscriber.pk).update(is_active=False)
        return message

    monkeypatch.setattr(services, 'build_digest', build_then_cancel)
    run_week(queue)

    assert mailoutbox == []


def test_deleted_subscriber_ends_the_send_without_error(
    make_article, make_subscriber, queue, mailoutbox,
):
    make_article()
    deleted = make_subscriber()
    with freeze_time(WEEK_END):
        tasks.send_weekly_digest()
        deleted.delete()
        [job] = queue.jobs
        result = tasks.send_digest_email.apply(kwargs=job)

    assert result.successful()
    assert mailoutbox == []


def test_one_failure_does_not_affect_the_others(
    make_article, make_subscriber, queue, mailoutbox, smtp_errors,
):
    make_article()
    for name in 'abc':
        make_subscriber(name)
    smtp_errors['b@example.com'] = [
        SMTPRecipientsRefused({'b@example.com': (550, b'No such user')})
        for _ in range(20)
    ]
    run_week(queue)

    assert recipients(mailoutbox) == ['a@example.com', 'c@example.com']


def test_refused_message_is_tried_again(
    make_article, make_subscriber, queue, mailoutbox, smtp_errors,
):
    """O servidor respondeu que não aceitou: nada saiu, então pode repetir."""
    make_article()
    make_subscriber()
    smtp_errors['leitor@example.com'] = [SMTPDataError(451, b'Try again later')]
    run_week(queue)

    assert len(mailoutbox) == 1


def test_connection_failure_is_tried_again(
    make_article, make_subscriber, queue, mailoutbox, monkeypatch,
):
    make_article()
    make_subscriber()
    connect, failures = services.get_connection, [TimeoutError('sem rede')]

    def flaky_connection():
        if failures:
            raise failures.pop()
        return connect()

    monkeypatch.setattr(services, 'get_connection', flaky_connection)
    run_week(queue)

    assert len(mailoutbox) == 1


def test_connection_lost_during_the_send_is_not_tried_again(
    make_article, make_subscriber, queue, mailoutbox, smtp_errors, caplog,
):
    """Sem resposta do servidor, não dá para saber se o e-mail saiu.

    Repetir pode mandar duas vezes; não repetir pode deixar a pessoa sem esta
    edição. A escolha é a segunda, com registro no log.
    """
    make_article()
    make_subscriber()
    smtp_errors['leitor@example.com'] = [SMTPServerDisconnected('caiu no meio')]
    run_week(queue)

    assert mailoutbox == []
    assert any(r.levelname == 'ERROR' for r in caplog.records)
    assert 'leitor@example.com' not in caplog.text


def test_same_person_receives_the_next_edition(
    make_article, make_subscriber, queue, mailoutbox,
):
    make_subscriber()
    make_article('Primeira semana', brt(15))
    make_article('Segunda semana', brt(22))
    run_week(queue, brt(18))
    run_week(queue, brt(25))

    assert [m.subject for m in mailoutbox] == ['Primeira semana', 'Segunda semana']


def test_article_unpublished_after_queueing_is_left_out(
    make_article, make_subscriber, queue, mailoutbox,
):
    make_subscriber()
    article = make_article()
    with freeze_time(WEEK_END):
        tasks.send_weekly_digest()
        Article.objects.filter(pk=article.pk).update(status=Article.Status.DRAFT)
        queue.drain()

    assert mailoutbox == []


# ── E-mail ───────────────────────────────────────────────────────────────────


def test_email_brings_every_article_in_html_and_text(
    make_article, make_subscriber, settings,
):
    settings.SITE_URL = 'https://interpop.com'
    subscriber = make_subscriber()
    articles = [
        make_article('Primeira matéria', brt(16), slug='primeira-matéria'),
        make_article(
            'Segunda matéria', brt(14), slug='segunda',
            category=Category.objects.get(name='Cinema'),
        ),
    ]
    message = services.build_digest(subscriber, articles)

    assert message.to == ['leitor@example.com']
    for body in (html_of(message), message.body):
        for article in articles:
            assert article.title in body
            assert article.excerpt in body
            assert f'https://interpop.com/noticia/{article.slug}' in body
        assert body.count('Por Ana Souza') == 2
        assert '16 de dezembro de 2026' in body.lower()
        assert 'música' in body.lower() and 'cinema' in body.lower()
        assert (
            f'https://interpop.com/newsletter/cancelar/{subscriber.unsubscribe_token}'
            in body
        )


def test_cover_has_an_absolute_address(make_article, make_subscriber, settings):
    """BUG-1: cliente de e-mail não resolve `/media/...`; a capa saía quebrada."""
    settings.SITE_URL = 'https://interpop.com'
    article = make_article(cover_image='covers/2026/12/capa.jpg')
    html = html_of(services.build_digest(make_subscriber(), [article]))

    assert f'src="https://interpop.com{article.cover_image.url}"' in html
    assert f'src="{article.cover_image.url}"' not in html


def test_article_without_cover_or_category_has_no_gap(make_article, make_subscriber):
    article = make_article(category=None)
    message = services.build_digest(make_subscriber(), [article])

    assert '<img' not in html_of(message)
    assert 'None' not in html_of(message) and 'None' not in message.body


@pytest.mark.parametrize(
    ('first_name', 'last_name', 'expected'),
    [('Ana', 'Souza', 'Por Ana Souza'), ('', '', 'Por autora')],
)
def test_email_signs_with_the_author_name(
    make_article, make_subscriber, author, first_name, last_name, expected,
):
    """Sem nome, assina com o nome de usuário.

    Regressão: os templates chamavam `get_full_name`, que o User não tem. O
    Django ignora o atributo ausente, e o e-mail saía sempre com o username.
    """
    author.first_name, author.last_name = first_name, last_name
    message = services.build_digest(make_subscriber(), [make_article()])

    assert expected in html_of(message)
    assert expected in message.body


def test_special_characters_are_escaped_only_in_html(make_article, make_subscriber):
    article = make_article('Moda & poder <em>"suave"</em>', excerpt="D'Água & sal")
    message = services.build_digest(make_subscriber(), [article])

    assert 'Moda & poder <em>"suave"</em>' in message.body
    assert "D'Água & sal" in message.body
    assert '<em>"suave"</em>' not in html_of(message)
    assert 'Moda &amp; poder' in html_of(message)


@pytest.mark.parametrize(
    ('total', 'expected'),
    [
        (1, 'Matéria 1'),
        (2, 'Matéria 1 e mais 1 análise'),
        (5, 'Matéria 1 e mais 4 análises'),
    ],
)
def test_subject_names_the_latest_article_and_counts_the_rest(
    make_article, make_subscriber, total, expected,
):
    articles = [make_article(f'Matéria {n}') for n in range(1, total + 1)]
    assert services.build_digest(make_subscriber(), articles).subject == expected


def test_line_break_in_the_title_does_not_break_the_subject(
    make_article, make_subscriber, queue, mailoutbox,
):
    """O Django recusa assunto com quebra de linha (BadHeaderError)."""
    make_subscriber()
    make_article('Título colado\r\nem duas linhas')
    run_week(queue)

    assert mailoutbox[0].subject == 'Título colado em duas linhas'


# ── Boas-vindas ──────────────────────────────────────────────────────────────


def test_welcome_promises_only_what_the_digest_delivers(make_subscriber, mailoutbox):
    services.send_welcome(make_subscriber())
    message = mailoutbox[0]

    for body in (html_of(message), message.body):
        assert 'Recomendações editoriais' not in body
        assert 'Um resumo por semana' in body
