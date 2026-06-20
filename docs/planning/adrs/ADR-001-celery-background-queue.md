# ADR-001: Celery (não ThreadPool) para tarefas assíncronas

## Status

Accepted. Refinada por [ADR-009](./ADR-009-celery-gate-deploy.md) que tornou Celery+Redis hard-gate de Sprint 1.

## Context

Várias features do MVP exigem trabalho assíncrono fora do request thread:

- Envio de newsletter (welcome email + per-article notification) para 100s-1000s de subscribers
- Pipeline WebP de capas de artigo (planejado)
- Métricas agregadas pesadas (planejado)

Opções consideradas:

1. **`threading.Thread` ad-hoc** — usar threads do Python pra fire-and-forget. Sem broker, sem retry, sem persistência se processo cair.
2. **Celery + Redis** — broker dedicado, retry policy, monitorável, padrão industria pra Django assíncrono.
3. **Django-Q ou RQ** — alternativas mais leves que Celery.

## Decision

**Celery + Redis** desde o Sprint 1, mesmo com overhead de setup inicial.

## Consequences

**Positivas:**

- 1 broker resolve newsletter + WebP pipeline + métricas (custo amortizado).
- Resilient retry em falhas SMTP (crítico para newsletter — bounce do SendGrid não pode perder mensagem).
- Padrão da indústria — facilita contratação futura e referências online.
- Redis local (~80MB no KVM 1) cabe na capacity (§3 do Improvement-system).

**Negativas / trade-offs aceitos:**

- +1 dia de setup no Sprint 1 (worker systemd unit + beat scheduler).
- +1 processo a monitorar no VPS.
- Curva de aprendizado se Gabriel não tiver experiência prévia.

## Cross-ref

- Implementação atual: `backend/config/settings/base.py` (CELERY\_\*), `backend/config/celery.py`, `backend/apps/newsletter/tasks.py`, `backend/apps/users/tasks.py`.
- Fonte: `Improvement-system.md §1.5 ADR-001`.
- Refina: [ADR-009](./ADR-009-celery-gate-deploy.md) (gate antecipado de Sprint 1).
