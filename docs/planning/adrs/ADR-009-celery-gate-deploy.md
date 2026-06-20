# ADR-009: Background queue obrigatória ANTES de qualquer fan-out de email

## Status

Accepted. Refina [ADR-001](./ADR-001-celery-background-queue.md) — torna Celery+Redis **hard-gate de Sprint 1**.

## Context

Auditoria backend de 2026-05-20 identificou **4 lugares** enviando email síncrono no request thread:

1. Password reset (`users/views.py:129-140`)
2. Article publish (`articles/signals.py:56` — itera por TODOS subscribers ativos!)
3. Admin notify de ban request (`moderation/signals.py:50-56`)
4. Welcome (`newsletter/views.py:22` + `newsletter/signals.py:38-43` duplicado)

Com 200+ subscribers, o POST `/api/articles/` do editor entra em timeout do gunicorn (30s default). Single point of failure editorial.

## Decision

**Celery + Redis vira bloqueador de Sprint 1.** Nenhum endpoint que envia ≥1 email pode ir pra produção sem estar enfileirado.

## Consequences

**Positivas:**

- Publicação de artigo retorna em <100ms ao editor (não trava esperando 1000 emails).
- Worker tem retry policy — bounce SMTP intermitente não perde mensagem.

**Trade-off aceito:**

- 1 dia de setup + 1 processo a mais no VPS (Redis). Já estava previsto na capacity (§3, KVM 1 cabe Redis em ~80 MB).

## Cross-ref

- Implementação: `backend/apps/newsletter/tasks.py`, `backend/apps/articles/signals.py` (usa `.delay()` agora), `backend/apps/articles/admin.py` (C12 do reorganization-proposal trocou pra `.delay()`).
- Fonte: `Improvement-system.md §11.0 ADR-009`.
