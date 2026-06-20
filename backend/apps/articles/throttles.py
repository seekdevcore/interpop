"""DRF throttles do endpoint ``/api/v1/authors/`` (F-31, ADR-046).

Search-as-you-type dispara muitas requests; rates POR MINUTO (não o default
``anon`` de 100/hora, que estouraria ao digitar). A lista de autores já é
pública — o throttle limita scraping automatizado (defesa-em-profundidade).

Rates vêm de ``REST_FRAMEWORK['DEFAULT_THROTTLE_RATES']`` (``base.py`` para
prod; ``development.py`` relaxa para smoke manual).
"""
from __future__ import annotations

from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class AuthorsAnonThrottle(AnonRateThrottle):
    scope = 'authors_anon'


class AuthorsUserThrottle(UserRateThrottle):
    scope = 'authors_user'
