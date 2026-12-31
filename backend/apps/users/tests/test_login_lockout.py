"""Limite de tentativas de senha (django-axes) atrás do Nginx.

Revisão de segurança de 2026-12-01, achado G-01. O gunicorn não enxerga o IP
do visitante: num socket Unix o `REMOTE_ADDR` chega vazio, e em TCP vale
127.0.0.1 para todo mundo. O IP de verdade vem no `X-Real-IP`, que o Nginx
sobrescreve. O bloqueio tem duas contagens independentes:

* por conta, venha a tentativa de onde vier;
* por IP, seja qual for a conta tentada.
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from axes.models import AccessAttempt
from django.test import Client
from freezegun import freeze_time
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory
from rest_framework.throttling import AnonRateThrottle

from apps.users.models import PasswordResetToken

ACCESS_COOKIE = 'access_token'
LOGIN_URL = '/api/v1/auth/login/'
ADMIN_LOGIN_URL = '/django-admin/login/'
SENHA = 'SenhaForte!2026'
LEITOR = 'leitor@interpop.test'
REDATOR = 'redator@interpop.test'
LIMITE = 5

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _limite_de_producao(settings):
    settings.AXES_FAILURE_LIMIT = LIMITE


@pytest.fixture
def atras_do_nginx(settings):
    settings.CLIENT_IP_HEADER = 'HTTP_X_REAL_IP'


def _login(email, password, **meta):
    return Client().post(
        LOGIN_URL,
        data={'email': email, 'password': password},
        content_type='application/json',
        **meta,
    )


def _entrou(resp) -> bool:
    return resp.status_code == 200 and ACCESS_COOKIE in resp.cookies


# ── Bloqueio por conta ────────────────────────────────────────────────────────

def test_conta_trava_mesmo_com_um_ip_por_tentativa(reader_user):
    for i in range(LIMITE):
        assert _login(LEITOR, 'errada', REMOTE_ADDR=f'203.0.113.{i}').status_code == 400

    assert not _entrou(_login(LEITOR, SENHA, REMOTE_ADDR='198.51.100.1'))


def test_maiusculas_no_email_contam_na_mesma_conta(reader_user):
    grafias = [LEITOR, 'Leitor@interpop.test', 'LEITOR@interpop.test',
               'leitor@INTERPOP.test', 'LeItOr@interpop.test']
    for i, email in enumerate(grafias):
        _login(email, 'errada', REMOTE_ADDR=f'203.0.113.{i}')

    assert not _entrou(_login(LEITOR, SENHA, REMOTE_ADDR='198.51.100.1'))


def test_erros_no_django_admin_travam_a_conta_na_api(admin_user):
    for i in range(LIMITE):
        Client().post(
            ADMIN_LOGIN_URL,
            data={'username': 'admin@interpop.test', 'password': 'errada'},
            REMOTE_ADDR=f'203.0.113.{i}',
        )

    assert not _entrou(_login('admin@interpop.test', SENHA, REMOTE_ADDR='198.51.100.1'))


def test_errar_durante_o_bloqueio_nao_estica_o_prazo(reader_user):
    with freeze_time('2026-12-27 12:00:00') as relogio:
        for _ in range(LIMITE):
            _login(LEITOR, 'errada')
        relogio.tick(timedelta(minutes=20))
        assert not _entrou(_login(LEITOR, SENHA))
        _login(LEITOR, 'errada')
        relogio.tick(timedelta(minutes=11))
        assert _entrou(_login(LEITOR, SENHA))


def test_email_maior_que_a_coluna_do_axes_nao_quebra():
    """O e-mail aceito vai até 320 caracteres; a coluna do axes, até 255."""
    rotulo = 'a' * 60
    email = f'{"x" * 60}@{".".join([rotulo] * 4)}.com'
    assert 255 < len(email) <= 320

    assert _login(email, 'errada').status_code == 400
    assert len(AccessAttempt.objects.get().username) == 255


# ── Entrar zera a contagem da conta, e só dela ────────────────────────────────

def test_entrar_zera_os_erros_da_conta(reader_user):
    for _ in range(2):
        for _ in range(LIMITE - 1):
            _login(LEITOR, 'errada')
        assert _entrou(_login(LEITOR, SENHA))


def test_entrar_na_propria_conta_nao_zera_os_erros_contra_outra(reader_user, editor_user):
    """Senão quem ataca intercala um login seu e tenta a senha alheia sem fim."""
    for i in range(LIMITE - 1):
        _login(LEITOR, 'errada', REMOTE_ADDR='203.0.113.7')
    assert _entrou(_login(REDATOR, SENHA, REMOTE_ADDR='203.0.113.7'))
    _login(LEITOR, 'errada', REMOTE_ADDR='203.0.113.7')

    assert not _entrou(_login(LEITOR, SENHA, REMOTE_ADDR='198.51.100.1'))


def test_redefinir_a_senha_libera_a_conta(reader_user):
    for _ in range(LIMITE):
        _login(LEITOR, 'errada')
    token = PasswordResetToken.objects.create(user=reader_user).token
    nova = 'OutraSenha!2026'
    resp = Client().post(
        '/api/v1/auth/password-reset/confirm/',
        data={'token': str(token), 'new_password': nova},
        content_type='application/json',
    )
    assert resp.status_code == 200, resp.content

    assert _entrou(_login(LEITOR, nova))


# ── Bloqueio por IP atrás do Nginx ────────────────────────────────────────────

@pytest.mark.parametrize('remote_addr', ['', '127.0.0.1'], ids=['socket-unix', 'tcp'])
def test_ip_que_erra_trava_so_a_si_mesmo(
    remote_addr, atras_do_nginx, reader_user, editor_user,
):
    for i in range(LIMITE):
        _login(f'ninguem{i}@interpop.test', 'errada',
               REMOTE_ADDR=remote_addr, HTTP_X_REAL_IP='203.0.113.7')

    assert not _entrou(_login(
        LEITOR, SENHA, REMOTE_ADDR=remote_addr, HTTP_X_REAL_IP='203.0.113.7',
    ))
    assert _entrou(_login(
        REDATOR, SENHA, REMOTE_ADDR=remote_addr, HTTP_X_REAL_IP='198.51.100.1',
    ))


@pytest.mark.parametrize('remote_addr', ['', '127.0.0.1'], ids=['socket-unix', 'tcp'])
def test_sem_o_cabecalho_do_nginx_o_site_nao_trava(
    remote_addr, atras_do_nginx, reader_user, editor_user,
):
    """Nginx mal configurado: sem IP confiável, sobra o bloqueio por conta."""
    for _ in range(LIMITE):
        _login(LEITOR, 'errada', REMOTE_ADDR=remote_addr)

    assert not _entrou(_login(LEITOR, SENHA, REMOTE_ADDR=remote_addr))
    assert _entrou(_login(REDATOR, SENHA, REMOTE_ADDR=remote_addr))


# ── Limite de requisições (throttle do DRF) ───────────────────────────────────

@pytest.mark.parametrize('proxies, esperado', [(0, '127.0.0.1'), (1, '203.0.113.7')])
def test_throttle_ignora_o_xff_escrito_pelo_cliente(proxies, esperado, settings):
    """O Nginx acrescenta o IP real no fim do cabeçalho; o começo é forjável."""
    settings.REST_FRAMEWORK = {**settings.REST_FRAMEWORK, 'NUM_PROXIES': proxies}
    baldes = {
        AnonRateThrottle().get_ident(Request(APIRequestFactory().get(
            '/', REMOTE_ADDR='127.0.0.1',
            HTTP_X_FORWARDED_FOR=f'{forjado}, 203.0.113.7',
        )))
        for forjado in ('1.1.1.1', '2.2.2.2', 'lixo')
    }
    assert baldes == {esperado}


def test_base_nao_confia_no_xff(settings):
    assert settings.REST_FRAMEWORK['NUM_PROXIES'] == 0
    assert settings.CLIENT_IP_HEADER is None
