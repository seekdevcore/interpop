"""
Helpers compartilhados do app audit.

Por que `audit/utils.py` e não `apps/users/utils.py` ou módulo standalone:
audit é o app que naturalmente "vê" toda request (RequestIDMiddleware,
AuditLogMiddleware) — extrair IP a partir do request é uma operação
de telemetria, não de domínio.
"""
from __future__ import annotations

import ipaddress

from django.conf import settings


def get_client_ip(request) -> str | None:
    """IP do visitante, de uma fonte que ele não consegue escrever.

    É a única leitura de IP do backend: auditoria, django-axes, sessão do
    Google e contagem de leituras passam por aqui.

    * Com `CLIENT_IP_HEADER` definido (produção), vale só esse cabeçalho, que
      o Nginx sobrescreve com o IP da conexão. Sem ele, a resposta é None, e
      não o `REMOTE_ADDR`: atrás do Nginx o `REMOTE_ADDR` é o do proxy, igual
      para o site inteiro, e o bloqueio por IP travaria todo mundo.
    * Sem `CLIENT_IP_HEADER` (dev e testes), vale o `REMOTE_ADDR`.

    O `X-Forwarded-For` não entra: o começo dele é texto do cliente (G-11 da
    revisão de segurança de 2026-12-01).

    Valor que não é IP vira None. No Postgres ele quebraria o INSERT no campo
    `inet`, e o evento de auditoria se perderia.
    """
    raw = request.META.get(settings.CLIENT_IP_HEADER or 'REMOTE_ADDR') or ''
    try:
        return str(ipaddress.ip_address(raw.strip()))
    except ValueError:
        return None
