"""Limite de tentativas de senha: o que o django-axes conta, e quando zera.

Duas contagens independentes, cada uma com o limite `AXES_FAILURE_LIMIT`:
por conta (de qualquer IP) e por IP (contra qualquer conta). As funções
`axes_*` são chamadas pelo axes, pelo nome, a partir de `config/settings`.
"""
from __future__ import annotations

from axes.models import AccessBase
from axes.utils import reset

from apps.audit.utils import get_client_ip

# Largura da coluna `username` do axes. O e-mail aceito no login pode ter mais
# que isso, e no Postgres o valor longo daria erro 500.
_USERNAME_MAX_LENGTH = AccessBase._meta.get_field('username').max_length


def _account_key(email: str) -> str:
    return email.strip().lower()[:_USERNAME_MAX_LENGTH]


def axes_username(_request, credentials: dict | None) -> str | None:
    """A conta tentada, igual para o login da API, o admin e o Google.

    O `authenticate(username=...)` chega ao axes com duas chaves diferentes:
    `email` na checagem do bloqueio e `username` no registro da falha. Lendo
    só uma delas, a falha ficava gravada sem conta e o bloqueio não disparava.
    """
    credentials = credentials or {}
    email = credentials.get('email') or credentials.get('username')
    return _account_key(email) if email else None


def axes_lockout_parameters(request_or_attempt, _credentials=None) -> list[str]:
    """Sem IP conhecido, conta só por conta.

    Juntar todo mundo "sem IP" num balde só travaria o site inteiro.
    """
    if isinstance(request_or_attempt, AccessBase):
        ip = request_or_attempt.ip_address
    else:
        ip = get_client_ip(request_or_attempt)
    return ['ip_address', 'username'] if ip else ['username']


def clear_account_failures(email: str) -> None:
    """Zera os erros da conta que acabou de entrar com a senha.

    O login com JWT não emite `user_logged_in`, então o `AXES_RESET_ON_SUCCESS`
    não age nele. Emitir o sinal não serve: o axes apagaria também tudo o que
    veio do mesmo IP, e quem ataca zeraria os erros contra a vítima entrando
    na própria conta.
    """
    reset(username=_account_key(email))
