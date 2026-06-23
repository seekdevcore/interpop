# ISS-05 — Remote local aponta para o repositório antigo

> **Type**: Issue (triage inbox)
> **Status**: 🔍 Triaging
> **Reporter**: Gabriel Marques (via STATE B-01) · **Reported**: 09/06/2026

---

## Raw report

O repositório foi transferido de `GabeMarques-Intetsu/interpop` → `seekdevcore/interpop`, mas o remote local ainda aponta para o antigo (funciona via redirect do GitHub). Risco baixo, porém o redirect pode ser desativado no futuro.

## Triage

- **Verdict**: TX (support) — ajuste de configuração de git, trivial.
- **Rationale**: `git remote set-url origin git@github.com:seekdevcore/interpop.git`. Não é defeito de produto; é higiene de config. Mantido em triagem porque ainda não foi aplicado.

## Outcome ↓ (what it became — keep the chain)

| Became                    | ID                   | Where     |
| ------------------------- | -------------------- | --------- |
| TX (support) — config git | `git remote set-url` | a aplicar |

> Blocker [B-01](../../../specs/project/STATE.md). Próxima ação registrada no STATE: aplicar o `set-url` quando der. Item de baixíssimo esforço; ao aplicar, fechar e mover para `done/`.
