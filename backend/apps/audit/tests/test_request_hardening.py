"""
Pedidos malformados que gastam memória ou CPU antes de qualquer login.

As duas falhas eram do Django REST Framework (corrigidas na 3.18.2) e valiam
para qualquer rota da API. Os testes garantem que uma troca de versão, ou uma
negociação de conteúdo própria, não traga as duas de volta.
"""
from __future__ import annotations

import bz2
import json

LOGIN_URL = '/api/v1/auth/login/'
PUBLIC_URL = '/api/v1/articles/'


def test_corpo_comprimido_pelo_charset_e_recusado(reader_user, client):
    """CVE-2026-114136: com `charset=bz2_codec` o DRF descomprimia o corpo
    depois de conferir o limite de tamanho. 68 bytes viravam 20 MB.

    As credenciais são válidas de propósito: na versão com a falha o corpo é
    descomprimido e o login entra (200)."""
    corpo = bz2.compress(json.dumps({
        'email': 'leitor@interpop.test',
        'password': 'SenhaForte!2026',
    }).encode())
    resp = client.generic(
        'POST', LOGIN_URL, corpo, content_type='application/json; charset=bz2_codec',
    )
    assert resp.status_code == 400
    assert 'access_token' not in resp.cookies


def test_accept_gigante_nao_e_interpretado(db, client):
    """CVE-2026-114138: cada item do `Accept` era relido uma vez por renderer,
    com custo quadrático. 64 KB de cabeçalho custavam mais de 1 s de CPU.
    Item acima de 256 caracteres agora é descartado, sem ser interpretado."""
    item = 'application/json;a="' + 'x' * 8000 + '"'
    assert client.get(PUBLIC_URL, headers={'accept': item}).status_code == 406


def test_accept_de_navegador_continua_valendo(db, client):
    accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    assert client.get(PUBLIC_URL, headers={'accept': accept}).status_code == 200
