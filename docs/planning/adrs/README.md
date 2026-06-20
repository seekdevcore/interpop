# ADRs — Architecture Decision Records (Interpop)

> Decisões arquiteturais formalmente registradas em formato **MADR** (Markdown ADR).
> Promovidas de `Improvement-system.md §1.5 + §11.0` em 2026-05-22 (E1 do reorganization-proposal).
>
> **Por que existem aqui em vez de inline no Improvement-system.md**:
> arquivo único de 1578 LOC misturava decisões com sprints e auditorias. Promovendo cada ADR para arquivo próprio:
>
> - Cada decisão tem URL própria (cita-se ADR-007 em PR sem precisar abrir um arquivo gigante)
> - Histórico de mudanças por ADR via git log
> - Permite ADR ser marcada como `Superseded by` quando substituída — auditoria limpa

## Convenção

- Numeração sequencial (`ADR-NNN-slug.md`).
- Status: `Accepted` | `Superseded by ADR-NNN` | `Deprecated` | `Proposed`.
- Mudança de decisão → cria-se NOVA ADR que supersede a antiga (nunca edita-se a anterior).

## Catálogo

| ID                                                               | Título                                                            | Status                                                    |
| ---------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------- |
| [001](./ADR-001-celery-background-queue.md)                      | Celery (não ThreadPool) para tarefas assíncronas                  | Accepted (supersedes by ADR-009 que torna gate de deploy) |
| [002](./ADR-002-tags-pre-cadastradas.md)                         | Tags pré-cadastradas (não livres)                                 | Accepted                                                  |
| [003](./ADR-003-cloudflare-pos-dominio.md)                       | Cloudflare Free após registro do domínio                          | Accepted                                                  |
| [004](./ADR-004-sendgrid-email.md)                               | SendGrid (não Postmark) para envio de email                       | Accepted                                                  |
| [005](./ADR-005-hostinger-kvm1.md)                               | Hostinger KVM 1 com upgrade condicional                           | Accepted                                                  |
| [006](./ADR-006-devsecops-embedded.md)                           | DevSecOps embedded (não Sprint 5 separado)                        | Accepted                                                  |
| [007](./ADR-007-cloudflare-turnstile.md)                         | Cloudflare Turnstile (não reCAPTCHA) para anti-bot                | Accepted                                                  |
| [008](./ADR-008-dpo-designado.md)                                | DPO designado: Gabriel Marques                                    | Accepted                                                  |
| [009](./ADR-009-celery-gate-deploy.md)                           | Background queue como gate de Sprint 1                            | Accepted (refina ADR-001)                                 |
| [010](./ADR-010-api-v1-versioning.md)                            | Versionamento `/api/v1/` desde JÁ                                 | Accepted (implementado)                                   |
| [011](./ADR-011-dark-mode-mvp.md)                                | Dark mode como entregável de MVP editorial                        | Accepted (pendente — depende U14/U15/U16)                 |
| [012](./ADR-012-integridade-transacional.md)                     | Integridade transacional + soft-delete uniforme                   | Accepted                                                  |
| [013](./ADR-013-observability-gate.md)                           | Stack mínima de observabilidade ANTES de IP público               | Accepted (implementado parcial)                           |
| [014](./ADR-014-article-body-texto-puro.md)                      | Body de artigo é texto puro até JSONField estruturado             | Accepted                                                  |
| [015](./ADR-015-supabase-evaluation-deferred.md)                 | Avaliação de Supabase adiada para Sprint 6 (gatilho explícito)    | Proposed — Deferred                                       |
| [016](./ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md) | Postgres local no VPS confirmado — Supabase cenário (B) rejeitado | Accepted (reafirma ADR-015)                               |

## Roadmap

- ADRs novas entram aqui (não no Improvement-system.md).
- Renumerar é proibido (ADR-005 sempre será ADR-005, mesmo se deprecada).
- Quando 20+ ADRs existirem, considerar index automático (script ou plugin).

## Cross-ref

- `Improvement-system.md §1.5 + §11.0` é a fonte original (mantida lá para histórico narrativo).
- `docs/architecture/overview.md` cita ADRs por número quando relevante.
- `HOSTING-DEPLOY-PLAN.md` cita ADRs em decisões de infraestrutura.

---

_Promoção feita em 2026-05-22 (E1 do reorganization-proposal). Próxima ADR a ser criada: ADR-017 quando próxima decisão arquitetural surgir._
