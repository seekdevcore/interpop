# ISS-01 — Scripts de operação ainda são esqueletos

> **Type**: Issue (triage inbox)
> **Status**: 🏷️ Classified
> **Reporter**: Gabriel Marques (via STATE B-03) · **Reported**: 09/06/2026

---

## Raw report

Os scripts em `scripts/` (deploy, backup, rotate-secrets, weekly-capacity) são **stubs** — operação hoje é manual. Risco operacional: deploy/backup/rotação de segredo sem automação confiável.

## Triage

- **Verdict**: TX (support) — trabalho técnico/infra cross-cutting, sem US de cliente.
- **Rationale**: implementar scripts de ops é infraestrutura transversal; não entrega feature ao leitor. Vira um (ou mais) `TX` quando a Sprint 7 dedicada abrir. Por enquanto fica como item de triagem aberto rastreando o blocker.

## Outcome ↓ (what it became — keep the chain)

| Became                 | ID                    | Where                      |
| ---------------------- | --------------------- | -------------------------- |
| TX (support) — a criar | `TX-ops-* (Sprint 7)` | [../support/](../support/) |

> Blocker [B-03](../../../specs/project/STATE.md). Próxima ação registrada no STATE: Sprint 7 dedicado. Quando os scripts forem implementados, criar o(s) `TX` correspondente(s) e mover este `ISS` para `done/`.
