# ADR-004: SendGrid (não Postmark) para envio de email

## Status

Accepted.

## Context

Newsletter transacional (welcome) + bulk (per-article) precisa de provedor SMTP com bounce handling e webhooks.

Opções: SendGrid Free (100/dia) vs Postmark (50/dia free) vs AWS SES (custo variável, complexo).

## Decision

**SendGrid Free** (100 emails/dia) — preferência explícita do user.

## Consequences

**Positivas:**

- Free tier cobre newsletter de 1 artigo/semana com até ~700 subscribers ativos.
- Webhook de bounce permite marcar `NewsletterSubscriber.is_active=False` automático (Sprint 3).

**Trade-off — limites a monitorar:**

- 100 emails/dia é gating de crescimento. Quando passar de ~500 subscribers ativos: avaliar upgrade SendGrid Essentials (US$ 19,95/mês, 50k emails/mês).

## Cross-ref

- Implementação: `backend/apps/newsletter/services.py::_dispatch_article_notification_sync` + Celery task wrapper.
- Bounce webhook: planejado Sprint 3.
- Fonte: `Improvement-system.md §1.5 ADR-004`.
