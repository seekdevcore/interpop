# ADR-005: Hostinger KVM 1 com upgrade condicional

## Status

Accepted.

## Context

Hospedagem do MVP. Trade-off custo (R$ ~40/mês) × capacity (1 vCPU, 4 GB RAM, 50 GB SSD).

## Decision

Começar no **KVM 1**; upgrade para KVM 2 (8 GB RAM) quando:

- Passar de **~30k MAU sustentado**, OU
- Rodar 3+ workers gunicorn + Celery worker + Redis no mesmo box (4 GB começa a apertar).

## Consequences

**Positivas:**

- Custo mínimo durante validação de produto.
- KVM 1 + Cloudflare absorvem fácil até ~30k MAU (capacity §3 do Improvement-system).

**Trade-off:**

- Sem Cloudflare (ADR-003), KVM 1 não aguenta share viral.
- Upgrade pra KVM 2 é zero downtime (Hostinger replica disco) — sem risco operacional.

## Cross-ref

- Detalhe operacional: `HOSTING-DEPLOY-PLAN.md`.
- Capacity numbers: `Improvement-system.md §3`.
- Plano B de migração: Hetzner CX22 (€4,5/mês) documentado em `HOSTING-DEPLOY-PLAN.md`.
- Fonte: `Improvement-system.md §1.5 ADR-005`.
