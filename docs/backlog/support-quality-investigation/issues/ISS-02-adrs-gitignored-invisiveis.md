# ISS-02 — ADRs invisíveis no GitHub (planning gitignored)

> **Type**: Issue (triage inbox)
> **Status**: 📦 Closed (resolvido)
> **Reporter**: Gabriel Marques (via STATE B-02) · **Reported**: 09/06/2026

---

## Raw report

`docs/planning/` estava no `.gitignore` (convenção do dono). Consequência: ADRs 001-014 invisíveis no GitHub → reviewer de qualquer PR via links 404 para ADRs. Decisão pendente: unignore de `adrs/` específico? Ou migrar para `docs/specs/adrs-projeto/`?

## Triage

- **Verdict**: TX (support) — ajuste de configuração de versionamento (`.gitignore`).
- **Rationale**: não é defeito de produto nem investigação aberta; é uma decisão de config transversal. Resolvido fazendo unignore específico de `docs/planning/adrs` (mantendo o resto de planning ignorado).

## Outcome ↓ (what it became — keep the chain)

| Became                             | ID                                                                   | Where                      |
| ---------------------------------- | -------------------------------------------------------------------- | -------------------------- |
| TX (support) — config `.gitignore` | unignore `docs/planning/adrs`                                        | resolvido em commit        |
| Pareia com                         | [TX-docs reorganização](../support/TX-docs-reorganizacao-espinha.md) | [../support/](../support/) |

> Blocker [B-02](../../../specs/project/STATE.md). **Resolvido** em `531401a` chore(docs): versiona ADRs do projeto (unignore docs/planning/adrs) — B-02. Os 16 ADRs do projeto agora estão versionados (`4192` na timeline). Mantido como registro de auditoria.
