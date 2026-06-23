# ISS-04 — Retenção do log de busca não automatizada (risco LGPD)

> **Type**: Issue (triage inbox)
> **Status**: 🏷️ Classified
> **Reporter**: Gabriel Marques (via STATE B-07) · **Reported**: 09/06/2026

---

## Raw report

A retenção de 7 dias do `search_log` depende de um cron que **não está automatizado**. Impacto: se o cron morrer silenciosamente, a pseudonimização/expurgo não roda e o projeto viola LGPD (dado de busca retido além do necessário).

## Triage

- **Verdict**: TX (support) + endurecimento de segurança/LGPD — config/infra cross-cutting com handoff de segurança.
- **Rationale**: automatizar e monitorar o cron é infra transversal; o endurecimento da pseudonimização (HMAC pepper + bucket 5min + IP/16) é tarefa de segurança já mapeada (ADR-035 da busca / T30.4.X1 do Sprint 5). Não é defeito ativo nem investigação aberta.

## Outcome ↓ (what it became — keep the chain)

| Became                       | ID                           | Where                                                                         |
| ---------------------------- | ---------------------------- | ----------------------------------------------------------------------------- |
| Task de segurança (US-bound) | `T30.4.X1` (Sprint 5)        | [sprint-5 §segurança](../../../sprints/sprint-5-filtros-deep-linking.md)      |
| ADR de pseudonimização       | ADR-035 (busca)              | `docs/specs/busca-editorial/adrs/ADR-035-pseudonimizacao-forte-search-log.md` |
| Automação do cron            | `TX-cron-retencao (a criar)` | [../support/](../support/)                                                    |

> Blocker [B-07](../../../specs/project/STATE.md). Endurecimento alocado no Sprint 5 (T30.4.X1). A automação+monitoração do cron, quando feita, vira `TX`; mover este `ISS` para `done/` ao fechar.
